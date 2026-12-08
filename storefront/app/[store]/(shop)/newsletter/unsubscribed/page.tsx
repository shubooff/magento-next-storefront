import {
  NewsletterOutcomePage,
  newsletterOutcomeMetadata,
} from "@/components/account/newsletter-outcome";

// Where a newsletter e-mail's link lands (D-136): `lib/customer/newsletter-link.ts`.

export function generateMetadata() {
  return newsletterOutcomeMetadata("unsubscribed");
}

export default function NewsletterUnsubscribedPage() {
  return <NewsletterOutcomePage outcome="unsubscribed" />;
}
