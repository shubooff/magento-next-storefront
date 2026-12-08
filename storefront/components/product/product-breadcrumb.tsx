import { BreadcrumbTrail } from "@/components/ui/breadcrumb";
import type { Product } from "@/lib/catalog/types";
import type { Translate } from "@/lib/i18n/messages";

/**
 * A product's breadcrumb trail: "Home", its deepest category's path, then the product (spec 03,
 * section 6; D-101). The structured data's `BreadcrumbList` describes this trail without Home
 * (D-074); nothing without a category.
 */
export function ProductBreadcrumb({ product, t }: { product: Product; t: Translate }) {
  if (product.breadcrumbs.length === 0) return null;
  return (
    <BreadcrumbTrail
      label={t("product.breadcrumb")}
      home={t("header.home")}
      crumbs={product.breadcrumbs.map((crumb) => ({
        key: crumb.uid,
        name: crumb.name,
        path: crumb.path,
      }))}
      current={product.name}
    />
  );
}
