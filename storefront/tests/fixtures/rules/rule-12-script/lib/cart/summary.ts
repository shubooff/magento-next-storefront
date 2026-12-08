import { fetchCart } from "./operations";

export const summary = (uid: string) => fetchCart(uid);
