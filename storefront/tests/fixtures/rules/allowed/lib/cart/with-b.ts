import { z } from "zod";
import { Item } from "./item";

export const WithB = z.strictObject({ item: Item });
