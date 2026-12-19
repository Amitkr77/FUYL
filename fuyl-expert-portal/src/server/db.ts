import "server-only";
import mongoose from "mongoose";
import { env } from "./env";

/**
 * One shared Mongoose connection, cached on globalThis so dev hot reloads and
 * concurrent requests reuse the pool.
 */
type Cache = { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
const g = globalThis as unknown as { __fuylPortalMongoose?: Cache };
const cache: Cache = (g.__fuylPortalMongoose ??= { conn: null, promise: null });

export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  if (!cache.promise) {
    const { MONGODB_URI, MONGODB_DB } = env();
    cache.promise = mongoose
      .connect(MONGODB_URI, { dbName: MONGODB_DB, bufferCommands: false, maxPoolSize: 10, serverSelectionTimeoutMS: 8000 })
      .catch((err) => {
        cache.promise = null;
        throw err;
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}
