import { newsletterLinkRoute } from "@/lib/customer/newsletter-link";

// The newsletter confirmation e-mail's link (spec 05 section 3, D-136):
// `/newsletter/subscriber/confirm/id/<id>/code/<code>/`, then a static page that says how it went.

export const { GET, HEAD } = newsletterLinkRoute("confirm");
