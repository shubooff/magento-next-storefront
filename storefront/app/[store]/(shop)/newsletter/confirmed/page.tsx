import {
  NewsletterOutcomePage,
  newsletterOutcomeMetadata,
} from "@/components/account/newsletter-outcome";

// Where a newsletter e-mail's link lands (D-136): `lib/customer/newsletter-link.ts`.

export function generateMetadata() {
  return newsletterOutcomeMetadata("confirmed");
}

export default function NewsletterConfirmedPage() {
  return <NewsletterOutcomePage outcome="confirmed" />;
}
