/** The few parts of the Workers runtime that notify/ uses. */
declare module 'cloudflare:workers' {
  export interface Storage {
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    deleteAll(): Promise<void>;
    setAlarm(atMs: number): Promise<void>;
    deleteAlarm(): Promise<void>;
  }
  export class DurableObject<Env> {
    constructor(ctx: { storage: Storage }, env: Env);
    protected ctx: { storage: Storage };
    protected env: Env;
  }
}
