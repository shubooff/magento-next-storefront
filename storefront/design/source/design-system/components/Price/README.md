# Price

A price as Magento formats it, in JetBrains Mono with tabular figures. The storefront never computes a price, a discount or a total: every string here comes from Magento.

- Provide: `price` (the final price), optionally `regular` (struck through, with the visually hidden `regularLabel`, "Regular price"), `saleLabel`, `prefix` ("From" for a range), `discount` (Magento's percentage, as a vermilion badge) and `size` (`sm` card lines, `md` cards, `lg` buy box, `xl` order total).
- The final price is `foreground`, never vermilion: the badge carries the sale signal, so the number stays readable and calm.
