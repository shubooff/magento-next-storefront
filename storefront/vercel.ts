// Vercel project configuration (spec 09, sections 5 and 6). The CLI compiles this file on the machine
// that runs `vercel deploy`, where Vercel's system variables are unset, so it must not read them.
import type { Route, VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  // Hobby allows one function region (D-042): Frankfurt, next to staging Magento.
  regions: ["fra1"],
  // Which pushes deploy on their own (D-179). Hobby allows 100 deployments a day, and a build skipped
  // by `ignoreCommand` still counts as one, so: `staging` deploys on every push (the staging
  // storefront); `main` and the sessions' task branches (`claude/**`, minimatch: `**` also matches
  // a name with more slashes) do not. A preview of any branch is made on request (spec 09, section
  // 7). Branches not named here deploy, as Vercel's default. P7-1 turns `main` on again.
  git: {
    deploymentEnabled: {
      main: false,
      staging: true,
      "claude/**": false,
    },
  },
  // The payment provider's callbacks go to Magento untouched, without the proxy or a function (spec
  // 09, section 4; spec 06, section 6). Each is one exact path sent to one fixed address: the route
  // adds the origin secret, so a captured rest (`/%2e%2e/graphql`) could reach any of Magento with it.
  // Exactly the paths the adapters' manifests declare (`check:rules` rule 28). Vercel fills in both
  // variables, which `env` names, from the deployment's environment; `set` replaces an
  // X-Origin-Secret a caller sent. Plain strings only: with `deploymentEnv()` here Vercel refused a
  // deployment from Git before its build, as if `args` were missing.
  routes: [
    {
      src: "^/stripe/webhooks/?$",
      methods: ["POST"],
      dest: "$MAGENTO_ORIGIN/stripe/webhooks/",
      env: ["MAGENTO_ORIGIN"],
      transforms: [
        {
          type: "request.headers",
          op: "set",
          target: { key: "x-origin-secret" },
          args: "$ORIGIN_SECRET",
          env: ["ORIGIN_SECRET"],
        },
        // The shop's cookies are not Magento's business, nor Magento's the shop's domain's.
        { type: "request.headers", op: "delete", target: { key: "cookie" } },
        { type: "response.headers", op: "delete", target: { key: "set-cookie" } },
        {
          type: "response.headers",
          op: "set",
          target: { key: "x-vercel-enable-rewrite-caching" },
          args: "0",
        },
      ],
    } satisfies Route,
  ],
  // Production builds are skipped until production Magento exists (P7-1): exit 0 skips a build, so
  // only production is skipped. With `main` off this guards a production deployment made by hand
  // (D-060). P7-1 removes this line.
  ignoreCommand: '[ "$VERCEL_ENV" = production ]',
};
