function hostOf(value) {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

function allowedHosts(request, env) {
  const hosts = [
    request.headers.get("x-forwarded-host"),
    request.headers.get("host"),
    request.nextUrl?.host,
    env.NEXTAUTH_URL ? hostOf(env.NEXTAUTH_URL) : null,
  ];
  return new Set(hosts.filter(Boolean).map((value) => value.split(",")[0].trim().toLowerCase()));
}

export function sameOrigin(request, env = process.env) {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  const host = hostOf(origin);
  if (!host) return false;
  return allowedHosts(request, env).has(host);
}
