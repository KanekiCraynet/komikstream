/**
 * Clerk Frontend API proxy (the `frontendApiProxy` middleware option other
 * Clerk SDKs ship; @clerk/react-router 3.5.12 has no such option, and
 * @clerk/backend is only a transitive dep, so this mirrors its
 * clerkFrontendApiProxy semantics).
 *
 * Why not a vercel.json rewrite /__clerk/* -> clerk.kuromanga.id/*: the
 * rewrite forwards Host: kuromanga.id, Clerk cannot attribute the request
 * to an instance, and every call 400s with `host_invalid` (verified live
 * 13 Dec 2026: /__clerk/v1/environment 400, clerk.kuromanga.id/v1/environment
 * 200). A real FAPI proxy forwards to frontend-api.clerk.dev with
 * Clerk-Proxy-Url + Clerk-Secret-Key + X-Forwarded-For headers instead.
 */
export const CLERK_PROXY_PATH = "/__clerk";
const FAPI_BASE = "https://frontend-api.clerk.dev";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

function errorResponse(code: string, message: string, status: number) {
  return Response.json(
    { errors: [{ code, message }] },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function isClerkProxyPath(pathname: string): boolean {
  return pathname === CLERK_PROXY_PATH || pathname.startsWith(`${CLERK_PROXY_PATH}/`);
}

/** Forward one /__clerk/* request to Clerk's Frontend API. */
export async function clerkFrontendApiProxy(
  request: Request,
  fetchFn: typeof fetch = fetch,
): Promise<Response> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    return errorResponse("proxy_configuration_error", "Missing CLERK_SECRET_KEY", 500);
  }
  const url = new URL(request.url);
  const targetPath = url.pathname.slice(CLERK_PROXY_PATH.length) || "/";
  const target = new URL(`${FAPI_BASE}${targetPath}`);
  target.search = url.search;
  // SSRF guard (CVE-2026-34076 class): a crafted //evil path must never
  // move the secret key to another host.
  if (target.host !== new URL(FAPI_BASE).host) {
    return errorResponse("proxy_request_failed", "Resolved target host mismatch", 400);
  }

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP.has(key.toLowerCase())) headers.set(key, value);
  });
  const proxyUrl = `${url.origin}${CLERK_PROXY_PATH}`;
  headers.set("Clerk-Proxy-Url", proxyUrl);
  headers.set("Clerk-Secret-Key", secretKey);
  headers.set("Accept-Encoding", "identity");
  if (!headers.has("X-Forwarded-Host")) headers.set("X-Forwarded-Host", url.host);
  if (!headers.has("X-Forwarded-Proto")) {
    headers.set("X-Forwarded-Proto", url.protocol.replace(":", ""));
  }
  const clientIp =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (clientIp) headers.set("X-Forwarded-For", clientIp);

  let response: Response;
  try {
    response = await fetchFn(target.toString(), {
      method: request.method,
      headers,
      redirect: "manual",
      ...(request.body
        ? { body: request.body, duplex: "half" as const }
        : {}),
    } as RequestInit);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return errorResponse("proxy_request_failed", `Failed to proxy request: ${message}`, 502);
  }

  const responseHeaders = new Headers();
  response.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (HOP_BY_HOP.has(lower) || lower === "content-encoding") return;
    if (lower === "set-cookie") responseHeaders.append(key, value);
    else responseHeaders.set(key, value);
  });
  const location = response.headers.get("location");
  if (location) {
    try {
      const locationUrl = new URL(location, FAPI_BASE);
      if (locationUrl.host === new URL(FAPI_BASE).host) {
        responseHeaders.set(
          "Location",
          `${proxyUrl}${locationUrl.pathname}${locationUrl.search}${locationUrl.hash}`,
        );
      }
    } catch {
      // keep upstream Location as-is
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

/** Root middleware: intercept /__clerk/* before clerkMiddleware runs. */
export function clerkProxyMiddleware() {
  return async (
    args: { request: Request },
    next: () => Promise<Response>,
  ): Promise<Response> => {
    if (!isClerkProxyPath(new URL(args.request.url).pathname)) return next();
    return clerkFrontendApiProxy(args.request);
  };
}
