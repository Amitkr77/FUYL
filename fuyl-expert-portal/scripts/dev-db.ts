/**
 * Local MongoDB for development, with no install or Docker. Data is kept in
 * .data/mongo, so it survives restarts. Seeds plans, the agreement and sample
 * data on first run.
 *
 *   npm run dev:db      (leave it running; then `npm run dev` in another terminal)
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { seed } from "./lib/seed-core";

async function main() {
  const port = Number(process.env.DEV_DB_PORT ?? 27021);
  const dbPath = path.resolve(".data/mongo");
  mkdirSync(dbPath, { recursive: true });
  const server = await MongoMemoryServer.create({ instance: { port, ip: "127.0.0.1", dbPath, storageEngine: "wiredTiger" } });
  const uri = server.getUri();
  console.log(`DEV_DB_READY ${uri}  (data in ${dbPath})`);

  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB ?? "fuyl_expert_portal" });
  await seed({ sample: true });
  await mongoose.disconnect();

  const stop = async () => {
    await server.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((err) => {
  console.error("Could not start dev database:", err);
  process.exit(1);
});
