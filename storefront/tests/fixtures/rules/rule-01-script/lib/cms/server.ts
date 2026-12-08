import { readSession } from "../../lib/../lib/session/read";
import { readCartCookie } from "@/lib/cms/../session/read";

void [readSession, readCartCookie, () => import(`@/lib/session/read`)];
