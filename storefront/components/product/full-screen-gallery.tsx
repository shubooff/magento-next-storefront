"use client";

import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { Image } from "@/components/ui/image";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent, RefObject } from "react";

import { useTranslator } from "@/components/shell/locale-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import type { CatalogImage } from "@/lib/catalog/types";
import { IMAGE_SIZES } from "@/lib/image/sizes";

/** How far a finger travels sideways before it counts as a swipe, in CSS pixels. */
const SWIPE = 48;
/** The closest zoom: three times the fitted image. */
const MAX_ZOOM = 3;

type Zoom = { scale: number; x: number; y: number };
const FITTED: Zoom = { scale: 1, x: 0, y: 0 };

/**
 * The product's images full screen (the board "Product · desktop · full-screen gallery", DS-8):
 * the count and the image's own label above, the image fitted in the middle with Previous and Next
 * beside it from md, the thumbnails below. Esc and Close return focus to the button that opened
 * it; the arrow keys and a swipe move; double-click (or double-tap) zooms to twice the size at the
 * pointer and back, and two fingers pinch between one and three times. Zoom is a CSS transform, no
 * library (spec 11 section 1.1). The images come from the resizer at the viewport's width, the
 * shown one and only the next. Loaded on the first open, never with the page.
 */
export default function FullScreenGallery({
  images,
  initial,
  name,
  onClose,
  finalFocus,
}: {
  images: readonly CatalogImage[];
  initial: number;
  name: string;
  onClose: (index: number) => void;
  finalFocus: RefObject<HTMLButtonElement | null>;
}) {
  const t = useTranslator();
  // Mounted closed and opened on the next frame, so the dialog animates in (its starting style).
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const [index, setIndex] = useState(initial);
  const [zoom, setZoom] = useState<Zoom>(FITTED);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    x: number;
    y: number;
    distance: number;
    zoom: Zoom;
    /** Another finger took part: no swipe when the gesture ends. */
    multi: boolean;
  } | null>(null);
  const count = images.length;
  const image = images[index] ?? images[0];
  const next = count > 1 ? images[(index + 1) % count] : undefined;
  if (!image) return null;

  const go = (step: number) => {
    setZoom(FITTED);
    setIndex((current) => (current + step + count) % count);
  };

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      x: event.clientX,
      y: event.clientY,
      distance: distance(),
      zoom,
      multi: pointers.current.size > 1,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId) || !gesture.current) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const start = gesture.current;
    if (pointers.current.size === 2 && start.distance > 0) {
      const scale = Math.min(
        MAX_ZOOM,
        Math.max(1, (start.zoom.scale * distance()) / start.distance),
      );
      setZoom(scale === 1 ? FITTED : { ...start.zoom, scale });
    } else if (pointers.current.size === 1 && start.zoom.scale > 1) {
      setZoom({
        ...start.zoom,
        x: start.zoom.x + event.clientX - start.x,
        y: start.zoom.y + event.clientY - start.y,
      });
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    const single = pointers.current.size === 1;
    pointers.current.delete(event.pointerId);
    if (single) gesture.current = null;
    else {
      // A finger lifted after a pinch: the one left pans from where it is, at the zoom reached.
      const [rest] = pointers.current.values();
      if (rest) gesture.current = { x: rest.x, y: rest.y, distance: 0, zoom, multi: true };
      return;
    }
    if (!start || !single || start.multi || start.zoom.scale > 1 || zoom.scale > 1) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  };

  const onDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (zoom.scale > 1) {
      setZoom(FITTED);
      return;
    }
    // Zoom in at the pointer: the point under it stays where it is.
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (box.left + box.width / 2);
    const y = event.clientY - (box.top + box.height / 2);
    setZoom({ scale: 2, x: -x, y: -y });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(opened) => {
        if (!opened) onClose(index);
      }}
    >
      <DialogContent
        layout="full-screen"
        data-slot="full-screen-gallery"
        aria-label={t("product.fullScreenLabel", { name })}
        finalFocus={finalFocus}
        onKeyDown={(event) => {
          if (count < 2) return;
          if (event.key === "ArrowRight") go(1);
          else if (event.key === "ArrowLeft") go(-1);
          else return;
          event.preventDefault();
        }}
      >
        <div className="flex items-center gap-3 border-b px-4 py-2.5">
          <span className="figure text-sm">
            {t("product.fullScreenCount", { index: index + 1, count })}
          </span>
          <span className="min-w-0 flex-1 text-[13px] leading-[18px] text-muted-foreground wrap-label">
            {image.label}
          </span>
          <DialogClose
            aria-label={t("product.closeFullScreen")}
            className={buttonVariants({ variant: "ghost", size: "icon" })}
          >
            <XIcon aria-hidden="true" className="size-4" />
          </DialogClose>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
          <div
            data-slot="full-screen-stage"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={(event) => pointers.current.delete(event.pointerId)}
            onDoubleClick={onDoubleClick}
            className="relative size-full touch-none bg-muted select-none"
          >
            <div
              className="absolute inset-0 transition-transform duration-(--duration-fast) ease-standard"
              style={{
                transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`,
              }}
            >
              <Image
                key={image.url}
                src={image.url}
                alt={image.label}
                fill
                sizes={IMAGE_SIZES.fullScreen}
                loading="eager"
                draggable={false}
                className="object-contain"
              />
            </div>
            {next && next.url !== image.url && (
              // The next image only, so moving on shows it at once.
              <Image
                key={`next-${next.url}`}
                src={next.url}
                alt=""
                fill
                sizes={IMAGE_SIZES.fullScreen}
                loading="eager"
                aria-hidden="true"
                className="pointer-events-none invisible object-contain"
              />
            )}
          </div>
          {count > 1 && (
            <>
              <span className="absolute top-1/2 left-6 hidden -translate-y-1/2 md:block">
                <button
                  type="button"
                  aria-label={t("product.previousImage")}
                  onClick={() => go(-1)}
                  className={buttonVariants({ variant: "outline", size: "icon" })}
                >
                  <ChevronLeftIcon aria-hidden="true" className="size-4" />
                </button>
              </span>
              <span className="absolute top-1/2 right-6 hidden -translate-y-1/2 md:block">
                <button
                  type="button"
                  aria-label={t("product.nextImage")}
                  onClick={() => go(1)}
                  className={buttonVariants({ variant: "outline", size: "icon" })}
                >
                  <ChevronRightIcon aria-hidden="true" className="size-4" />
                </button>
              </span>
            </>
          )}
        </div>
        {count > 1 && (
          <ul className="flex justify-center-safe gap-2 overflow-x-auto border-t px-4 py-2.5">
            {images.map((thumb, position) => (
              <li key={thumb.url} className="flex-[0_0_48px]">
                <button
                  // primitive-exception: a thumbnail image with the current one's 2 px edge, not a button's look
                  type="button"
                  aria-label={t("product.imageOf", { index: position + 1, count })}
                  aria-current={position === index ? "true" : undefined}
                  onClick={() => {
                    setZoom(FITTED);
                    setIndex(position);
                  }}
                  className={
                    position === index
                      ? "block w-full border-2 border-foreground outline-none focus-visible:focus-ring"
                      : "block w-full border border-border outline-none focus-visible:focus-ring"
                  }
                >
                  <span className="relative block aspect-[4/5] bg-muted">
                    <Image src={thumb.url} alt="" fill sizes="48px" className="object-cover" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
