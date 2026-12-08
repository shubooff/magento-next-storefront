// Vercel project configuration (spec 09, sections 5 and 6). The CLI compiles this file on the machine
// that runs `vercel deploy`, where Vercel's system variables are unset, so it must not read them.
import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  // Hobby allows one function region (D-042): Frankfurt, next to staging Magento.
  regions: ["fra1"],
  // Production builds are skipped until production Magento exists (P7-1): exit 0 skips a build, so
  // only production is skipped, and the staging branch and pull-request previews build against
  // staging Magento (D-060). P7-1 removes this line.
  ignoreCommand: '[ "$VERCEL_ENV" = production ]',
};
