"""
Find the Cloudflare Pages projects that serve the forecast data.

Deploys go to a project's name, which can be changed in the dashboard. Its pages.dev address can't, and is what the app
reads, so projects are looked up by address.

Usage:
    python pipeline/pages_projects.py gfs,ecmwf,hrrr 'theweatherprobably-{model}.pages.dev'

Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Prints {"gfs": "<project name>", ...}, and sets it as the step
output `projects` in GitHub Actions.
"""

import json
import os
import sys
import urllib.request
from typing import Dict, List

API = 'https://api.cloudflare.com/client/v4/accounts/{account}/pages/projects?page={page}'
MAX_PAGES = 20


def fetch_projects() -> List[dict]:
    projects: List[dict] = []
    for page in range(1, MAX_PAGES + 1):
        req = urllib.request.Request(
            API.format(account=os.environ['CLOUDFLARE_ACCOUNT_ID'], page=page),
            headers={'Authorization': f"Bearer {os.environ['CLOUDFLARE_API_TOKEN']}", 'User-Agent': 'weather-ingest/1.0'},
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.load(resp)
        projects += data['result']
        if not data['result'] or len(projects) >= data.get('result_info', {}).get('total_count', 0):
            break
    return projects


def match_projects(projects: List[dict], models: List[str], address: str) -> Dict[str, str]:
    by_address = {p['subdomain']: p['name'] for p in projects}
    missing = [m for m in models if address.format(model=m) not in by_address]
    if missing:
        raise SystemExit(f"::error::No Pages project has the address of: {', '.join(missing)}")
    return {m: by_address[address.format(model=m)] for m in models}


def main() -> None:
    models, address = sys.argv[1].split(','), sys.argv[2]
    found = match_projects(fetch_projects(), models, address)
    print('::notice title=Pages projects::' + ', '.join(f'{m} -> {name}' for m, name in found.items()))
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as fh:
            fh.write(f'projects={json.dumps(found)}\n')


if __name__ == '__main__':
    main()
