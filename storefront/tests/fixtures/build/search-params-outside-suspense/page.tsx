// Awaits searchParams at the top of the page, outside Suspense: `next build` must fail (spec 02,
// section 2; spec 00 rule 8's build half).
export default async function SearchParamsOutsideSuspense({
  searchParams,
}: PageProps<"/[store]/search-params-outside-suspense">) {
  const { q } = await searchParams;
  return <main>{String(q)}</main>;
}
