import { newsletterLinkRoute } from "@/lib/customer/newsletter-link";

// The unsubscribe link of Magento's newsletters (spec 05 section 3, D-136):
// `/newsletter/subscriber/unsubscribe/id/<id>/code/<code>/`, then a static page that says how it went.

export const { GET, HEAD } = newsletterLinkRoute("unsubscribe");
