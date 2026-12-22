import { routes } from "@vercel/config/v1";

// Forwards /courier/webhook/ and an undeclared /stale/, but not /psp/callback/. The other routes take
// more than one exact path, go elsewhere, or answer every method, and a rewrite is never taken.
export const config = {
  routes: [
    {
      src: "^/courier/webhook/?$",
      methods: ["POST"],
      dest: "https://magento.example/courier/webhook/",
    },
    {
      src: "^/courier/webhook/(.*)$",
      methods: ["POST"],
      dest: "https://magento.example/courier/webhook/$1",
    },
    { src: "^/courier/webhook/?$", methods: ["POST"], dest: "https://magento.example/graphql" },
    { src: "^/courier/webhook/?$", dest: "https://magento.example/courier/webhook/" },
    { src: "^/stale/?$", methods: ["POST"], dest: "https://magento.example/stale/" },
  ],
  rewrites: [routes.rewrite("/courier/webhook/:path*", "https://magento.example/$1")],
};
