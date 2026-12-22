// Right paths, methods and destinations; the first route shows the secret, the second leads elsewhere.
export const config = {
  routes: [
    {
      src: "^/psp/notify/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/psp/notify/",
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
      src: "^/psp-return/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/psp-return/",
      env: ["MAGENTO_ORIGIN"],
      transforms: [
        { type: "request.headers", op: "set", target: { key: "x-origin-secret" }, args: "$ORIGIN_SECRET", env: ["ORIGIN_SECRET"] },
        { type: "request.headers", op: "delete", target: { key: "cookie" } },
        { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
        { type: "response.headers", op: "set", target: { key: "x-vercel-enable-rewrite-caching" }, args: "0" },
        { type: "request.path", op: "set", args: "/graphql" },
      ],
    },
    {
      src: "^/carrier/hook/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/carrier/hook/",
      env: ["MAGENTO_ORIGIN"],
      transforms: [
        { type: "request.headers", op: "set", target: { key: "x-origin-secret" }, args: "$ORIGIN_SECRET", env: ["ORIGIN_SECRET"] },
        { type: "request.headers", op: "delete", target: { key: "cookie" } },
        { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
        { type: "response.headers", op: "set", target: { key: "x-vercel-enable-rewrite-caching" }, args: "0" },
      ],
    },
  ],
};
