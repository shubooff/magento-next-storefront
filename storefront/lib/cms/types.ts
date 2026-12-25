// CMS domain types. Pages and components use these, never GraphQL result types.

import type { ResolvedAction } from "@/blocks/shared/action-link";
import type { ResolvedPromo } from "@/blocks/Promo/view";

/** A published block tree as Magento stores it (spec 04, section 3.2): the JSON and its schema version. */
export type PublishedContent = {
  readonly json: string;
  readonly schemaVersion: number;
};

/**
 * A CMS page: its plain-text fields and its published tree (spec 04). The shop shows a page only from
 * its tree (D-114): a page without one answers 404, and Magento's HTML `content` is not read.
 */
export type CmsPage = {
  /** Magento's page ID, for the `cms_p_<id>` tag (Shubo_ContentGraphQl); null if Magento sent none. */
  readonly id: number | null;
  readonly identifier: string;
  readonly title: string;
  /** Magento's meta title; null when unset, and the title is the page's `<title>`. */
  readonly metaTitle: string | null;
  readonly heading: string | null;
  readonly description: string | null;
  /** The published block tree; null for a page never published, which the shop does not show. */
  readonly content: PublishedContent | null;
};

/** A CMS page the shop shows: one with a published tree. */
export type PublishedCmsPage = CmsPage & { readonly content: PublishedContent };

/**
 * A CMS block (spec 04, section 2) and its published tree; a block without one shows nothing (D-114).
 * Only an active block of the store is ever read.
 */
export type CmsBlock = {
  /** Magento's block ID, for the `cms_b_<id>` tag; null if Magento sent none. */
  readonly id: number | null;
  readonly identifier: string;
  readonly content: PublishedContent | null;
};

/** The two kinds of content the visual editor opens, spelled as in its URLs (spec 04, section 3.3). */
export type EditorEntityType = "cms-page" | "cms-block";

export type EditorEntity = { readonly type: EditorEntityType; readonly id: number };

/** The categories, or the products, that select a block (Magento's "CMS block", `content_block`). */
export type BlockUse = {
  readonly kind: "category" | "product";
  readonly count: number;
  /** The first of their names, sorted; Magento sends at most ten. */
  readonly names: readonly string[];
};

/** A page's or block's document as the editor loads it: the draft, else the published tree, else an empty one. */
export type EditorDocument = EditorEntity & {
  readonly title: string;
  readonly identifier: string;
  readonly isActive: boolean;
  /** A page's content heading, its visible `<h1>` on the shop; null without one, and for a block. */
  readonly heading: string | null;
  /** A page's meta description, the line under that heading on the shop; null as `heading` is. */
  readonly description: string | null;
  /** Where a block is used; empty for one no category or product selects, and for a page. */
  readonly usedOn: readonly BlockUse[];
  /** The tree as JSON text, as Magento stores it. */
  readonly json: string;
  readonly schemaVersion: number;
  readonly lockVersion: number;
  readonly hasUnpublishedChanges: boolean;
  /** ISO 8601 times; null when there is none. */
  readonly draftUpdatedAt: string | null;
  readonly publishedRevision: number | null;
  readonly publishedAt: string | null;
};

export type EditorRevision = {
  readonly revision: number;
  readonly schemaVersion: number;
  readonly createdAt: string;
  readonly authorName: string | null;
  readonly note: string | null;
  readonly isPublished: boolean;
};

/** A revision with its tree, for the editor's revision preview. */
export type EditorRevisionTree = EditorRevision & { readonly json: string };

export type EditorRevisionPage = {
  readonly items: readonly EditorRevision[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
};

/**
 * Why an editor call gave no result (spec 04, section 5, step 5): `expired` (no live session: the cookie
 * is cleared), `forbidden` (the admin lacks the permission), `notFound` (the page, block or revision is
 * gone), `conflict` (someone saved since: `lockVersion` is the current one), `rejected` (Magento refused
 * the input, or the storefront's signature: logged), `failed` (no answer, or an unexpected one; a write
 * may or may not have happened).
 */
export type EditorFailure =
  | {
      readonly ok: false;
      readonly reason: "expired" | "forbidden" | "notFound" | "rejected" | "failed";
    }
  | { readonly ok: false; readonly reason: "conflict"; readonly lockVersion: number };

export type EditorOutcome<T extends object> = ({ readonly ok: true } & T) | EditorFailure;

/**
 * What the check before a publish found (spec 04, section 6): `unreadable` (the draft is not a tree),
 * `unknown` (a block type the code does not know), `invalid` (a block's props fail its schema),
 * `anchorTaken` and `anchorInvalid` (a block's anchor another block or heading of the page has, or
 * one the rules refuse, D-242), which stop the publish; and `missingProduct`, `missingCategory` (Magento does not show the referenced
 * product or category in the store: it drops out on the shop) and `unchecked` (the references could
 * not be checked), which are warnings the editor may publish over. `block` is the block's ID.
 */
export type PublishProblem =
  | { readonly kind: "unreadable" }
  | { readonly kind: "unknown" | "invalid"; readonly block: string | null; readonly type: string }
  | {
      readonly kind: "missingProduct";
      readonly block: string;
      readonly type: string;
      readonly sku: string;
      readonly name: string;
    }
  | {
      readonly kind: "missingCategory";
      readonly block: string;
      readonly type: string;
      readonly uid: string;
      readonly name: string;
    }
  | {
      readonly kind: "anchorTaken" | "anchorInvalid";
      readonly block: string;
      readonly type: string;
      readonly anchor: string;
    }
  | { readonly kind: "unchecked" };

/**
 * A publish the check stopped: errors always, warnings until the editor publishes over them, and
 * `nothingToPublish` when Magento holds no draft (the tree equals the published one).
 */
export type PublishRefusal =
  | { readonly ok: false; readonly reason: "nothingToPublish" }
  | { readonly ok: false; readonly reason: "invalid"; readonly problems: readonly PublishProblem[] }
  | {
      readonly ok: false;
      readonly reason: "warnings";
      readonly warnings: readonly PublishProblem[];
    };

/** A product as the editor's picker lists it (spec 04, section 4.5); only `sku`, `id` and `name` are stored. */
export type PickerProduct = {
  readonly sku: string;
  /** Magento's entity ID, from its `uid`. */
  readonly id: number;
  readonly name: string;
  readonly imageUrl: string | null;
};

/** A category as the editor's picker lists it; `path` names its parents for telling equal names apart. */
export type PickerCategory = {
  readonly uid: string;
  readonly id: number;
  readonly name: string;
  readonly urlPath: string;
  readonly path: readonly string[];
};

/** One page of a picker search. */
export type PickerPage<T> = {
  readonly items: readonly T[];
  readonly page: number;
  readonly totalPages: number;
  readonly total: number;
};

/**
 * An image or video stored by Magento's upload route (spec 04, section 3.3): its path under the media
 * folder. A video's width and height are 0: Magento does not read its frames.
 */
export type UploadedMedia = {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly mime: string;
  readonly size: number;
};

/**
 * Extra links or a promotion of the menu (`storefront-nav-extra`, spec 04 section 2), for the top
 * category whose uid is `category`, or for every panel (null).
 */
export type MenuExtra =
  | {
      readonly kind: "links";
      readonly category: string | null;
      readonly links: readonly ResolvedAction[];
    }
  | { readonly kind: "promo"; readonly category: string | null; readonly promo: ResolvedPromo };

/** What one top category's panel shows besides its children: extra links and one promotion. */
export type PanelExtras = {
  readonly links: readonly ResolvedAction[];
  readonly promo: ResolvedPromo | null;
};
