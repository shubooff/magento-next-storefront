import { z } from "zod";

export const NoteSchema = z.object({ note: z.string().max(200) }).strict();
