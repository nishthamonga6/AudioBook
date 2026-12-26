/** Vercel refuses request bodies over 4.5 MB, so the limit is lower there. */
export const maxUploadMb = () => (process.env.VERCEL ? 4 : 25);
