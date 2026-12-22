// Stripe's Magento module (spec 06, sections 5.4 and 6; D-221, D-222): order first. Its webhook is
// the one path it needs from outside; `/stripe/` would open every controller of the module. The
// hosts are Stripe.js's, from Stripe's documentation (spec 06, section 5.3); it loads the rest inside
// its own frames.
export const manifest = {
  id: "stripe",
  methodCodes: ["stripe_payments"],
  kind: "order-first",
  cspHosts: {
    "script-src": ["https://js.stripe.com"],
    "frame-src": ["https://js.stripe.com", "https://hooks.stripe.com"],
    "connect-src": ["https://api.stripe.com"],
  },
  callbackPrefixes: ["/stripe/webhooks/"],
} as const;
