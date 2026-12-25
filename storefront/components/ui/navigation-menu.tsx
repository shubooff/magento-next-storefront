import { NavigationMenu as NavigationMenuPrimitive } from "@base-ui/react/navigation-menu";
import { cn } from "cn";
import type { ComponentPropsWithRef, RefObject } from "react";

// Base UI's navigation menu, styled as the Shell boards draw the mega menu (spec 11; DS-6): one
// full-width panel under the element `anchor` returns (the header), a flat `--overlay` scrim below
// the header, both faded by opacity at `duration-slow` and `ease-standard` (spec 11 section 1.1: no
// blur, no moving or resizing transitions). The triggers and links are styled by the caller.

function NavigationMenu({
  anchor,
  container,
  panelLabel,
  className,
  children,
  ...props
}: NavigationMenuPrimitive.Root.Props & {
  /** The element the panel spans, directly below it. */
  anchor: RefObject<Element | null> | (() => Element | null);
  /**
   * The stacking context the panel and overlay render into: the overlay covers the viewport
   * inside it (fixed, so it never makes the page taller) under the anchor's own layer (z-10, with
   * its background), and the panel sits above both (z-20).
   */
  container: RefObject<HTMLElement | null>;
  /** Names the open panel's landmark: it renders outside the menu's own (#711). */
  panelLabel: string | undefined;
}) {
  return (
    <NavigationMenuPrimitive.Root data-slot="navigation-menu" className={className} {...props}>
      {children}
      <NavigationMenuPrimitive.Portal
        container={container}
        render={<nav aria-label={panelLabel} />}
      >
        <NavigationMenuPrimitive.Backdrop
          data-slot="navigation-menu-overlay"
          className="fixed inset-0 bg-overlay transition-opacity duration-(--duration-slow) ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0"
        />
        <NavigationMenuPrimitive.Positioner
          anchor={anchor}
          side="bottom"
          align="start"
          // The panel covers the header's bottom rule, as the board draws it.
          sideOffset={-1}
          collisionAvoidance={{ side: "none", align: "none" }}
          className="z-20 h-(--positioner-height) w-(--anchor-width)"
        >
          <NavigationMenuPrimitive.Popup
            // The landmark is the portal's element, around it.
            render={<div />}
            data-slot="navigation-menu-panel"
            className="relative h-(--popup-height) w-full border-b bg-popover text-popover-foreground shadow-md transition-opacity duration-(--duration-slow) ease-standard outline-none data-ending-style:opacity-0 data-starting-style:opacity-0"
          >
            <NavigationMenuPrimitive.Viewport className="relative size-full overflow-hidden" />
          </NavigationMenuPrimitive.Popup>
        </NavigationMenuPrimitive.Positioner>
      </NavigationMenuPrimitive.Portal>
    </NavigationMenuPrimitive.Root>
  );
}

function NavigationMenuList({
  className,
  ...props
}: ComponentPropsWithRef<typeof NavigationMenuPrimitive.List>) {
  return (
    <NavigationMenuPrimitive.List
      data-slot="navigation-menu-list"
      className={cn("list-none", className)}
      {...props}
    />
  );
}

function NavigationMenuItem({
  className,
  ...props
}: ComponentPropsWithRef<typeof NavigationMenuPrimitive.Item>) {
  return (
    <NavigationMenuPrimitive.Item
      data-slot="navigation-menu-item"
      className={cn("min-w-0", className)}
      {...props}
    />
  );
}

function NavigationMenuTrigger(props: NavigationMenuPrimitive.Trigger.Props) {
  return <NavigationMenuPrimitive.Trigger data-slot="navigation-menu-trigger" {...props} />;
}

/** One panel's content: as wide as the anchor; switching panels cross-fades. */
function NavigationMenuContent({ className, ...props }: NavigationMenuPrimitive.Content.Props) {
  return (
    <NavigationMenuPrimitive.Content
      data-slot="navigation-menu-content"
      className={cn(
        "w-(--anchor-width) transition-opacity duration-(--duration-slow) ease-standard data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

function NavigationMenuLink(props: NavigationMenuPrimitive.Link.Props) {
  return <NavigationMenuPrimitive.Link data-slot="navigation-menu-link" {...props} />;
}

export {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
};
