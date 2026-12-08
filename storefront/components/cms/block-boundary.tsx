"use client";

import { catchError } from "next/error";

/**
 * What a failed block leaves: nothing a visitor sees, a marker the tests find, and the page's heading
 * for screen readers when the block was to carry it (`heading`, a leading Hero; D-108).
 */
export function BlockError({ heading }: { heading?: string }) {
  return (
    <>
      {heading ? <h1 className="sr-only">{heading}</h1> : null}
      <div data-block-error="" hidden />
    </>
  );
}

/** The error boundary of one block (spec 04, section 4.2, step 3; rule 21): a throwing block renders nothing. */
export const BlockBoundary = catchError(BlockError);
