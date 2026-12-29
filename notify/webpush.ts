// Web Push: encrypting a message for one device (RFC 8291) and signing the request (RFC 8292).

export interface PushTarget {
  endpoint: string;
  /** The device's public key and shared secret, base64url. */
  p256dh: string;
  auth: string;
}

export interface SigningKeys {
  /** Uncompressed point, base64url: what the app subscribes with. */
  publicKey: string;
  privateKey: JsonWebKey;
}

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const SIGNING = { name: 'ECDSA', namedCurve: 'P-256' };
const RECORD_SIZE = 4096;
const TOKEN_LIFE_S = 12 * 3600;
const text = new TextEncoder();

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** The body of a push request. `own` and `salt` are new for every message; tests pass known ones. */
export async function encrypt(
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  message: string,
  own?: CryptoKeyPair,
  salt = crypto.getRandomValues(new Uint8Array(16)),
): Promise<Uint8Array<ArrayBuffer>> {
  const pair = own ?? ((await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair);
  const ownPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const devicePublic = fromBase64Url(target.p256dh);
  const deviceKey = await crypto.subtle.importKey('raw', devicePublic, CURVE, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, pair.privateKey, 256));
  const secret = await hkdf(shared, fromBase64Url(target.auth), join(text.encode('WebPush: info\0'), devicePublic, ownPublic), 32);
  const key = await hkdf(secret, salt, text.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(secret, salt, text.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // 2 marks the last record
  const plain = join(text.encode(message), Uint8Array.of(2));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_SIZE);
  return join(salt, size, Uint8Array.of(ownPublic.length), ownPublic, sealed);
}

export async function createSigningKeys(): Promise<SigningKeys> {
  const pair = (await crypto.subtle.generateKey(SIGNING, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    publicKey: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
    privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey),
  };
}

/** Proof to the push service that the message is from the server the device subscribed to. */
export async function authorization(endpoint: string, keys: SigningKeys, contact: string, nowMs: number): Promise<string> {
  const part = (v: object) => toBase64Url(text.encode(JSON.stringify(v)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + TOKEN_LIFE_S, sub: contact };
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part(claims)}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGNING, false, ['sign']);
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(unsigned));
  return `vapid t=${unsigned}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

/** `gone`: the device no longer wants messages, or the app was removed from it. */
export type PushResult = 'sent' | 'gone' | 'failed';

export async function sendPush(
  target: PushTarget,
  message: string,
  { ttlS, urgent }: { ttlS: number; urgent: boolean },
  keys: SigningKeys,
  contact: string,
): Promise<PushResult> {
  try {
    const res = await fetch(target.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await authorization(target.endpoint, keys, contact, Date.now()),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(Math.max(60, Math.round(ttlS))),
        Urgency: urgent ? 'high' : 'normal',
      },
      body: await encrypt(target, message),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      await res.body?.cancel();
      return 'sent';
    }
    // The endpoint is a secret, so only its host is logged
    console.warn(`${new URL(target.endpoint).host} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.status === 404 || res.status === 410 ? 'gone' : 'failed';
  } catch (e) {
    console.warn(`Push failed: ${e}`);
    return 'failed';
  }
}
