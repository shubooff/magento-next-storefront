import {
  NewsletterOutcomePage,
  newsletterOutcomeMetadata,
} from "@/components/account/newsletter-outcome";

// Where a newsletter e-mail's link lands (D-136): `lib/customer/newsletter-link.ts`.

export function generateMetadata() {
  return newsletterOutcomeMetadata("invalid");
}

export default function NewsletterLinkInvalidPage() {
  return <NewsletterOutcomePage outcome="invalid" />;
}
