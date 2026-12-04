const CANONICAL_UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Validates that a value is a canonical lowercase UUIDv4 string (36 chars).
 */
export function isValidUuidV4(value) {
  return typeof value === 'string' && CANONICAL_UUID_V4_RE.test(value);
}

function formatUuidV4FromBytes(bytes) {
  const copy = new Uint8Array(bytes);
  copy[6] = (copy[6] & 0x0f) | 0x40;
  copy[8] = (copy[8] & 0x3f) | 0x80;

  const hex = Array.from(copy, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Generates a fresh cryptographically secure canonical lowercase UUIDv4.
 * Never falls back to Math.random().
 */
export function generateIdempotencyKey(cryptoProvider = globalThis.crypto) {
  if (cryptoProvider && typeof cryptoProvider.randomUUID === 'function') {
    const candidate = cryptoProvider.randomUUID().toLowerCase();
    if (isValidUuidV4(candidate)) {
      return candidate;
    }
  }

  if (cryptoProvider && typeof cryptoProvider.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoProvider.getRandomValues(bytes);
    const candidate = formatUuidV4FromBytes(bytes);
    if (isValidUuidV4(candidate)) {
      return candidate;
    }
  }

  throw new Error('Cryptographically secure UUIDv4 generation is unavailable.');
}
