import { z } from "zod";

export const AddressSchema = z.strictObject({ street: z.string(), city: z.string() });

export default z.strictObject({ code: z.string() });
