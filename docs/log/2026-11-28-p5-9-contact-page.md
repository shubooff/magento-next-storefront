### 2026-11-28 — P5-9 Contact page (#224)

**Checked first, against local Magento 2.4.9** (read-only GraphQL through `api.shop.test:8180` with the origin secret, then one probe message): core's `contactUs` (`Magento_ContactGraphQl`) works headless and needs no session. `storeConfig.contact_enabled` is true by default. It answered `{ status: true }`, and Mailpit got Magento's "Contact Form" e-mail (`contact_email_email_template`) to the store's contact address `contact/email/recipient_email` (locally Magento's default, `hello@example.com`), from the "Custom 2" identity, with the visitor's address and name as Reply-To, and the name, address, phone and message HTML-escaped. Magento sends the visitor nothing, trims the fields, refuses an empty name or message, a bad address and a store with the form off (all `graphql-input`), and limits nothing.

**Built:**

- The route `/contact`: code-owned (a reserved first segment in `proxy.ts`, spec 02) and fully static. It has the breadcrumb, the form's column and "Other ways to reach us", as the Contact board draws them (D-138).
- The form (`components/contact/contact-form.tsx`): React Hook Form over shadcn's Field (D-121). Its fields are name, e-mail, an optional phone and the message, in a new `Textarea` primitive (`components/ui/textarea.tsx`, `nl-input` on `cva`). The browser's rules come from `lib/contact/limits.ts`. Once sent, the form is emptied and a `role="status"` line says the message arrived.
- The Server Action `sendContactMessage` (`lib/contact/`): a strict schema, then the bot check, then `contactUs`. It reads no session. Magento's refusals are shown as Magento words them, in the store's language.
- The shop's details: a fifth global slot, `storefront-contact`, made of RichText blocks through the sanitiser (D-139). Shubo_Content's Shop areas list it as "Contact details", with `/contact` as its preview, and Shubo_DemoContent publishes the demo's block.
- Messages: `contactPage` (server) and `contact` (a client namespace).
- Spec 05 section 7 and check 11; the reserved segment in spec 02; the fifth slot in spec 04.
- The Contact board is active in the manifest (setup step `send-contact-message` in `tests/design/interactions/setup.ts`, the coordinator's OK). Its text waivers are the board's placeholders: the intro's response time and the details' lines.

**Verified:**

- Unit (`tests/unit/contact-action.test.ts`): the strict schema with the form's checks bypassed, the bot check refusing on Vercel without asking Magento, Magento's refusal and outage.
- Magento: `cli/test unit` (DemoContent's definition test now expects five slots) and `cli/test integration --filter ShopAreasTest` (10 tests: five areas, the contact page as the new area's preview).
- Against local Magento (`test:e2e`, project `magento`, 4/4). The two modules were copied into the main checkout, byte-identical to this head, and `shubo:demo-content:install` was run. `tests/e2e/magento/contact.spec.ts` sends a message through the form; it reaches Mailpit at `hello@example.com`, with Reply-To the visitor and the name, address, phone and message in its text. `tests/e2e/contact.spec.ts` checks the static shell (fully static, `postponed: false`), the route and the browser's checks.
- Against the fixture origin (6/6): the same page spec and `tests/e2e/fixture-origin/contact.spec.ts` (the sent state, an empty phone sent as none, Magento's refusal kept on the form). `check:shell-tags`: `/default/contact` is prerendered, 22 tags.
- The Contact board (`test:design --board Contact.dc.html`): 57/57 in light and dark.
  - Its references were exported again only to add the regions the new manifest entry defines; `board.png` and the board's own layout are unchanged.
  - The demo's phone line was shortened to "Mon–Fri 9:00–17:00", so the details keep the board's three lines in the 320 px box.
- Bundle (`test:design --performance contact --bytes-only`): `/contact` loads 268.4 KB of JS against 280 KB, and 22.4 KB of CSS against 25 KB, with React Hook Form; no budget exception.
- Recordings: one new, `CmsBlock` for `storefront-contact`. The record run also refreshed 67 others, but only Magento's static-file version and `updated_at` stamps had changed, so those changes were dropped.
- `check:local --commit` green.
