/**
 * Seed the database named by MONGODB_URI / MONGODB_DB.
 *
 *   npm run seed            plans + agreement + sample data (if no experts yet)
 *   npm run seed -- --reset drop the database first
 *   npm run seed -- --no-sample  plans + agreement only (production)
 */
import mongoose from "mongoose";
import { seed } from "./lib/seed-core";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set (see .env.example)");
  const reset = process.argv.includes("--reset");
  if (reset && process.env.NODE_ENV === "production") throw new Error("--reset is refused when NODE_ENV=production");
  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB ?? "fuyl_expert_portal" });
  await seed({ reset, sample: !process.argv.includes("--no-sample") });
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
