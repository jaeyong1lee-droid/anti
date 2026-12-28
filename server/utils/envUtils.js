/**
 * Sanitize process.env.BLOB_READ_WRITE_TOKEN in place to strip copy-paste
 * prefixes and trailing quotes. Pure on explicit call (no import side effects).
 */
export function sanitizeBlobToken() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  let token = process.env.BLOB_READ_WRITE_TOKEN.trim();
  const tokenIdx = token.indexOf('vercel_blob_rw_');
  if (tokenIdx !== -1) {
    token = token.substring(tokenIdx);
  }
  process.env.BLOB_READ_WRITE_TOKEN = token.replace(/['"]+$/g, '').trim();
}
