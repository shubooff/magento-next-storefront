export const MAX_NOTE = 200;

export function isPhone(value: string) {
  return /^\+995\d{9}$/.test(value);
}

export enum DeliveryKind {
  Courier = "courier",
  Pickup = "pickup",
}
