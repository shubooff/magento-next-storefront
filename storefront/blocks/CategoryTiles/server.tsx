import type { CategoryTilesProps } from "@/blocks/CategoryTiles/schema";
import { CategoryTilesView } from "@/blocks/CategoryTiles/view";
import { storeOf } from "@/blocks/shared/server-props";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { getCategoriesByUid } from "@/lib/catalog/server";
import { backgroundOf, headingOptions } from "@/blocks/shared/options";

/** Category tiles on the live site: names, paths and images read from Magento by UID. */
export async function CategoryTilesServer({
  puck,
  placement,
  heading,
  categories,
  headingLevel,
  headingAlign,
  background,
}: ServerBlockProps<CategoryTilesProps>) {
  const tiles = await getCategoriesByUid(
    storeOf(puck),
    categories.map((category) => category.uid),
  );
  return (
    <CategoryTilesView
      placement={placement}
      heading={heading}
      categories={tiles}
      headingStyle={headingOptions({ headingLevel, headingAlign })}
      background={backgroundOf({ background })}
    />
  );
}
