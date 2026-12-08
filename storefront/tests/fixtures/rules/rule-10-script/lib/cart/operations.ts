import { z } from "zod";
import "server-only";

export async function fetchCart(id: string) {
  return z.string().parse(id);
}
