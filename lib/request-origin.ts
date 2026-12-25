const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isSameOriginRequest(request: Request, development = process.env.NODE_ENV === "development") {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || (site && site !== "same-origin" && site !== "none")) return false;

  try {
    const requestUrl = new URL(request.url);
    const host = request.headers.get("host");
    const target = host ? new URL(`${requestUrl.protocol}//${host}`) : requestUrl;
    if (origin === target.origin) return true;

    // Next dev can normalize the request authority to localhost for a 127.0.0.1 navigation.
    if (!development || site !== "same-origin") return false;
    const source = new URL(origin);
    return source.origin === origin && source.protocol === target.protocol && source.port === target.port
      && LOOPBACK_HOSTS.has(source.hostname) && LOOPBACK_HOSTS.has(target.hostname);
  } catch {
    return false;
  }
}
