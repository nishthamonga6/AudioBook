export const MAX_UPLOAD_MB = 25;
/** Vercel refuses request bodies over 4.5 MB, so bigger files travel in pieces of this size. */
export const PIECE_BYTES = 3 * 1024 * 1024;
export const MAX_PIECES = Math.ceil((MAX_UPLOAD_MB * 1024 * 1024) / PIECE_BYTES);
/** A chapter's recording, at AUDIO_KBPS: about 0.24 MB a minute. */
export const AUDIO_KBPS = 32;
export const MAX_AUDIO_PIECES = 16;
/** Recordings one person can keep. */
export const MAX_RECORDINGS_MB = 350;
/** The free database holds 512 MB for everybody together, books included. Recordings stop well before that. */
export const DATABASE_STOP_MB = 450;

interface Used {
  /** The listener's other recordings. */
  mine: number;
  /** Everything in the database, without the recording that is being replaced. */
  all: number;
}
/** Bytes of recordings that can still be added. */
export const roomLeft = ({ mine, all }: Used) => Math.max(0, Math.min(MAX_RECORDINGS_MB * 1048576 - mine, DATABASE_STOP_MB * 1048576 - all));
export const FULL = "Your storage for synced audio is almost full, so nothing more is recorded. Delete some under Saved, Synced to your account.";
