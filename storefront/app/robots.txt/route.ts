import { env } from "@/lib/config/env";
import { crawlersWelcome, robotsTxt } from "@/lib/sitemap/robots";

// robots.txt (spec 02, section 9): open only on production at the canonical host; disallow-all with
// `X-Robots-Tag: noindex` everywhere else (spec 09, section 5).
export function GET(request: Request): Response {
  const welcome = crawlersWelcome(
    env.deployment,
    env.storefrontOrigin,
    request.headers.get("host"),
  );
  return new Response(robotsTxt(welcome, env.storefrontOrigin), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      ...(welcome ? {} : { "X-Robots-Tag": "noindex" }),
    },
  });
}
