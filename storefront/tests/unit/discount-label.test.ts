import { describe, expect, it } from "vitest";

import { discountLabel } from "@/lib/cart/discount-label";
import { translator } from "@/lib/i18n/messages";

describe("a discount's name in the totals (#780)", () => {
  const t = translator("en-US");

  it.each(["Discount", "discount", " DISCOUNT ", ""])("is the word alone for %j", (label) => {
    expect(discountLabel(label, t)).toBe("Discount");
  });

  it.each(["WELCOME10", "Discount for members", "20% off, WELCOME10"])(
    "has Magento's name in brackets for %j",
    (label) => {
      expect(discountLabel(label, t)).toBe(`Discount (${label})`);
    },
  );
});
