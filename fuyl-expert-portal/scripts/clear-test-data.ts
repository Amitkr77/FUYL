/**
 * Before going live: remove the sample data and everything created while
 * testing (experts, bookings, orders, payouts, messages, uploads), and the
 * sample admins. Kept: commission plans and their history, the agreement,
 * programme settings, message templates, the Google connection, and admins
 * on real numbers.
 *
 *   npm run data:clear-test             (dry run: counts what would go)
 *   npm run data:clear-test -- --apply
 *
 * Refuses to run until a super admin on a real number exists, so nobody is
 * locked out of the admin panel. Add one with `npm run admin:create`.
 */
import mongoose from "mongoose";
import { connectDB } from "@/server/db";
import { deleteFile, type StoredFile } from "@/server/files";
import {
  AcceptanceModel,
  AdminModel,
  AdminSessionModel,
  AuditModel,
  BatchModel,
  ContentModel,
  DiscountCodeModel,
  DocumentModel,
  ExpertModel,
  NotificationModel,
  OrderModel,
  OtpModel,
  PayoutModel,
  RateLimitModel,
  RecommendationModel,
  RequestModel,
  SessionModel,
  SupportModel,
  TokenModel,
  WebhookEventModel,
} from "@/server/models";
import { newId } from "@/server/crypto";

const SAMPLE_PHONE = /^\+9198765000\d\d$/;

/** Everything here is cleared completely. */
const CLEAR = {
  experts: ExpertModel,
  "expert documents": DocumentModel,
  "agreement acceptances": AcceptanceModel,
  "consultation requests": RequestModel,
  orders: OrderModel,
  recommendations: RecommendationModel,
  "content items": ContentModel,
  "discount codes": DiscountCodeModel,
  "help requests": SupportModel,
  payouts: PayoutModel,
  "payout batches": BatchModel,
  "messages sent": NotificationModel,
  "audit log entries": AuditModel,
  "expert sign-ins": SessionModel,
  "sign-in codes": OtpModel,
  "links and tokens": TokenModel,
  "webhook receipts": WebhookEventModel,
  "rate-limit counters": RateLimitModel,
} as const;

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  const db = mongoose.connection.db!;
  console.log(`Database: ${db.databaseName}`);

  const realSupers = await AdminModel.find({ active: true, role: "super_admin", phone: { $not: SAMPLE_PHONE } }).lean<{ _id: string; name: string }[]>();
  const sampleAdmins = await AdminModel.find({ phone: SAMPLE_PHONE }).lean<{ _id: string; name: string }[]>();

  for (const [label, model] of Object.entries(CLEAR)) {
    const n = await (model as mongoose.Model<unknown>).estimatedDocumentCount();
    if (n) console.log(`  ${String(n).padStart(6)}  ${label}`);
  }
  const gridFiles = await db.collection("expert_files.files").estimatedDocumentCount();
  if (gridFiles) console.log(`  ${String(gridFiles).padStart(6)}  files stored in the database`);
  console.log(`  ${String(sampleAdmins.length).padStart(6)}  sample admins (${sampleAdmins.map((a) => a.name).join(", ") || "none"})`);
  console.log(`Kept: plans, agreement, settings, templates, Google connection, ${realSupers.length} real super admin(s)${realSupers.length ? ` (${realSupers.map((a) => a.name).join(", ")})` : ""}.`);

  if (!realSupers.length) {
    throw new Error('No super admin on a real number yet. Add yourself first: npm run admin:create -- <your mobile> "<your name>" --super');
  }
  if (!apply) {
    console.log("Dry run: nothing was deleted. Add --apply to clear it.");
    return;
  }

  // Uploaded files first (Cloudinary assets would otherwise be orphaned).
  const docs = await DocumentModel.find({}, { fileId: 1, storage: 1 }).lean<StoredFile[]>();
  const content = await ContentModel.find({ file: { $exists: true } }, { file: 1 }).lean<{ file?: StoredFile }[]>();
  for (const ref of [...docs, ...content.map((c) => c.file)]) await deleteFile(ref);
  await db.collection("expert_files.files").deleteMany({});
  await db.collection("expert_files.chunks").deleteMany({});

  for (const model of Object.values(CLEAR)) await (model as mongoose.Model<unknown>).deleteMany({});
  const sampleIds = sampleAdmins.map((a) => a._id);
  await AdminSessionModel.deleteMany({ adminId: { $in: sampleIds } });
  await AdminModel.deleteMany({ _id: { $in: sampleIds } });

  await AuditModel.create({ _id: newId("aud"), actor: "cli", action: "data.cleared_test", object: db.databaseName, at: new Date() });
  console.log("Cleared. The portal is empty and ready for real experts.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
