// Rule 2: the Cookie Store API, outside lib/session/.
export async function readHint(): Promise<string | undefined> {
  const entry = await window.cookieStore.get("sf_cart_lines");
  return entry?.value;
}

export async function clearHint(): Promise<void> {
  await cookieStore.delete("sf_cart_lines");
}
