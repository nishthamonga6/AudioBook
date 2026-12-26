import mongoose from "mongoose";

// Kept on globalThis so hot reloads and warm serverless instances share one pool.
const store = globalThis as unknown as { _voxMongo?: Promise<typeof mongoose> };

export function connectDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set. Copy .env.example to .env.local and fill it in.");
  store._voxMongo ??= mongoose
    .connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 10 })
    .catch((err) => {
      store._voxMongo = undefined; // let the next request try again
      throw err;
    });
  return store._voxMongo;
}
