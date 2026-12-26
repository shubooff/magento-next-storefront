import * as React from "react";
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";
import { ChevronRightIcon, MoreHorizontalIcon } from "lucide-react";

import { fitTrail } from "@/components/ui/breadcrumb-fit";
import { Link } from "@/components/ui/link";

// The design system's Breadcrumbs (`nl-breadcrumbs`) as the boards draw them: 13 px on an 18 px
// line, 4 px apart, each crumb a link in the text colour followed by a muted 14 px chevron in the
// same item, the current page last.

const CRUMB_LINK = "wrap-label outline-none hover:underline focus-visible:focus-ring";

function Breadcrumb({
  className,
  label,
  ...props
}: React.ComponentProps<"nav"> & {
  /** The landmark's name, such as "Breadcrumb" (from the message catalogue). */
  label: string;
}) {
  return <nav aria-label={label} data-slot="breadcrumb" className={cn(className)} {...props} />;
}

function BreadcrumbList({ className, ...props }: React.ComponentProps<"ol">) {
  return (
    <ol
      data-slot="breadcrumb-list"
      className={cn(
        "flex flex-wrap items-center gap-1 text-[13px] leading-[18px] wrap-break-word",
        className,
      )}
      {...props}
    />
  );
}

function BreadcrumbItem({ className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="breadcrumb-item"
      className={cn("inline-flex min-w-0 items-center gap-1", className)}
      {...props}
    />
  );
}

function BreadcrumbLink({ className, render, ...props }: useRender.ComponentProps<"a">) {
  return useRender({
    defaultTagName: "a",
    props: mergeProps<"a">(
      {
        className: cn(CRUMB_LINK, className),
      },
      props,
    ),
    render,
    state: {
      slot: "breadcrumb-link",
    },
  });
}

function BreadcrumbPage({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="breadcrumb-page"
      aria-current="page"
      className={cn("font-medium wrap-label text-foreground", className)}
      {...props}
    />
  );
}

function BreadcrumbSeparator({ children, className, ...props }: React.ComponentProps<"li">) {
  return (
    <li
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      className={cn("[&>svg]:size-3.5", className)}
      {...props}
    >
      {children ?? <ChevronRightIcon />}
    </li>
  );
}

function BreadcrumbEllipsis({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="breadcrumb-ellipsis"
      role="presentation"
      aria-hidden="true"
      className={cn("flex size-5 items-center justify-center [&>svg]:size-4", className)}
      {...props}
    >
      <MoreHorizontalIcon />
    </span>
  );
}

/**
 * A trail of crumbs as the design system draws it: "Home", each ancestor a link with its chevron in
 * the same item, then the current page. The visible trail starts at the home page (owner,
 * 2026-11-23, D-101); the structured data's `BreadcrumbList` leaves Home out (D-074).
 */
function BreadcrumbTrail({
  label,
  home,
  crumbs,
  current,
  className,
}: {
  label: string;
  /** The home crumb's text ("Home"). */
  home: string;
  crumbs: readonly { readonly key: string; readonly name: string; readonly path: string }[];
  /** The page's own name; a `Placeholder` while the page is read. */
  current: React.ReactNode;
  className?: string;
}) {
  const fit = fitTrail(
    home,
    crumbs.map((crumb) => crumb.name),
    typeof current === "string" ? current : undefined,
  );
  const link = (name: string, path: string) => (
    <>
      <Link href={path} className={`${CRUMB_LINK} truncate`}>
        {name}
      </Link>
      <TrailChevron />
    </>
  );
  return (
    <Breadcrumb label={label} className={cn("@container", className)}>
      {/* One line whatever the font: a trail that wraps could wrap differently once the web font
          replaces its fallback, and move the page below it after first paint (DS-7: 0.23 on a
          product). Too long for the line, the current page is cut first, down to about eight
          letters: it is the page's heading too. Before that, the first ancestors leave as a whole for
          a "…" (`fitTrail`, #791). The ancestors could still be cut, so that a name wider than
          estimated neither widens the page nor takes the current page's last letters. */}
      <BreadcrumbList className="flex-nowrap">
        <BreadcrumbItem className="shrink-0">{link(home, "/")}</BreadcrumbItem>
        {fit.more && (
          <BreadcrumbItem
            aria-hidden="true"
            data-slot="breadcrumb-more"
            className={cn("hidden shrink-0 text-muted-foreground", fit.more)}
          >
            …
            <TrailChevron />
          </BreadcrumbItem>
        )}
        {crumbs.map((crumb, index) => (
          <BreadcrumbItem key={crumb.key} className={fit.ancestors[index]}>
            {link(crumb.name, crumb.path)}
          </BreadcrumbItem>
        ))}
        <BreadcrumbItem className={fit.current}>
          <BreadcrumbPage className="truncate">{current}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function TrailChevron() {
  return (
    <ChevronRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
  );
}

export {
  BreadcrumbTrail,
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
};
