import { z } from "zod";
import { Item } from "./item";

export const WithA = Item.extend({ a: z.string() });
