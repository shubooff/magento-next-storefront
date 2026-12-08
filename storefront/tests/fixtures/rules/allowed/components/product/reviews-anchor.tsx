import { Link } from "@/components/ui/link";

export function ReviewsAnchor({ label }: { label: string }) {
  return <Link href="#reviews" className="text-signal">{label}</Link>;
}

export function AddAnchor({ label }: { label: string }) {
  return <Link href="#add" className="text-signal">{label}</Link>;
}

export function JumpAnchor({ open, suffix }: { open: boolean; suffix: string }) {
  return (
    <>
      <Link href={open ? "#add" : "#top"}>add</Link>
      <Link href={"#fab" + suffix}>fab</Link>
    </>
  );
}

export function AddIcon() {
  return (
    <svg aria-hidden="true">
      <use xlinkHref="#add" />
    </svg>
  );
}
