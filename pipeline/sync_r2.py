"""
Sync latest forecast grids (`latest.json`, `manifest.json`, `<layer>/<HHH>.i16.gz`) to Cloudflare R2
($0/month free tier: 10 GB storage, 1M Class A ops/mo, 10M Class B ops/mo, $0 egress) and prune older runs
so bucket usage stays well inside the free tier.

Default lean set (`hrrr,gfs,ecmwf`) with per-model cadence throttling keeps monthly Class A ops comfortably
below 1M/mo and total storage around ~1.0-1.5 GB for 2 runs.

Environment variables:
    R2_ACCOUNT_ID        Cloudflare account ID
    R2_ACCESS_KEY_ID     R2 API token access key
    R2_SECRET_ACCESS_KEY R2 API token secret key
    R2_BUCKET            Bucket name (e.g. the-weather-probably)

Usage:
    python pipeline/sync_r2.py --dry-run
    python pipeline/sync_r2.py --models hrrr,gfs,ecmwf --keep-runs 2
    python pipeline/sync_r2.py --models hrrr,gfs,ecmwf --cadence hrrr=3,gfs=6
"""

import argparse
import concurrent.futures
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple


DEFAULT_MODELS = 'hrrr,gfs,ecmwf'
DEFAULT_LAYERS = (
    'temp2m', 'feels', 'dew2m', 'wind10m', 'gust', 'precip', 'radar', 'wx', 'cloud', 'solar', 'pressure',
)
DEFAULT_CADENCE_HOURS: Dict[str, float] = {
    'hrrr': 3.0,
    'gfs': 6.0,
    'ecmwf': 6.0,
    'nbm': 12.0,
}


def make_r2_client():
    import boto3

    account = os.environ['R2_ACCOUNT_ID']
    return boto3.client(
        's3',
        endpoint_url=f'https://{account}.r2.cloudflarestorage.com',
        aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
        aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],
        region_name='auto',
    )


def parse_cadence_overrides(raw: str) -> Dict[str, float]:
    out = dict(DEFAULT_CADENCE_HOURS)
    for item in raw.split(','):
        part = item.strip()
        if not part:
            continue
        if '=' not in part:
            raise ValueError(f'Invalid --cadence entry "{part}" (expected model=hours)')
        model, val = part.split('=', 1)
        out[model.strip().lower()] = max(0.0, float(val.strip()))
    return out


def parse_run_dir(run_dir_name: str) -> Optional[datetime]:
    if len(run_dir_name) >= 10 and run_dir_name[:10].isdigit():
        try:
            return datetime.strptime(run_dir_name[:10], '%Y%m%d%H').replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def fetch_remote_latest(client, bucket: str, model: str) -> Optional[dict]:
    """Read remote latest.json using a cheap Class B get_object (10M/mo free)."""
    key = f'forecast/{model}/latest.json'
    try:
        resp = client.get_object(Bucket=bucket, Key=key)
        return json.loads(resp['Body'].read().decode('utf-8'))
    except Exception as exc:
        code = getattr(exc, 'response', {}).get('Error', {}).get('Code', '')
        status = getattr(exc, 'response', {}).get('ResponseMetadata', {}).get('HTTPStatusCode')
        if code in ('NoSuchKey', '404', 'NotFound') or status == 404:
            return None
        raise


def list_existing_keys(client, bucket: str, prefix: str) -> Set[str]:
    keys: Set[str] = set()
    paginator = client.get_paginator('list_objects_v2')
    for page in paginator.paginate(Bucket=bucket, Prefix=prefix):
        for obj in page.get('Contents', []):
            keys.add(obj['Key'])
    return keys


def upload_file(client, bucket: str, path: Path, key: str, immutable: bool = True) -> None:
    extra: Dict[str, str] = {}
    if key.endswith('.json'):
        extra['ContentType'] = 'application/json; charset=utf-8'
        extra['CacheControl'] = 'public, max-age=120' if key.endswith('latest.json') else 'public, max-age=3600'
    elif key.endswith('.gz'):
        extra['ContentType'] = 'application/octet-stream'
        extra['ContentEncoding'] = 'gzip'
        extra['CacheControl'] = 'public, max-age=604800, immutable' if immutable else 'public, max-age=3600'
    client.upload_file(str(path), bucket, key, ExtraArgs=extra)


def upload_json(client, bucket: str, payload: dict, key: str, max_age: int = 3600) -> None:
    body = json.dumps(payload, separators=(',', ':')).encode('utf-8')
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=body,
        ContentType='application/json; charset=utf-8',
        CacheControl=f'public, max-age={max_age}',
    )


def filter_manifest(manifest: dict, present_layers: Set[str]) -> dict:
    """Strip unsynced layers from the uploaded manifest copy without touching local files."""
    filtered = dict(manifest)
    if isinstance(manifest.get('layers'), dict):
        filtered['layers'] = {k: v for k, v in manifest['layers'].items() if k in present_layers}
    if isinstance(manifest.get('hours'), dict):
        filtered['hours'] = {k: v for k, v in manifest['hours'].items() if k in present_layers}
    return filtered


def collect_local_files(run_dir: Path, layers: Sequence[str]) -> Tuple[List[Tuple[Path, str, str]], Set[str]]:
    items: List[Tuple[Path, str, str]] = []
    present_layers: Set[str] = set()
    for layer in layers:
        layer_dir = run_dir / layer
        if not layer_dir.exists():
            continue
        found = sorted(layer_dir.glob('*.i16.gz'))
        if found:
            present_layers.add(layer)
        for f in found:
            items.append((f, layer, f.name))
    return items, present_layers


def sync_model(
    client,
    bucket: str,
    root: Path,
    model: str,
    layers: Sequence[str],
    keep_runs: int = 2,
    workers: int = 12,
    cadence_h: float = 0.0,
    force: bool = False,
    dry_run: bool = False,
) -> Dict[str, object]:
    model_dir = root / 'forecast' / model
    latest_path = model_dir / 'latest.json'
    if not latest_path.exists():
        logging.warning('Skipping %s: %s not found.', model, latest_path)
        return {'model': model, 'files': 0, 'bytes': 0, 'uploaded': 0, 'deleted': 0, 'cadence_h': cadence_h}

    latest = json.loads(latest_path.read_text(encoding='utf-8'))
    run_dir_name = latest['dir']
    run_dir = model_dir / run_dir_name
    manifest_path = run_dir / 'manifest.json'
    if not manifest_path.exists():
        logging.warning('Skipping %s: %s not found.', model, manifest_path)
        return {'model': model, 'files': 0, 'bytes': 0, 'uploaded': 0, 'deleted': 0, 'cadence_h': cadence_h}

    local_items, present_layers = collect_local_files(run_dir, layers)
    total_bytes = sum(p.stat().st_size for p, _, _ in local_items)
    manifest_raw = json.loads(manifest_path.read_text(encoding='utf-8'))
    filtered_manifest = filter_manifest(manifest_raw, present_layers)

    if dry_run:
        runs_per_mo = (24.0 / cadence_h) * 30.0 if cadence_h > 0 else 30.0
        est_ops = int(round(runs_per_mo * (len(local_items) + 3)))
        logging.info(
            '[dry-run] %s %s: %d files (%.1f MB, layers=%d/%d), cadence=%.1fh -> ~%s Class A ops/mo',
            model,
            run_dir_name,
            len(local_items),
            total_bytes / (1024 * 1024),
            len(filtered_manifest.get('layers', {})),
            len(manifest_raw.get('layers', {})),
            cadence_h,
            f'{est_ops:,}',
        )
        return {
            'model': model,
            'files': len(local_items),
            'bytes': total_bytes,
            'uploaded': 0,
            'deleted': 0,
            'cadence_h': cadence_h,
            'est_ops_mo': est_ops,
        }

    # Short-circuit with a Class B read before calling list_objects_v2 (Class A op)
    if not force:
        remote_latest = fetch_remote_latest(client, bucket, model)
        if remote_latest:
            remote_dir = str(remote_latest.get('dir', ''))
            synced_files = int(remote_latest.get('synced_files', -1))
            if remote_dir == run_dir_name and synced_files >= len(local_items):
                logging.info('Skipping %s %s: already synced (%d files, 0 Class A ops).',
                             model, run_dir_name, synced_files)
                return {'model': model, 'files': len(local_items), 'bytes': total_bytes,
                        'uploaded': 0, 'deleted': 0, 'cadence_h': cadence_h}
            remote_dt = parse_run_dir(remote_dir)
            local_dt = parse_run_dir(run_dir_name)
            if remote_dt and local_dt and local_dt > remote_dt and cadence_h > 0:
                gap_h = (local_dt - remote_dt).total_seconds() / 3600.0
                if gap_h < cadence_h:
                    logging.info(
                        'Throttling %s %s: only %.1fh newer than %s (cadence %.1fh, 0 Class A ops).',
                        model, run_dir_name, gap_h, remote_dir, cadence_h,
                    )
                    return {'model': model, 'files': len(local_items), 'bytes': total_bytes,
                            'uploaded': 0, 'deleted': 0, 'cadence_h': cadence_h}

    existing = list_existing_keys(client, bucket, f'forecast/{model}/')
    to_upload: List[Tuple[Path, str]] = []
    for f, layer, name in local_items:
        key = f'forecast/{model}/{run_dir_name}/{layer}/{name}'
        if key not in existing:
            to_upload.append((f, key))

    manifest_key = f'forecast/{model}/{run_dir_name}/manifest.json'
    latest_key = f'forecast/{model}/latest.json'

    if to_upload:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [pool.submit(upload_file, client, bucket, p, k) for p, k in to_upload]
            for fut in concurrent.futures.as_completed(futs):
                fut.result()

    # Upload filtered manifest and latest.json last so clients only see complete runs
    upload_json(client, bucket, filtered_manifest, manifest_key, max_age=3600)
    latest_payload = dict(latest)
    latest_payload['synced_files'] = len(local_items)
    upload_json(client, bucket, latest_payload, latest_key, max_age=120)

    # Prune old runs beyond keep_runs to stay comfortably inside R2's 10 GB free tier
    run_names = sorted({k.split('/')[2] for k in existing if len(k.split('/')) >= 4} | {run_dir_name}, reverse=True)
    stale_runs = set(run_names[keep_runs:])
    stale_keys = [k for k in existing if len(k.split('/')) >= 4 and k.split('/')[2] in stale_runs]
    deleted = 0
    for i in range(0, len(stale_keys), 1000):
        batch = [{'Key': k} for k in stale_keys[i:i + 1000]]
        client.delete_objects(Bucket=bucket, Delete={'Objects': batch})
        deleted += len(batch)

    logging.info('%s %s: uploaded %d new files, pruned %d stale files (keeping %s).',
                 model, run_dir_name, len(to_upload) + 2, deleted, run_names[:keep_runs])
    return {
        'model': model,
        'files': len(local_items),
        'bytes': total_bytes,
        'uploaded': len(to_upload) + 2,
        'deleted': deleted,
        'cadence_h': cadence_h,
    }


def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    parser = argparse.ArgumentParser(description='Sync forecast grids to Cloudflare R2')
    parser.add_argument('--root', type=Path, default=Path('./data'))
    parser.add_argument('--models', default=DEFAULT_MODELS)
    parser.add_argument('--layers', default=','.join(DEFAULT_LAYERS))
    parser.add_argument('--cadence', default='', help='Comma-separated model=hours overrides (0 disables)')
    parser.add_argument('--keep-runs', type=int, default=2)
    parser.add_argument('--workers', type=int, default=12)
    parser.add_argument('--force', action='store_true', help='Bypass cadence and already-synced checks')
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()

    cadence_map = parse_cadence_overrides(args.cadence)
    client = None if args.dry_run else make_r2_client()
    bucket = os.environ.get('R2_BUCKET', 'the-weather-probably')
    models = [m.strip().lower() for m in args.models.split(',') if m.strip()]
    layers = [l.strip() for l in args.layers.split(',') if l.strip()]

    results = []
    for model in models:
        res = sync_model(
            client,
            bucket,
            args.root,
            model,
            layers,
            keep_runs=args.keep_runs,
            workers=args.workers,
            cadence_h=cadence_map.get(model, 0.0),
            force=args.force,
            dry_run=args.dry_run,
        )
        results.append(res)

    if args.dry_run:
        total_bytes = sum(int(r['bytes']) for r in results)
        total_files = sum(int(r['files']) for r in results)
        total_ops = sum(int(r.get('est_ops_mo', 0)) for r in results)
        one_run_gb = total_bytes / (1024 ** 3)
        keep_gb = one_run_gb * args.keep_runs
        logging.info(
            '[dry-run] SUMMARY (%s): %d files, %.2f GB/run, ~%.2f GB for keep-runs=%d (cap 10 GB), '
            '~%s est Class A ops/mo (free cap 1,000,000)',
            ','.join(models), total_files, one_run_gb, keep_gb, args.keep_runs, f'{total_ops:,}',
        )


if __name__ == '__main__':
    main()
