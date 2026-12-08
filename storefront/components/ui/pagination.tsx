import { cva, type VariantProps } from "class-variance-authority";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { cloneElement } from "react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button-variants";

// The design system's Pagination (`nl-pagination`, `nl-page`, its bundle.css) as the Category and
// Search boards draw it (spec 07 section 4). It is markup only, with no hook and no Base UI part, so
// a server component renders it and the listing's page links work without the app's bundle. A link
// is an `<a>`, or the element given as `render` (the Link wrapper, `ListingLink`) with the classes
// and attributes merged into it. Like `button-variants.ts`, the classes join without tailwind-merge:
// no two parts set the same property.

type AnchorProps = ComponentProps<"a">;
/** The element a link renders as, such as `<ListingLink href={…} scroll />`. */
type RenderElement = ReactElement<{ className?: string; children?: ReactNode }>;

/** `props` drawn as `render` (its own props kept, the classes joined), or as an `<a>`. */
function renderLink(render: RenderElement | undefined, { children, ...props }: AnchorProps) {
  if (!render) return <a {...props}>{children}</a>;
  const own = render.props;
  return cloneElement(render, {
    ...props,
    ...own,
    className: own.className ? `${props.className} ${own.className}` : props.className,
    children,
  });
}

/** The landmark, named by the caller ("Pages", from the message catalogue). */
function Pagination({
  label,
  ...props
}: Omit<ComponentProps<"nav">, "aria-label"> & {
  /** The landmark's name, such as "Pages" (from the message catalogue). */
  label: string;
}) {
  return <nav aria-label={label} data-slot="pagination" {...props} />;
}

/**
 * `nl-pagination ul`: one wrapping row, 4 px apart; at the start as the design system draws it
 * (the account's orders), or centred under a grid (the listing).
 */
const paginationContentVariants = cva("flex flex-wrap items-center gap-1", {
  variants: {
    align: { center: "justify-center", start: "justify-start" },
  },
  defaultVariants: { align: "center" },
});

function PaginationContent({
  className,
  align,
  ...props
}: ComponentProps<"ul"> & VariantProps<typeof paginationContentVariants>) {
  return (
    <ul
      data-slot="pagination-content"
      className={paginationContentVariants({ align, className })}
      {...props}
    />
  );
}

function PaginationItem(props: ComponentProps<"li">) {
  return <li data-slot="pagination-item" {...props} />;
}

/**
 * `nl-page`: a 32 px figure with a transparent 1 px edge, `accent` on hover; the current page is
 * outlined in ink at weight 600 (`is-current`), as the boards draw it.
 */
const paginationLinkVariants = cva(
  "figure inline-grid h-8 min-w-8 place-items-center rounded-md border px-1.5 text-[13px] leading-5 transition-colors outline-none hover:bg-accent focus-visible:focus-ring",
  {
    variants: {
      current: { true: "border-foreground font-semibold", false: "border-transparent" },
    },
    defaultVariants: { current: false },
  },
);

/** A page number: `aria-current="page"` on the current one. Give it an `aria-label` ("Page 2"). */
function PaginationLink({
  current = false,
  render,
  className,
  ...props
}: AnchorProps & {
  current?: boolean;
  /** The element to render, such as the Link wrapper with the page's `href`. */
  render?: RenderElement;
}) {
  return renderLink(render, {
    "aria-current": current ? "page" : undefined,
    "data-slot": "pagination-link",
    ...props,
    className: paginationLinkVariants({ current, className }),
  } as AnchorProps);
}

type StepProps = {
  /** Visible from the sm breakpoint, such as "Previous". */
  text: string;
  /** The accessible name, such as "Go to the previous page". */
  label: string;
  /** Where it leads; with neither `href` nor `render` it leads nowhere and is disabled. */
  href?: string;
  /** The element to render, such as the Link wrapper with the page's `href`. */
  render?: RenderElement;
  rel?: string;
};

/**
 * "Previous" or "Next": the design system's small ghost button, always there. Where it would lead
 * nowhere it is the design system's disabled link: an element with the link role and
 * `aria-disabled`, without an `href`, so it is not focusable and a screen reader reads it as a
 * dimmed link.
 */
function Step({
  slot,
  label,
  href,
  render,
  rel,
  children,
}: Omit<StepProps, "text"> & { slot: string; children: ReactNode }) {
  const className = buttonVariants({ variant: "ghost", size: "sm" });
  if (href === undefined && render === undefined) {
    return (
      <span
        role="link"
        aria-disabled="true"
        aria-label={label}
        data-slot={slot}
        className={className}
      >
        {children}
      </span>
    );
  }
  return renderLink(render, {
    href,
    rel,
    "aria-label": label,
    "data-slot": slot,
    className,
    children,
  } as AnchorProps);
}

function PaginationPrevious({ text, ...props }: StepProps) {
  return (
    <Step slot="pagination-previous" {...props}>
      <ChevronLeftIcon aria-hidden="true" className="size-4" />
      <span className="hidden sm:block">{text}</span>
    </Step>
  );
}

function PaginationNext({ text, ...props }: StepProps) {
  return (
    <Step slot="pagination-next" {...props}>
      <span className="hidden sm:block">{text}</span>
      <ChevronRightIcon aria-hidden="true" className="size-4" />
    </Step>
  );
}

/**
 * `nl-page-gap`: the gap between page numbers, its glyph from the message catalogue. It is its own
 * list item, hidden from assistive technology, so the list counts only the links.
 */
function PaginationEllipsis({ children }: { children: ReactNode }) {
  return (
    <li
      aria-hidden="true"
      data-slot="pagination-ellipsis"
      className="figure px-1 text-muted-foreground"
    >
      {children}
    </li>
  );
}

export {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
  paginationLinkVariants,
};
