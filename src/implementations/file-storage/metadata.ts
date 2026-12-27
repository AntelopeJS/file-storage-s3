const UnreadableKey = "__proto__";

/**
 * Lowercases metadata keys, as S3 and SigV4 canonicalise `x-amz-meta-*`
 * header names, and rejects keys that only differ by casing.
 *
 * Rejects `__proto__` too: the AWS SDK parses `x-amz-meta-*` response headers
 * into a plain object, so a stored `__proto__` entry would never read back.
 *
 * @throws Error if two keys collide once lowercased, or a key lowercases to
 * `__proto__`
 */
export function normalizeMetadataKeys(metadata: Record<string, string> = {}) {
  const originalKeys = new Map<string, string>();
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    const lowercaseKey = key.toLowerCase();
    if (lowercaseKey === UnreadableKey) {
      throw new Error(
        `Metadata key '${key}' is not supported: S3 clients cannot read back a metadata key named '${UnreadableKey}'`,
      );
    }
    const collidingKey = originalKeys.get(lowercaseKey);
    if (collidingKey !== undefined) {
      throw new Error(
        `Metadata keys '${collidingKey}' and '${key}' collide: S3 stores metadata keys in lowercase as '${lowercaseKey}'`,
      );
    }
    originalKeys.set(lowercaseKey, key);
    normalized[lowercaseKey] = value;
  }
  return normalized;
}

const PrintableValue = /^(?:[!-~](?:[ -~]*[!-~])?)?$/;
const EncodedWords =
  /(?:=\?UTF-8\?[BQ]\?[^?\s]*\?=(?:\s+(?==\?UTF-8\?[BQ]\?))?)+/gi;
const EncodedWord = /=\?UTF-8\?([BQ])\?([^?\s]*)\?=/gi;

function decodeWord(encoding: string, text: string): Buffer {
  if (encoding.toUpperCase() === "B") return Buffer.from(text, "base64");
  const bytes = text
    .replace(/_/g, " ")
    .replace(/=([\dA-F]{2})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  return Buffer.from(bytes, "latin1");
}

function decodeValue(value: string): string {
  return value.replace(EncodedWords, (words) =>
    Buffer.concat(
      [...words.matchAll(EncodedWord)].map(([, encoding = "", text = ""]) =>
        decodeWord(encoding, text),
      ),
    ).toString(),
  );
}

function encodeValue(value: string): string {
  if (PrintableValue.test(value) && decodeValue(value) === value) return value;
  return `=?UTF-8?B?${Buffer.from(value).toString("base64")}?=`;
}

function mapValues(
  metadata: Record<string, string>,
  convert: (value: string) => string,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [key, convert(value)]),
  );
}

/**
 * Writes each value that an HTTP header cannot carry unchanged as an RFC 2047
 * encoded word, the form that S3 and R2 use for metadata outside ASCII.
 */
export function encodeMetadataValues(metadata: Record<string, string>) {
  return mapValues(metadata, encodeValue);
}

/** Reads back the text of RFC 2047 encoded words, in base64 or quoted form. */
export function decodeMetadataValues(metadata: Record<string, string>) {
  return mapValues(metadata, decodeValue);
}
