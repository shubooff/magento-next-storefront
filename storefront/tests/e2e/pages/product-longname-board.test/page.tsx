import { ProductBoard } from "../product-board";

// The canvas's "Product · mobile · long name" (design/manifest.ts, spec 11): the Linen Wrap Dress
// with the board's German name of 101 characters, which no demo product has (#378).

export const instant = false;

export default function LongNameBoardFixture() {
  return (
    <ProductBoard
      urlKey="linen-wrap-dress"
      words={{
        name: "Wasserabweisende Übergangsjacke aus recyceltem Polyamid mit abnehmbarer Kapuze und verstellbarem Saum",
      }}
    />
  );
}
