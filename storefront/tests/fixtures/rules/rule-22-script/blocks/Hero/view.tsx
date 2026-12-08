export function Hero({ tone }: { tone: number }) {
  return <div style={{ background: `oklch(0.7 0.1 ${tone})` }} />;
}
