// A raw button whose classes are a constant inside the component.
export function Row() {
  const cls = "flex w-full gap-2 px-3 py-2";
  return (
    <button type="button" className={cls}>
      Row
    </button>
  );
}
