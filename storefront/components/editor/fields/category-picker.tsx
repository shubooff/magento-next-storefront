"use client";

import { FieldLabel } from "@puckeditor/core";
import { useMemo, useState } from "react";

import { categoryRefSchema } from "@/blocks/fields/schema";
import type { CategoryRef } from "@/blocks/fields/schema";
import { Button } from "@/components/ui/button";
import type { PickerCategory } from "@/lib/cms/types";
import { createTranslator } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

import { searchCategories } from "./editor-api";
import { ReferenceList } from "./reference-list";
import { SearchDialog } from "./search-dialog";

// The category picker (spec 04, section 4.5): the product picker's pattern, storing
// `{ uid, id, name, url_path }[]`.

const t = createTranslator(en);

export function categoryRefsOf(value: unknown): CategoryRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const parsed = categoryRefSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.uid)) return [];
    seen.add(parsed.data.uid);
    return [parsed.data];
  });
}

export function toCategoryRef({ uid, id, name, urlPath }: PickerCategory): CategoryRef {
  return { uid, id, name, url_path: urlPath };
}

/** A category's parents and its URL path, to tell categories of the same name apart. */
export function categoryDetail(category: PickerCategory): string {
  return [...category.path, `/${category.urlPath}`].join(" › ");
}

export function CategoryPicker({
  label,
  max,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  max: number;
  value: unknown;
  onChange: (value: CategoryRef[]) => void;
  readOnly?: boolean | undefined;
}) {
  const categories = useMemo(() => categoryRefsOf(value), [value]);
  const [open, setOpen] = useState(false);
  return (
    <FieldLabel label={label} el="div" readOnly={readOnly}>
      <div data-field="category-picker" className="flex flex-col gap-2">
        <ReferenceList
          items={categories}
          rows={categories.map((c) => ({ key: c.uid, title: c.name, detail: `/${c.url_path}` }))}
          readOnly={readOnly}
          onChange={onChange}
        />
        <p className="text-xs text-muted-foreground">
          {t("editor.fields.count", { count: categories.length, max })}
        </p>
        {readOnly ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={categories.length >= max}
            onClick={() => setOpen(true)}
          >
            {en.editor.fields.addCategories}
          </Button>
        )}
        <SearchDialog<PickerCategory>
          open={open}
          onOpenChange={setOpen}
          title={en.editor.fields.addCategories}
          placeholder={en.editor.fields.searchCategories}
          search={searchCategories}
          row={(c) => ({ key: c.uid, title: c.name, detail: categoryDetail(c) })}
          picked={new Set(categories.map((c) => c.uid))}
          multiple
          remaining={max - categories.length}
          onPick={(picked) => onChange([...categories, ...picked.map(toCategoryRef)].slice(0, max))}
        />
      </div>
    </FieldLabel>
  );
}
