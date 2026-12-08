export async function renderCached(uid: string) {
  "use cache: remote";
  return uid;
}
