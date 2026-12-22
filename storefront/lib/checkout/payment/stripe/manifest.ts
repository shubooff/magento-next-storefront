// Stripe's Magento module (spec 06, sections 5.4 and 6; D-221, D-222): order first. Its webhook is
// the one path it needs from outside; `/stripe/` would open every controller of the module. The
// hosts of Stripe.js come with the form (#69): the first host makes every way into `/checkout` a
// full page load (spec 06, section 5.3).
export const manifest = {
  id: "stripe",
  methodCodes: ["stripe_payments"],
  kind: "order-first",
  cspHosts: {},
  callbackPrefixes: ["/stripe/webhooks/"],
} as const;
