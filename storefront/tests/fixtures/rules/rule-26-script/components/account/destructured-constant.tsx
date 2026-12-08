const STYLES = { row: "flex w-full gap-2 px-3 py-2" };
const { row } = STYLES;

// A raw button whose classes are destructured from a module's own object.
export function Row() {
  return (
    <button type="button" className={row}>
      Row
    </button>
  );
}
