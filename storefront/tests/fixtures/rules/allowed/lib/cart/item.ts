import { z } from "zod";

export const Item = z.strictObject({ sku: z.string() });
