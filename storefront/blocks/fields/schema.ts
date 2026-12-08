import { z } from "zod";

// The stored values of the editor's custom fields (spec 04, sections 4.3 and 4.5): references, never
// copies. A block's `schema.ts` builds its props from these; `blocks/fields/editor.tsx` holds the Puck
// fields that write them. No React and no Puck here, so the registry and `server.tsx` can use them.

/** The listing maximum (spec 04, section 4.4): a block holds at most this many product references. */
export const MAX_PRODUCT_REFS = 48;
export const MAX_CATEGORY_REFS = 48;

const entityId = z.number().int().positive().max(2_147_483_647);
const name = z.string().min(1).max(255);

/** A product: Magento's SKU, entity ID (for its cache tag) and its name when it was picked. */
export const productRefSchema = z.strictObject({
  sku: z.string().min(1).max(64),
  id: entityId,
  name,
});
export type ProductRef = z.infer<typeof productRefSchema>;

const unique =
  <T>(key: (item: T) => string) =>
  (items: readonly T[]) =>
    new Set(items.map(key)).size === items.length;

export const productRefsSchema = z
  .array(productRefSchema)
  .max(MAX_PRODUCT_REFS)
  .refine(unique((p: ProductRef) => p.sku));

/** A category: its `uid`, entity ID, name and URL path when it was picked. */
export const categoryRefSchema = z.strictObject({
  uid: z.string().min(1).max(64),
  id: entityId,
  name,
  url_path: z.string().max(255),
});
export type CategoryRef = z.infer<typeof categoryRefSchema>;

export const categoryRefsSchema = z
  .array(categoryRefSchema)
  .max(MAX_CATEGORY_REFS)
  .refine(unique((c: CategoryRef) => c.uid));

/**
 * A typed URL: a path on this site (one leading `/`, not `//` or `/\`, which browsers read as `//`),
 * an `http(s)`, `mailto` or `tel` URL (schemes in any case), or a heading on the same page
 * (`#delivery`, an anchor of `lib/html/anchor.ts`'s shape, lower case as every id is, D-108). No `javascript:`, `data:` or protocol-relative URLs; no
 * spaces or control characters.
 */
export const LINK_URL =
  /^(?:(?:\/(?![/\\])|[hH][tT][tT][pP][sS]?:\/\/[^\s/?#]+|[mM][aA][iI][lL][tT][oO]:|[tT][eE][lL]:)[^\s\p{Cc}]*|#[\p{Ll}\p{Lo}\p{Lm}\p{N}]+(?:-[\p{Ll}\p{Lo}\p{Lm}\p{N}]+)*)$/u;

/** A link, resolved at render (spec 04, section 4.3), so a changed URL key does not break it. */
export const linkSchema = z.discriminatedUnion("kind", [
  productRefSchema.extend({ kind: z.literal("product") }),
  categoryRefSchema.extend({ kind: z.literal("category") }),
  z.strictObject({
    kind: z.literal("cms"),
    id: entityId,
    identifier: z.string().min(1).max(100),
    title: name,
  }),
  z.strictObject({ kind: z.literal("url"), url: z.string().max(2048).regex(LINK_URL) }),
]);
export type CmsLink = z.infer<typeof linkSchema>;
export type CmsLinkKind = CmsLink["kind"];

/**
 * An uploaded image under Magento's media folder (Magento's upload route always writes there), with
 * the size it was uploaded at and its text alternative; an empty `alt` marks a decorative image.
 */
export const CMS_IMAGE_PATH =
  /^wysiwyg\/storefront\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:jpe?g|png|gif|webp)$/;
export const MAX_IMAGE_SIDE = 8000;

/**
 * The point of the image a crop keeps in view (#331, D-137): across and down, in whole per cent,
 * drawn as `object-position`. None stored is the centre, the look before it.
 */
export const imageFocusSchema = z.strictObject({
  x: z.number().int().min(0).max(100),
  y: z.number().int().min(0).max(100),
});
export type ImageFocus = z.infer<typeof imageFocusSchema>;

export const imageSchema = z.strictObject({
  path: z.string().max(255).regex(CMS_IMAGE_PATH),
  width: z.number().int().min(1).max(MAX_IMAGE_SIDE),
  height: z.number().int().min(1).max(MAX_IMAGE_SIDE),
  alt: z.string().max(300),
  focus: imageFocusSchema.optional(),
});
export type CmsImage = z.infer<typeof imageSchema> & { readonly aspect?: ImageAspect };

/**
 * The frames a block's image can be cropped to (#331, D-137), as width:height. Each block offers a
 * short list of them besides its own frame, the look before #331, which is stored as no `aspect`.
 */
export const IMAGE_ASPECTS = ["4:3", "3:2", "16:9", "21:9", "4:5", "1:1"] as const;
export type ImageAspect = (typeof IMAGE_ASPECTS)[number];

/**
 * An image of a block that offers other frames than its own (`aspects`, never its default): the
 * image reference with an optional `aspect`. A frame the block does not offer fails the schema, so
 * no stored aspect is drawn where the editor cannot show or change it.
 */
export function framedImageSchema<const A extends readonly [ImageAspect, ...ImageAspect[]]>(
  aspects: A,
) {
  return imageSchema.extend({ aspect: z.enum(aspects).optional() });
}

/**
 * An uploaded video under the same folder (#227, D-097): the Hero's muted background loop, MP4 or
 * WebM. Magento reads its type from the content; no size is stored, the poster image gives the frame.
 */
export const CMS_VIDEO_PATH =
  /^wysiwyg\/storefront\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:mp4|webm)$/;

export const videoSchema = z.strictObject({
  path: z.string().max(255).regex(CMS_VIDEO_PATH),
});
export type CmsVideo = z.infer<typeof videoSchema>;

/** The image's media URL, which `imageUrl()` in `lib/image/url.ts` turns into a resized one. */
export function cmsImageSrc(mediaOrigin: string, path: string): string {
  return `${mediaOrigin.replace(/\/+$/, "")}/media/${path}`;
}

/**
 * Uploads (spec 04, section 6): the editor refuses a file of 3.5 MB or more before sending it, because
 * a request through Vercel carries at most 4.5 MB; Magento's own limit is 4 MB.
 */
export const MAX_UPLOAD_BYTES = 3.5 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
export const VIDEO_UPLOAD_TYPES = ["video/mp4", "video/webm"] as const;
