// Not plain data: an import, a path that is not a literal, and one that is not /segment/…/.
import { PREFIX } from "./prefix";

export const manifest = {
  id: "broken",
  methodCodes: ["broken"],
  kind: "none",
  cspHosts: {},
  callbackPaths: [PREFIX, "/broken/exact"],
} as const;
