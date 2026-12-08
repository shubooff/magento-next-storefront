import { testEnv } from "./env";

// Mailpit's API (spec 10, section 2): locally http://127.0.0.1:8125 without credentials; on staging
// the runner sets MAILPIT_URL, MAILPIT_USER and MAILPIT_PASSWORD (it is not public there).

export type MailSummary = {
  ID: string;
  Subject: string;
  To: { Address: string }[];
  Created: string;
};

export type Mail = MailSummary & { HTML: string; Text: string; ReplyTo: { Address: string }[] };

function base(): string {
  return testEnv("MAILPIT_URL", "http://127.0.0.1:8125").replace(/\/$/, "");
}

function headers(): Record<string, string> {
  const user = testEnv("MAILPIT_USER");
  return user
    ? {
        Authorization: `Basic ${Buffer.from(`${user}:${testEnv("MAILPIT_PASSWORD")}`).toString("base64")}`,
      }
    : {};
}

async function api<T>(route: string): Promise<T> {
  const response = await fetch(`${base()}/api/v1/${route}`, { headers: headers() });
  if (!response.ok) throw new Error(`Mailpit ${route}: ${response.status}`);
  return (await response.json()) as T;
}

/** Messages matching a Mailpit search, newest first (`to:someone@example.com`). */
export async function searchMail(query: string): Promise<MailSummary[]> {
  const result = await api<{ messages: MailSummary[] }>(
    `search?query=${encodeURIComponent(query)}`,
  );
  return result.messages;
}

export function readMail(id: string): Promise<Mail> {
  return api<Mail>(`message/${encodeURIComponent(id)}`);
}

/** Waits until a message matching the search arrives; Magento sends mail synchronously or by cron. */
export async function waitForMail(query: string, timeoutMs = 30_000): Promise<Mail> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const [first] = await searchMail(query);
    if (first) return readMail(first.ID);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`no mail matching "${query}" within ${timeoutMs} ms`);
}

/** Every link in a message's HTML. */
export function links(mail: Mail): string[] {
  return [...mail.HTML.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&"));
}
