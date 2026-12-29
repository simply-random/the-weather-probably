// Starts the "Ingest Worldwide Weather Grids" job on GitHub on time. GitHub's own schedule can run hours late or skip;
// a started job that finds no new run ends in seconds, so extra starts are harmless.
export default {
  async scheduled(_event, env) {
    const res = await fetch(`${env.GITHUB_API}/repos/${env.REPO}/actions/workflows/${env.WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${env.DISPATCH_TOKEN}`,
        'Content-Type': 'application/json',
        'User-Agent': 'weather-timer',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(20_000),
    });
    // Throwing marks the run as failed under the Worker's cron events in the Cloudflare dashboard
    if (!res.ok) throw new Error(`GitHub answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
    console.log(`Started ${env.WORKFLOW}`);
  },
};
