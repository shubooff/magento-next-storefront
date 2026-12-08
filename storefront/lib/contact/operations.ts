import "server-only";

import { graphql } from "@/lib/graphql/gql";
import { magento } from "@/lib/magento/magento";
import type { BrowserContext } from "@/lib/magento/magento";
import type { StoreContext } from "@/lib/store/request";

// The contact form's Magento call (spec 05 section 7; D-138): core's `contactUs` (Magento_ContactGraphQl,
// 2.4.9), a POST outside any cache (spec 00 rule 1), with the visitor's browser context. Magento mails
// the message to the store's contact address (`contact/email/recipient_email`) with the visitor's
// address as Reply-To; it answers a store whose contact form is off, an address its validator does
// not take, and a mail it could not send with `graphql-input`. Checked against local Magento 2.4.9.

const CONTACT_US_DOCUMENT = graphql(`
  mutation ContactUs($input: ContactUsInput!) {
    contactUs(input: $input) {
      status
    }
  }
`);

export type ContactMessage = {
  readonly name: string;
  readonly email: string;
  readonly telephone: string | null;
  readonly message: string;
};

export async function fetchContactUs(
  access: { readonly store: StoreContext; readonly browser?: BrowserContext },
  contact: ContactMessage,
): Promise<void> {
  const { data } = await magento(
    CONTACT_US_DOCUMENT,
    {
      input: {
        name: contact.name,
        email: contact.email,
        telephone: contact.telephone,
        comment: contact.message,
      },
    },
    { store: access.store, method: "POST", browser: access.browser },
  );
  if (data.contactUs?.status !== true) throw new Error("contactUs did not answer true");
}
