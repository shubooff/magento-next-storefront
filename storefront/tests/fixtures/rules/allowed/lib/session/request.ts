export function hasCartCookie(request: Request & { cookies: Map<string, string> }) {
  return request.cookies.has("cart");
}
