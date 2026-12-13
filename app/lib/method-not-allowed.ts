/** 405 with the mandatory Allow header (RFC 9110 §15.5.6). Body matches
 *  the plain-text response the POST-only API routes already returned. */
export function methodNotAllowed(allow: string): Response {
  return new Response("Method not allowed", {
    status: 405,
    headers: { Allow: allow },
  });
}

/** Null when the request method is allowed, else the 405 to return. */
export function requireMethod(
  request: Request,
  method: string,
  allow: string = method,
): Response | null {
  return request.method === method ? null : methodNotAllowed(allow);
}
