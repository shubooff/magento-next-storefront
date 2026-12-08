let lastStore: string | null = null;

export function remember(code: string) {
  lastStore = code;
  return lastStore;
}
