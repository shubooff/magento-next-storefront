// Cookie sealing (spec 05 section 2): AES-256-GCM through Web Crypto, a key derived per cookie
// name with HKDF-SHA256, and the expiry inside the authenticated payload, so a cookie the browser
// kept past its Max-Age, or one copied into another cookie's name, does not unseal.
//
// Format: v1.<base64url iv>.<base64url ciphertext and tag>

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SALT = "shubo-storefront-cookie-seal";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Payload = { readonly exp: number; readonly data: unknown };

async function cookieKey(secret: string, name: string, usage: "encrypt" | "decrypt") {
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode(SALT),
      info: encoder.encode(`${VERSION}:${name}`),
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

function additionalData(name: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(`${VERSION}.${name}`);
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const bytes = Buffer.from(text, "base64url");
  // Rejects non-canonical spellings, so one sealed value has exactly one valid form.
  if (bytes.toString("base64url") !== text) return null;
  return new Uint8Array(bytes);
}

const nowSeconds = (now: number) => Math.floor(now / 1000);

/**
 * Seals `data` (anything JSON can hold) for the cookie `name`, valid until `expiresAt` (Unix
 * seconds). Always with the current secret.
 */
export async function seal(
  name: string,
  data: unknown,
  options: { secret: string; expiresAt: number },
): Promise<string> {
  if (!Number.isSafeInteger(options.expiresAt)) {
    throw new RangeError("seal(): expiresAt must be a whole number of Unix seconds");
  }
  const payload: Payload = { exp: options.expiresAt, data };
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await cookieKey(options.secret, name, "encrypt");
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(name) },
    key,
    encoder.encode(JSON.stringify(payload)),
  );
  return `${VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

/**
 * The data sealed into `value` for the cookie `name`, or null when the value is malformed, was
 * sealed with none of `secrets` (the current one first, then the previous one during a rotation),
 * was altered, belongs to another cookie, or has expired.
 */
export async function unseal(
  name: string,
  value: string,
  options: { secrets: readonly string[]; now?: number },
): Promise<unknown> {
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== VERSION) return null;
  const iv = fromBase64Url(parts[1] ?? "");
  const sealed = fromBase64Url(parts[2] ?? "");
  if (!iv || iv.length !== IV_BYTES || !sealed || sealed.length <= TAG_BYTES) return null;

  for (const secret of options.secrets) {
    let plain: ArrayBuffer;
    try {
      const key = await cookieKey(secret, name, "decrypt");
      plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: additionalData(name) },
        key,
        sealed,
      );
    } catch {
      continue;
    }
    let payload: unknown;
    try {
      payload = JSON.parse(decoder.decode(plain));
    } catch {
      return null;
    }
    if (typeof payload !== "object" || payload === null || !("exp" in payload)) return null;
    const { exp, data } = payload as Payload;
    if (!Number.isSafeInteger(exp)) return null;
    if (nowSeconds(options.now ?? Date.now()) >= exp) return null;
    return data ?? null;
  }
  return null;
}
