/** Passes the app's notification settings on to the Worker in notify/, which has no public address of its own. */
export const onRequest = ({ request, env }: { request: Request; env: { NOTIFY: { fetch: typeof fetch } } }) =>
  env.NOTIFY.fetch(request);
