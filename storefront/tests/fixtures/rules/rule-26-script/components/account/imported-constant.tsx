import { TEXT_LINK } from "@/components/account/styles";

// A raw button with classes from a module outside components/ui/, plus its own.
export function Forgot() {
  return (
    <button type="button" className={`${TEXT_LINK} ml-auto`}>
      Forgot
    </button>
  );
}
