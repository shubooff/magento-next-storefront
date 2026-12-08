import { en } from "@/messages/en";

const RETRY_AFTER_SECONDS = "60";

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${en.unavailable.title}</title></head><body><main data-template="unavailable"><h1>${en.unavailable.title}</h1><p>${en.unavailable.body}</p></main></body></html>`;

function unavailable(): Response {
  return new Response(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": RETRY_AFTER_SECONDS,
    },
  });
}

export const GET = unavailable;
export const HEAD = unavailable;
export const POST = unavailable;
export const PUT = unavailable;
export const PATCH = unavailable;
export const DELETE = unavailable;
