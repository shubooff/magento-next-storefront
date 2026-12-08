export function Choice({ round }: { round: boolean }) {
  return <input type={round ? "radio" : "text"} className="size-4 rounded-full border" />;
}
