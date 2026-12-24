import { deploymentEnv, routes } from "@vercel/config/v1";

// Forwards /courier/webhook/ and an undeclared /stale/, but not /psp/callback/. The other routes take
// more than one exact path, go elsewhere, answer every method, or hold a call, and a rewrite is never taken.
export const config = {
  routes: [
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/courier/webhook/",
    },
    {
      src: "^/courier/webhook/(.*)$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/courier/webhook/$1",
    },
    { src: "^/courier/webhook/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/graphql" },
    { src: "^/courier/webhook/?$", dest: "$MAGENTO_ORIGIN/courier/webhook/" },
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "https://elsewhere.example/courier/webhook/",
    },
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/courier/webhook/",
      transforms: [{ type: "request.headers", op: "set", args: deploymentEnv("ORIGIN_SECRET") }],
    },
    { src: "^/stale/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/stale/" },
  ],
  rewrites: [routes.rewrite("/courier/webhook/:path*", "https://magento.example/$1")],
};
