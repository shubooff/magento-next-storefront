# Shubo_Content — block trees for CMS pages and blocks

Magento keeps what a CMS page or block *is* (title, URL key, store views, active flag); this module keeps its
*content*, a tree of typed blocks that the storefront's visual editor builds, with a draft, a published copy and
revisions. Design: `docs/specs/04-cms.md`, sections 3.1, 3.3 and 3.4, and D-081. The published tree reaches
GraphQL through `Shubo_ContentGraphQl` (task P3-2), which reads it with `Model/PublishedTrees.php` (published columns only). The admin hand-off
(task P3-3, D-085) and the media upload (task P3-7, D-089) are below.

## Storage

| Table | Holds |
|---|---|
| `shubo_content_document` | One row per page or block that uses blocks ("uses blocks" = a row exists): the draft (`draft_json`, NULL when it equals the published tree), the published tree, `lock_version`, who and when. Unique on `(entity_type, entity_id)`. |
| `shubo_content_revision` | One row per publish, numbered from 1 per document. A daily cron keeps the newest 50 (`shubo_content/revisions/keep`) and always the published one. |
| `shubo_content_editor_session` | One-time entry codes (60 seconds, for an admin, an entity and a store view) and editor sessions (8 hours, for an admin and a store view), stored as SHA-256 hashes, removed with their admin. A daily cron removes expired rows. |

No column is added to `cms_page` or `cms_block`: their admin forms write NULL into columns they do not know.
Deleting a page or block deletes its document and revisions (`Observer/DeleteDocument.php`, inside the delete's
transaction).

## The document service

`Model/DocumentService.php`, for an acting admin (`Magento\User\Model\User`):

| Method | Needs | Does |
|---|---|---|
| `get` | `…_edit` | The draft, else the published tree, else an empty tree; the lock version and publish state |
| `saveDraft` | `…_edit` | Validates the tree (`Model/TreeValidator.php`: Puck's shape, unique `props.id`, at most 2 MiB) and writes it; lock version 0 creates the document |
| `publish` | `…_publish` | In one transaction: a new revision, the draft becomes the published tree. After the commit it cleans the page's or block's cache like a CMS save (`cms_p_<id>`, or `cms_b_<id>` and `cms_b_<identifier>`), which reaches Varnish and, through `Shubo_NextCache`, the storefront. The lock version stays |
| `discardDraft` | `…_edit` | Drops the unpublished changes |
| `listRevisions`, `getRevision` | `…_edit` | Newest first, 20 a page |
| `restore` | `…_restore` | Copies a revision into the draft; publishing it is a separate step |

Every draft write (save, discard, restore) and publish sends the `lock_version` it loaded; a stale one throws
`StaleLockException` carrying the current one. A draft save emits no cache tag.

## Permissions

`Shubo_Content::page_edit` (with `page_publish` and `page_restore` under it) sits under core's "Save Page";
`block_edit`, `block_publish` and `block_restore` under "Blocks". `Model/Permissions.php` asks Magento's ACL on
every call, so a role change counts from the next call. Two Magento 2.4.9 behaviours matter:

- The in-memory ACL is built with the first role asked about only (`CurrentRoleContext`). `Permissions` resets it
  before each question, so two admins in one process (a test, a long-running worker) each get their own answer.
- A role has none of these resources until it is saved with them ticked: 2.4.9 denies resources a role has no rule
  for. The Administrators role (`Magento_Backend::all`) has them all.

## Admin hand-off

- **"Edit visually"** (`Block/Adminhtml/EditVisually*Button.php`, added to core's `cms_page_form` and
  `cms_block_form`): on a saved page or block, for an admin with `…_edit`. It opens the launch controller in a new
  tab; for content in several active store views ("All Store Views" counts as each) it is a dropdown of them,
  which the button itself opens (Magento's split button binds no click handler to its main button).
- **Launch** (`Controller/Adminhtml/Editor/Launch.php`, `shubo_content/editor/launch/type/<type>/id/<id>/store/<id>`):
  the admin session, `…_edit` and the admin URL's secret key; `Model/Admin/EntryLink.php` makes a one-time entry
  code and the controller redirects to the store view's `web/secure/base_link_url` + `editor/enter?code=…`. A
  missing entity, a store view that does not show it, or a storefront URL that is not an origin with a trailing
  slash goes back to the form with an error.
- **Content field** (`Plugin/Adminhtml/VisualContentField.php`): on every page and block form the WYSIWYG field is
  hidden (still submitted, so saving the form keeps `content`) and a note says why: the content is edited visually,
  it is HTML the shop does not show (convert it to visual), it has no content yet, or (a new one) it is made with
  blocks.
- **Exchange** (`POST /editor-session/exchange`, below): the code is used up by the first signed call that names it,
  whatever the outcome; a bad signature leaves it unused.

## Visual-first admin (P3-12)

Spec 04 section 3.6, D-114. Everything in Content is made in the visual editor; the admin is laid out for that.

- **Content status** (`Model/ContentStatus.php`): *Published*, *Unpublished changes*, *Never published* (a document
  never published, or no document and an empty `content`) and *HTML* (no document, `content` with a character other
  than white space). The lists read it with their page of rows: `Plugin/Adminhtml/ListingStatusColumns.php` joins the
  document, its published revision (the author's name is the revision's snapshot) and the draft's admin to core's grid
  collection and maps the columns for filtering and sorting.
- **Menu** (`etc/adminhtml/menu.xml`): Content › Storefront content › Pages, Blocks (core's items moved, core's ACL)
  and Shop areas (P3-13, below; on `Magento_Cms::block`).
- **Where a block is shown** (`Model/BlockPlaces.php`, #354): the document's `used_on`, the current store's pages that show it.
- **Lists** (`view/adminhtml/ui_component/cms_*_listing.xml`): Content status (filter), Last published and Last edited
  (`Ui/Component/Listing/Column/LastChange.php`), a block's Used on (`Model/BlockUsage.php`: categories by
  `landing_page`, products by `content_block`, counted once across store views, the first ten names, one query for the
  page); the layout, custom design and meta keywords columns removed. Row actions (`…/PageActions.php`,
  `…/BlockActions.php`): Edit visually (one per active store view), Settings, View on shop (pages, and a slot block that serves the store view), Convert to visual
  (only *HTML*), Delete. The mass action Convert to visual: `Controller/Adminhtml/Convert/MassPage.php`, `MassBlock.php`.
- **Settings form** (`Plugin/Adminhtml/VisualContentField.php`): the page's Design and Custom Design Update sections
  and meta keywords hidden; the content field hidden on every form, with the
  note above (P3-13 hid it for *HTML* too). A new page or block gets **Save and edit visually** (`Block/Adminhtml/SaveAndEditVisually*`):
  `Plugin/Adminhtml/SaveAndEditVisually.php` follows core's save to the launch controller when the entity is in one
  active store view, else back to the form with its store view list opened (`view/adminhtml/web/js/open-on-load.js`);
  `Observer/RecordSavedEntity.php` tells it the new ID.
- **Convert to visual** (`Model/ConvertToVisual.php`, `Model/Convert/`; `shubo_content/convert/index` for a row): needs
  `…_edit`, and `Magento_Cms::media_gallery` when an image is to be copied; refused for an entity with a document or
  without HTML. `HtmlConverter` resolves the directives (`Directives`), parses with PHP's HTML5 parser, unwraps layout
  (Page Builder's rows and columns, and inline elements around blocks), and makes RichText (written by
  `RichTextWriter` exactly as Puck's rich-text field writes it), Image (copied only from `wysiwyg/` and `catalog/`,
  through `MediaUpload`) and SpecTable blocks within their schemas' limits; the rest is listed (`Report`). The draft is
  saved as a first draft (lock version 0), and only then are the planned image copies (`MediaUpload::plan`) written;
  `content` is untouched, nothing is published.
- **Tests:** `Test/Unit/Model/Convert/HtmlConverterTest.php`; `Test/Integration/ConvertToVisualTest.php`,
  `AdminListsTest.php`, `AdminConvertControllerTest.php`, `AdminHandOffTest.php`. `ConvertToVisualTest` writes the
  trees of `_files/wysiwyg-page.html` and `_files/pagebuilder-page.html` to `_files/converted-trees.json`, which the
  storefront's `tests/unit/cms-converted-tree.test.ts` reads; after a deliberate change to the converter, write it
  again with `docker compose exec -T -e SHUBO_UPDATE_CONVERTED_TREES=1 php sh -c 'cd dev/tests/integration && php
  ../../../vendor/bin/phpunit -c phpunit.shubo.xml.dist --filter ConvertToVisualTest'` (from `magento/`).

## Shop areas (P3-13)

Spec 04 sections 3.6 and 4.6, D-114, D-119. The shop's five global slots are CMS blocks found by identifier
(`Model/ShopAreas.php`): `storefront-announcement`, `storefront-footer`, `storefront-nav-extra`,
`storefront-delivery-note` and `storefront-contact` (the contact page's details, P5-9, D-139).

- **The page** (Content › Storefront content › Shop areas; `Controller/Adminhtml/ShopAreas/Index.php`, `Create.php`,
  `Enable.php`, all on `Magento_Cms::block`): per active store view, every block of each slot's identifier assigned
  to it or to All Store Views, and the one the shop serves (`Model/ServedBlock.php`: the store view's own active
  block, else the All Store Views one; `Model/ShopAreaPreview.php` finds where an area shows); it creates or enables a
  missing one.
- **Protection** (`Observer/ProtectSlotBlock.php` on `cms_block_save_before` and `cms_block_delete_before`, admin only,
  `etc/adminhtml/events.xml`; `Plugin/Adminhtml/ProtectSlotBlocksOnMassDelete.php` for the mass delete): in the admin a
  slot block keeps its identifier, and the last block of an identifier serving an active store view cannot be deleted
  or saved for other store views. Installers and tests, outside the admin area, are not stopped.

## REST routes for the editor

Under `/rest/V1/shubo-content/`, anonymous to Magento's ACL and authenticated by the module
(`Model/Auth/Authenticator.php`): the storefront's HMAC signature (`X-Shubo-Timestamp`, `X-Shubo-Signature`; spec
04 section 5, "Wire contract"), then a live session of an active admin (`X-Shubo-Editor-Session`).

| Route | Body | Answer |
|---|---|---|
| `GET /document/:type/:id` | | the document |
| `PUT /document/:type/:id/draft` | `{ json, lock_version, schema_version? }` (`json` is the tree as a string) | `{ lock_version, saved_at }` |
| `POST /document/:type/:id/publish` | `{ lock_version, note? }` | `{ revision, published_at, lock_version }` |
| `POST /document/:type/:id/discard-draft` | `{ lock_version }` | the document |
| `GET /document/:type/:id/revisions?page=` | | `{ items, total, page, page_size }` |
| `GET /document/:type/:id/revisions/:revision` | | the revision with its `json` |
| `POST /document/:type/:id/revisions/:revision/restore` | `{ lock_version }` | the document |
| `POST /editor-session/exchange` | `{ code }` | `{ token, expires_at, store_code, entity_type, entity_id, permissions }`; `permissions` as `<type>:<action>` for pages and blocks. Called as `/rest/<store code>/V1/…` (needs the signature only; 401 unknown, used or expired code or an admin no longer active, 403 no `…_edit`, 404 entity gone or no longer in the code's store view, 409 code for another store view) |
| `DELETE /editor-session` | | `true` (needs the signature only) |
| `POST /media` | `{ file_name, content }` (`content` is the file as base64) | `{ path, width, height, mime, size }`; needs `Magento_Cms::media_gallery` (below) |

`:type` is `cms-page` or `cms-block`. Errors: 400 rejected signature or timestamp, invalid tree, nothing to
publish; 401 no live session or inactive admin; 403 missing permission; 404 unknown type, page, block or
revision; 409 stale lock version, with the current one in the error body's `parameters.lock_version`.

## Media upload

`POST /media` (`Model/Rest/EditorMedia.php`, `Model/MediaUpload.php`): the signature and a live session as above,
then `Magento_Cms::media_gallery` (403 without it). The file must be at most 4 MB, a JPEG, PNG, GIF or WebP by its
content (never its name), at most 8000 pixels a side and 40 megapixels, and decodable by GD; or the Hero's background
video (#227, D-106), an MP4 (an `ftyp` box with an MP4 brand; QuickTime and HEIF brands are refused) or a WebM (an
EBML header whose DocType is `webm`), whose frames are not read and whose width and height are answered as 0;
otherwise 400 with the reason as the message and `parameters.reason` `"image"`. It is stored unchanged under `pub/media/` as
`wysiwyg/storefront/<2 hex>/<name>-<16 hex>.<ext>`: the name is the upload's, lower-cased to `a-z0-9-` (at most 40
characters, `image` when nothing is left), the hex digits are its SHA-256, and the extension follows the detected
type. The same file uploaded again answers the same path and writes nothing. Nothing removes uploads: an image no
tree uses any more stays in the folder. The `web` container accepts request bodies of up to 8 MB on the API listener
(`docker/web/default.conf.template`), since base64 makes a 4 MB file about 5.4 MB.

## Configuration

Stores → Configuration → Advanced → Visual Content Editor, or per environment with
`bin/magento config:set --lock-env`:

| Path | Meaning |
|---|---|
| `shubo_content/editor/hmac_secret` | The storefront's `EDITOR_HMAC_SECRET`, at least 32 characters, stored encrypted. Empty: every editor call answers 400. `cli/setup` sets it from `EDITOR_HMAC_SECRET` in `magento/.env`. |
| `shubo_content/revisions/keep` | Revisions kept per document (50) |

## Tests

`cli/test unit` (the tree validator, the signature, the type names, the upload's stored name) and `cli/test integration` (the service with
admin users whose roles allow exactly the resources named: draft, publish, discard, restore, the lock, each
permission, pruning, deletion, the authenticator and the REST classes; the entry code and its exchange, the button,
the entry link, the content field and the launch controller through the admin router; the media upload: each type,
each refusal, the permission and the REST answers).

## Installers' trees

`Model/TreeInstaller.php` publishes a tree for an installer, by no admin (`Shubo_E2eFixtures`' fixtures, `Shubo_DemoContent`'s demo content): a revision under the installer's name, the published copy, no draft, a raised lock version, the entity's cache cleaned, as `DocumentService::publish` writes a publish. It writes nothing when the published tree is already the one given and there is no draft; an installer's `$mayReplace` callback, given the locked document row and its published revision's author, can keep an editor's document ("kept").

