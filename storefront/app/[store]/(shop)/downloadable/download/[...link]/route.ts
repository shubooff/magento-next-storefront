import { notFound } from "next/navigation";
import { connection } from "next/server";

import { sampleHeaders } from "@/lib/downloads/file";
import { fetchSampleFile } from "@/lib/downloads/operations";
import { parseSamplePath } from "@/lib/downloads/request";
import { storeCodes, storeFromCode } from "@/lib/store/request";

// A downloadable product's sample files (spec 03 section 4.1, spec 09 section 4; D-145), at the
// paths Magento builds on the storefront's host: `/downloadable/download/sample/sample_id/<id>/`
// and `/downloadable/download/linkSample/link_id/<id>/`. The proxy rewrites only those shapes here
// (rule 6); this handler asks Magento for the file with the origin secret and streams its answer,
// so the browser never calls Magento (rule 4). It reads no cookie and sends none: samples are
// public. A purchased link's path is not served here (#262).

type Context = { params: Promise<{ store: string; link: string[] }> };

export async function GET(_request: Request, context: Context): Promise<Response> {
  await connection();
  const { store, link } = await context.params;
  const sample = parseSamplePath(`/downloadable/download/${link.join("/")}/`);
  if (!sample || !storeCodes.includes(store)) notFound();
  const answer = await fetchSampleFile(storeFromCode(store), sample);
  if (answer.kind === "missing") notFound();
  if (answer.kind === "unavailable") {
    return new Response(null, {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "60" },
    });
  }
  return new Response(answer.body, { status: 200, headers: sampleHeaders(answer) });
}
