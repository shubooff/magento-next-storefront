export function proxy(request: Request & { cookies: Map<string, string> }) {
  return request.cookies.get("cart");
}
