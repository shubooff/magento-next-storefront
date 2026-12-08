export async function GET(request: Request & { cookies: Map<string, string> }) {
  const { cookies } = request;
  return Response.json(cookies.size);
}
