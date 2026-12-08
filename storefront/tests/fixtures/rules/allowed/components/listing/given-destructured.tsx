import { cn } from "cn";

// A prop destructured in the body, then used whole and joined (rule 26).
export function Given(props: { className?: string }) {
  const { className } = props;
  return (
    <button type="button" className={cn(className, props.className)}>
      1
    </button>
  );
}
