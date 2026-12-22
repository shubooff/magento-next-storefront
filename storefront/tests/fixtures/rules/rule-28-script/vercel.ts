import { deploymentEnv, routes } from "@vercel/config/v1";

// Forwards /courier/webhook/ and an undeclared /stale/, but not /psp/callback/. The other routes take
// more than one exact path, go elsewhere, answer every method, hold a call
// or carry more than a pass-through, and a rewrite is never taken.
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
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/courier/webhook/",
      env: ["MAGENTO_ORIGIN"],
      transforms: [
        { type: "request.headers", op: "set", target: { key: "x-origin-secret" }, args: "$ORIGIN_SECRET", env: ["ORIGIN_SECRET"] },
        { type: "request.headers", op: "delete", target: { key: "cookie" } },
        { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
        { type: "response.headers", op: "set", target: { key: "x-vercel-enable-rewrite-caching" }, args: "0" },
      ],
      status: 200,
      headers: { "x-shown": "$ORIGIN_SECRET" },
    },
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/courier/webhook/",
      env: ["MAGENTO_ORIGIN"],
      transforms: [
        { type: "request.headers", op: "set", target: { key: "x-origin-secret" }, args: "$ORIGIN_SECRET", env: ["ORIGIN_SECRET"] },
        { type: "request.headers", op: "delete", target: { key: "cookie" } },
        { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
        { type: "response.headers", op: "set", target: { key: "x-vercel-enable-rewrite-caching" }, args: "0" },
        { type: "request.path", op: "set", args: "/graphql" },
      ],
    },
    { src: "^/stale/?$", methods: ["POST"], dest: "$MAGENTO_ORIGIN/stale/" },
  ],
  rewrites: [routes.rewrite("/courier/webhook/:path*", "https://magento.example/$1")],
};
