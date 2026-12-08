let client: object | null = null;

export function redis() {
  client ??= {};
  return client;
}
