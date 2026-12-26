import { injectData, injectErrors, removeInjection } from "./fixture-origin";

// Magento's tracking links (P6-11, D-245) for the design states and the fixture-origin tests. What a
// link shows is never recorded (D-057): the fixture origin answers it from these injections.

export type Track = { title: string; number: string | null };

/** A link's hash in Magento's form, of its own per spec: `ship_id:<id>:<protect code>`. */
export const trackingHash = (id: number): string =>
  Buffer.from(`ship_id:${id}:e2e-board`)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "~");

export const trackingPath = (hash: string): string =>
  `/shipping/tracking/popup?${new URLSearchParams({ hash })}`;

/** The hash the design manifest's route carries. */
export const BOARD_HASH = trackingHash(42);

/** The tracks behind the hash, by shipment. */
export async function answerTracking(hash: string, shipments: Track[][], times = 20) {
  await removeInjection("ShipmentTracking", { hash });
  await injectData(
    "ShipmentTracking",
    { hash },
    { shipmentTrackingByHash: { shipments: shipments.map((tracking) => ({ tracking })) } },
    times,
  );
}

/** Magento's one refusal of a hash it does not take. */
export async function refuseTracking(hash: string, times = 20) {
  await removeInjection("ShipmentTracking", { hash });
  await injectErrors(
    "ShipmentTracking",
    { hash },
    [
      {
        message: "This tracking link is not valid.",
        extensions: { category: "graphql-no-such-entity" },
      },
    ],
    times,
  );
}
