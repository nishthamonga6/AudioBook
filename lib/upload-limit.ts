export const MAX_UPLOAD_MB = 25;
/** Vercel refuses request bodies over 4.5 MB, so bigger files travel in pieces of this size. */
export const PIECE_BYTES = 3 * 1024 * 1024;
export const MAX_PIECES = Math.ceil((MAX_UPLOAD_MB * 1024 * 1024) / PIECE_BYTES);
