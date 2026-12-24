### 2026-12-23 — #74 A guest whose e-mail address has an account: the thank-you page says where the details are

**Done** (spec 06 section 7). The confirmation that can show only the order's number says "The details are in the email we send you." (the coordinator, D-217; canvas `1798047735-7531`, a note alone, in no compared picture). Found by the test of case 9: Magento gives such a guest's order to the account and then refuses it to this browser.

**Verified** in a browser on the recordings, with Magento's refusal of the order's token standing in: a bank check that passes ends on the number with the payment said to be received; while the order is unpaid the page offers to finish the payment and thanks nobody; another card then finishes the same order, one order and one payment. No fix was needed for these.

**Later.** Showing the whole order to the browser that placed it would need a read of our own in Magento, around core's refusal: the owner's approval first. For the same shopper, "Find a guest order" and the link in Magento's e-mail end at "This order belongs to an account. Sign in to see it." (true, and enough for v1; the coordinator).
