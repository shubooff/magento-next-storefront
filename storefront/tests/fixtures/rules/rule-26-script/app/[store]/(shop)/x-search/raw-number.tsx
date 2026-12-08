export function Quantity({ wide }: { wide: boolean }) {
  return <input type="number" className={wide ? "w-24 px-2" : "w-16 px-2"} />;
}
