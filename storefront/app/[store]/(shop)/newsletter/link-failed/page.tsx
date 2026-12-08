import {
  NewsletterOutcomePage,
  newsletterOutcomeMetadata,
} from "@/components/account/newsletter-outcome";

// Where a newsletter e-mail's link lands (D-136): `lib/customer/newsletter-link.ts`.

export function generateMetadata() {
  return newsletterOutcomeMetadata("failed");
}

export default function NewsletterLinkFailedPage() {
  return <NewsletterOutcomePage outcome="failed" />;
}
