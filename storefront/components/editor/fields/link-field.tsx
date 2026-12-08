"use client";

import { FieldLabel } from "@puckeditor/core";
import { useId, useMemo, useState, useTransition } from "react";

import { LINK_URL, linkSchema } from "@/blocks/fields/schema";
import type { CmsLink, CmsLinkKind } from "@/blocks/fields/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { PickerCategory, PickerProduct } from "@/lib/cms/types";
import { MIN_QUERY_LENGTH } from "@/lib/search/request";
import { en } from "@/messages/en";

import { categoryDetail, toCategoryRef } from "./category-picker";
import { findCmsPage, searchCategories, searchProducts } from "./editor-api";
import { toProductRef } from "./product-picker";
import { SearchDialog } from "./search-dialog";

// The link field (spec 04, sections 4.3 and 4.5): a product, a category or a CMS page by reference,
// resolved to its URL at render, or a typed URL.

export const LINK_KINDS: readonly CmsLinkKind[] = ["product", "category", "cms", "url"];

const KIND_LABELS: Record<CmsLinkKind, string> = {
  product: en.editor.fields.linkProduct,
  category: en.editor.fields.linkCategory,
  cms: en.editor.fields.linkCms,
  url: en.editor.fields.linkUrl,
};

/** What the kind's input shows for a link: a URL's address or a CMS page's URL key. */
function textOf(link: CmsLink | null): string {
  return link?.kind === "url" ? link.url : link?.kind === "cms" ? link.identifier : "";
}

export function linkOf(value: unknown): CmsLink | null {
  const parsed = linkSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function summary(link: CmsLink): { title: string; detail: string } {
  switch (link.kind) {
    case "product":
      return { title: link.name, detail: link.sku };
    case "category":
      return { title: link.name, detail: `/${link.url_path}` };
    case "cms":
      return { title: link.title, detail: `/${link.identifier}` };
    case "url":
      return { title: link.url, detail: KIND_LABELS.url };
  }
}

export function LinkField({
  label,
  kinds = LINK_KINDS,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  kinds?: readonly CmsLinkKind[] | undefined;
  value: unknown;
  onChange: (value: CmsLink | null) => void;
  readOnly?: boolean | undefined;
}) {
  const link = useMemo(() => linkOf(value), [value]);
  const id = useId();
  const [kind, setKind] = useState<CmsLinkKind | "">(link?.kind ?? "");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => textOf(link));
  const [problem, setProblem] = useState<string | null>(null);
  const [checking, startCheck] = useTransition();
  // The link as this field last wrote it, and as it last saw it. A value that changes to something
  // this field did not write (Puck's undo or redo) resets the kind and the text to it.
  const [written, setWritten] = useState(() => JSON.stringify(link));
  const [seen, setSeen] = useState(written);
  const current = JSON.stringify(link);
  if (current !== seen) {
    setSeen(current);
    if (current !== written) {
      setWritten(current);
      setKind(link?.kind ?? "");
      setText(textOf(link));
      setProblem(null);
    }
  }

  function write(next: CmsLink | null) {
    setWritten(JSON.stringify(next));
    onChange(next);
  }

  function checkCmsPage() {
    setProblem(null);
    startCheck(async () => {
      const result = await findCmsPage(text.trim());
      if (result.ok) {
        write({ kind: "cms", id: result.id, identifier: result.identifier, title: result.title });
      } else {
        setProblem(
          result.error === "notFound" || result.error === "invalid"
            ? en.editor.fields.cmsNotFound
            : result.error === "notShown"
              ? en.editor.fields.cmsNotShown
              : result.error === "expired"
                ? en.editor.fields.ended
                : en.editor.fields.failed,
        );
      }
    });
  }

  return (
    <FieldLabel label={label} el="div" readOnly={readOnly}>
      <div data-field="link" className="flex flex-col gap-2">
        {link ? (
          <div
            data-slot="link-value"
            data-kind={link.kind}
            className="flex flex-col rounded-md border px-2 py-1"
          >
            <span className="text-xs text-muted-foreground">{KIND_LABELS[link.kind]}</span>
            <span className="truncate text-xs font-medium">{summary(link).title}</span>
            <span className="truncate text-xs text-muted-foreground">{summary(link).detail}</span>
          </div>
        ) : null}
        {readOnly ? null : (
          <>
            <Label htmlFor={`${id}-kind`} size="sm">
              {en.editor.fields.linkKind}
            </Label>
            {/* The native select: a short list of words, which the browser draws best. */}
            <NativeSelect
              id={`${id}-kind`}
              size="sm"
              value={kind}
              onChange={(event) => {
                const next = event.target.value as CmsLinkKind | "";
                setKind(next);
                setProblem(null);
                setText("");
                if (!next) write(null);
              }}
            >
              <NativeSelectOption value="">{en.editor.fields.linkNone}</NativeSelectOption>
              {kinds.map((k) => (
                <NativeSelectOption key={k} value={k}>
                  {KIND_LABELS[k]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {kind === "product" || kind === "category" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
                {kind === "product"
                  ? en.editor.fields.chooseProduct
                  : en.editor.fields.chooseCategory}
              </Button>
            ) : null}
            {kind === "cms" ? (
              <Field data-invalid={problem !== null || undefined} className="gap-1">
                <Label htmlFor={`${id}-cms`} size="sm">
                  {en.editor.fields.cmsIdentifier}
                </Label>
                <Input
                  id={`${id}-cms`}
                  size="sm"
                  aria-invalid={problem !== null || undefined}
                  aria-describedby={problem ? `${id}-problem` : undefined}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={checking || text.trim() === ""}
                  onClick={() => checkCmsPage()}
                >
                  {en.editor.fields.cmsCheck}
                </Button>
              </Field>
            ) : null}
            {kind === "url" ? (
              <Field data-invalid={problem !== null || undefined} className="gap-1">
                <Label htmlFor={`${id}-url`} size="sm">
                  {en.editor.fields.url}
                </Label>
                <Input
                  id={`${id}-url`}
                  size="sm"
                  value={text}
                  placeholder={en.editor.fields.urlPlaceholder}
                  aria-invalid={problem !== null || undefined}
                  aria-describedby={problem ? `${id}-problem` : undefined}
                  onChange={(event) => {
                    const url = event.target.value.trim();
                    setText(event.target.value);
                    if (url.length <= 2048 && LINK_URL.test(url)) {
                      setProblem(null);
                      write({ kind: "url", url });
                    } else {
                      // An empty or invalid address links nowhere: the block keeps no old link.
                      setProblem(url === "" ? null : en.editor.fields.urlInvalid);
                      if (link) write(null);
                    }
                  }}
                />
              </Field>
            ) : null}
            {problem ? <FieldError id={`${id}-problem`}>{problem}</FieldError> : null}
            {link ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  write(null);
                  setKind("");
                  setText("");
                }}
              >
                {en.editor.fields.linkClear}
              </Button>
            ) : null}
          </>
        )}
        {kind === "product" ? (
          <SearchDialog<PickerProduct>
            open={open}
            onOpenChange={setOpen}
            title={en.editor.fields.chooseProduct}
            placeholder={en.editor.fields.searchProducts}
            minLength={MIN_QUERY_LENGTH}
            search={searchProducts}
            row={(p) => ({ key: p.sku, title: p.name, detail: p.sku, imageUrl: p.imageUrl })}
            picked={new Set()}
            multiple={false}
            remaining={1}
            onPick={([p]) => p && write({ kind: "product", ...toProductRef(p) })}
          />
        ) : null}
        {kind === "category" ? (
          <SearchDialog<PickerCategory>
            open={open}
            onOpenChange={setOpen}
            title={en.editor.fields.chooseCategory}
            placeholder={en.editor.fields.searchCategories}
            search={searchCategories}
            row={(c) => ({ key: c.uid, title: c.name, detail: categoryDetail(c) })}
            picked={new Set()}
            multiple={false}
            remaining={1}
            onPick={([c]) => c && write({ kind: "category", ...toCategoryRef(c) })}
          />
        ) : null}
      </div>
    </FieldLabel>
  );
}
