/**
 * Add (or restore) someone who can sign in to the admin panel. Use it once
 * to create the first super admin; after that, super admins manage the team
 * in Admin → Team.
 *
 *   npm run admin:create -- 9876543210 "Riya Sharma" --super --email riya@fuyl.in
 */
import mongoose from "mongoose";
import { toE164 } from "@/lib/phone";
import { newId } from "@/server/crypto";
import { AdminModel, AuditModel } from "@/server/models";

async function main() {
  const [rawPhone, name] = process.argv.slice(2);
  const phone = toE164(rawPhone ?? "");
  if (!phone || !name || name.startsWith("--")) throw new Error('Usage: npm run admin:create -- <10-digit mobile> "<name>" [--super] [--email you@example.com]');
  const role = process.argv.includes("--super") ? "super_admin" : "admin";
  const emailAt = process.argv.indexOf("--email");
  const email = emailAt > 0 ? process.argv[emailAt + 1] : undefined;
  await mongoose.connect(process.env.MONGODB_URI!, { dbName: process.env.MONGODB_DB ?? "fuyl_expert_portal" });
  const existing = await AdminModel.findOne({ phone }).lean<{ _id: string }>();
  const id = existing?._id ?? newId("adm");
  await AdminModel.updateOne({ _id: id }, { $set: { name, phone, role, active: true, ...(email ? { email } : {}) } }, { upsert: true });
  await AuditModel.create({ _id: newId("aud"), actor: "cli", action: existing ? "admin.updated" : "admin.added", object: id, after: { name, role }, at: new Date() });
  console.log(`${existing ? "Updated" : "Added"} ${name} (${role.replace("_", " ")}). They sign in at /admin/login with ${phone}.`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await mongoose.disconnect();
  process.exit(1);
});
