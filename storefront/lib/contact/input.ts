import "server-only";
import { z } from "zod";

import {
  EMAIL_LENGTH,
  HTML5_EMAIL,
  MESSAGE_LENGTH,
  NAME_LENGTH,
  OPTIONAL_TELEPHONE,
  TELEPHONE_LENGTH,
} from "./limits";

// The contact form's input (spec 05 section 7): strict, every field trimmed as the form sends it.
// The phone is optional: absent, empty or only spaces is no phone.

export const contactSchema = z.strictObject({
  name: z.string().trim().min(NAME_LENGTH.min).max(NAME_LENGTH.max),
  email: z.string().trim().min(EMAIL_LENGTH.min).max(EMAIL_LENGTH.max).regex(HTML5_EMAIL),
  telephone: z.string().trim().max(TELEPHONE_LENGTH.max).regex(OPTIONAL_TELEPHONE).optional(),
  message: z.string().trim().min(MESSAGE_LENGTH.min).max(MESSAGE_LENGTH.max),
});

export type ContactInput = z.infer<typeof contactSchema>;
