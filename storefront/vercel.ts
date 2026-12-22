// Vercel project configuration (spec 09, sections 5 and 6). The CLI compiles this file on the machine
// that runs `vercel deploy`, where Vercel's system variables are unset, so it must not read them.
import { deploymentEnv, routes } from "@vercel/config/v1";
import type { Rewrite, VercelConfig } from "@vercel/config/v1";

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
  // 09, section 4; spec 06, section 6). Exactly the prefixes the adapters' manifests declare
  // (`check:rules` rule 28). Vercel fills in both variables from the deployment's environment; `set`
  // replaces an X-Origin-Secret a caller sent. The options make the entry a route, which Vercel takes
  // among the rewrites (P0-5), hence the cast.
  rewrites: [
    routes.rewrite(
      "/stripe/webhooks/(.*)",
      `${deploymentEnv("MAGENTO_ORIGIN")}/stripe/webhooks/$1`,
      {
        requestHeaders: { "x-origin-secret": deploymentEnv("ORIGIN_SECRET") },
        responseHeaders: { "x-vercel-enable-rewrite-caching": "0" },
      },
    ) as Rewrite,
  ],
  // Production builds are skipped until production Magento exists (P7-1): exit 0 skips a build, so
  // only production is skipped. With `main` off this guards a production deployment made by hand
  // (D-060). P7-1 removes this line.
  ignoreCommand: '[ "$VERCEL_ENV" = production ]',
};
