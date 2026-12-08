"use client";

import { FieldLabel } from "@puckeditor/core";
import { useEffect, useMemo, useState } from "react";

import { productRefSchema } from "@/blocks/fields/schema";
import type { ProductRef } from "@/blocks/fields/schema";
import { Button } from "@/components/ui/button";
import type { PickerProduct } from "@/lib/cms/types";
import { createTranslator } from "@/lib/i18n/translate";
import { MIN_QUERY_LENGTH } from "@/lib/search/request";
import { en } from "@/messages/en";

import { productTilesBySku, searchProducts } from "./editor-api";
import { ReferenceList } from "./reference-list";
import { SearchDialog } from "./search-dialog";

// The product picker (spec 04, section 4.5): stores `{ sku, id, name }[]` only, never a price, stock
// or image. Picked products Magento no longer shows in this store are marked as missing.

const t = createTranslator(en);

/** The stored list as it is, keeping only well-formed references (a loaded tree may hold anything). */
export function productRefsOf(value: unknown): ProductRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const parsed = productRefSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.sku)) return [];
    seen.add(parsed.data.sku);
    return [parsed.data];
  });
}

/** A search result as it is stored: the reference, nothing else. */
export function toProductRef({ sku, id, name }: PickerProduct): ProductRef {
  return { sku, id, name };
}

export function ProductPicker({
  label,
  max,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  max: number;
  value: unknown;
  onChange: (value: ProductRef[]) => void;
  readOnly?: boolean | undefined;
}) {
  const products = useMemo(() => productRefsOf(value), [value]);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const skus = products.map((p) => p.sku).join("\n");

  useEffect(() => {
    if (!skus) return;
    const abort = new AbortController();
    productTilesBySku(skus.split("\n"), abort.signal)
      .then((result) => {
        if (result.ok) setMissing(new Set(result.missing));
      })
      .catch(() => {
        // Aborted by a newer check.
      });
    return () => abort.abort();
  }, [skus]);

  const missingCount = products.filter((p) => missing.has(p.sku)).length;
  return (
    <FieldLabel label={label} el="div" readOnly={readOnly}>
      <div data-field="product-picker" className="flex flex-col gap-2">
        <ReferenceList
          items={products}
          rows={products.map((p) => ({
            key: p.sku,
            title: p.name,
            detail: p.sku,
            missing: missing.has(p.sku),
          }))}
          readOnly={readOnly}
          onChange={onChange}
        />
        {missingCount > 0 ? (
          <p role="status" className="text-xs text-destructive">
            {t("editor.fields.missingCount", { count: missingCount })}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {t("editor.fields.count", { count: products.length, max })}
        </p>
        {readOnly ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={products.length >= max}
            onClick={() => setOpen(true)}
          >
            {en.editor.fields.addProducts}
          </Button>
        )}
        <SearchDialog<PickerProduct>
          open={open}
          onOpenChange={setOpen}
          title={en.editor.fields.addProducts}
          placeholder={en.editor.fields.searchProducts}
          minLength={MIN_QUERY_LENGTH}
          search={searchProducts}
          row={(p) => ({ key: p.sku, title: p.name, detail: p.sku, imageUrl: p.imageUrl })}
          picked={new Set(products.map((p) => p.sku))}
          multiple
          remaining={max - products.length}
          onPick={(picked) => onChange([...products, ...picked.map(toProductRef)].slice(0, max))}
        />
      </div>
    </FieldLabel>
  );
}
