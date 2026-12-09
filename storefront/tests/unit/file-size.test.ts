import { describe, expect, it } from "vitest";

import { MAX_UPLOAD_BYTES } from "@/blocks/fields/schema";
import { formatMegabytes } from "@/lib/format/file-size";

// The editor's upload fields show a refused file's size with this one helper (#399).

const MB = 1024 * 1024;

describe("formatMegabytes", () => {
  it("shows one decimal, rounded down", () => {
    expect(formatMegabytes(Math.round(3.96 * MB), "en")).toBe("3.9");
    expect(formatMegabytes(MAX_UPLOAD_BYTES, "en")).toBe("3.5");
    expect(formatMegabytes(MAX_UPLOAD_BYTES - 1, "en")).toBe("3.4");
    expect(formatMegabytes(4 * MB, "en")).toBe("4.0");
    expect(formatMegabytes(4 * MB - 1, "en")).toBe("3.9");
  });

  it("follows the locale's separators", () => {
    expect(formatMegabytes(Math.round(3.96 * MB), "de-DE")).toBe("3,9");
    expect(formatMegabytes(1234 * MB, "en")).toBe("1,234.0");
  });
});
