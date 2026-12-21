/**
 * Move uploaded files that are still in MongoDB GridFS to Cloudinary. Safe to
 * run more than once: only records without a Cloudinary reference are moved,
 * and each GridFS file is deleted only after its record points to Cloudinary.
 *
 *   npm run files:migrate             (dry run: lists what would move)
 *   npm run files:migrate -- --apply
 */
import mongoose from "mongoose";
import { cloudinaryConfigured } from "@/server/cloudinary";
import { connectDB } from "@/server/db";
import { deleteFile, putFile, readFile } from "@/server/files";
import { ContentModel, DocumentModel } from "@/server/models";

type Row = { _id: string; expertId: string; fileId: mongoose.Types.ObjectId; filename: string; contentType: string };

async function main() {
  const apply = process.argv.includes("--apply");
  if (!cloudinaryConfigured()) throw new Error("Set CLOUDINARY_URL first.");
  await connectDB();
  const docs = await DocumentModel.find({ fileId: { $exists: true }, "storage.publicId": { $exists: false } }).lean<Row[]>();
  const content = await ContentModel.find({ "file.fileId": { $exists: true }, "file.storage.publicId": { $exists: false } })
    .lean<{ _id: string; expertId: string; file: Omit<Row, "_id" | "expertId"> }[]>();
  console.log(`${docs.length} documents and ${content.length} content files are in GridFS.${apply ? "" : " Dry run; add --apply to move them."}`);
  if (!apply) return;
  let moved = 0;
  let failed = 0;
  for (const d of docs) {
    try {
      const data = await readFile({ fileId: d.fileId });
      const stored = await putFile(data, d.filename, d.contentType, { expertId: d.expertId, kind: "document" });
      await DocumentModel.updateOne({ _id: d._id }, { $set: { storage: stored.storage }, $unset: { fileId: 1 } });
      await deleteFile({ fileId: d.fileId });
      moved++;
    } catch (err) {
      failed++;
      console.error(`document ${d._id}:`, err instanceof Error ? err.message : err);
    }
  }
  for (const c of content) {
    try {
      const data = await readFile({ fileId: c.file.fileId });
      const stored = await putFile(data, c.file.filename, c.file.contentType, { expertId: c.expertId, kind: "content" });
      await ContentModel.updateOne({ _id: c._id }, { $set: { "file.storage": stored.storage }, $unset: { "file.fileId": 1 } });
      await deleteFile({ fileId: c.file.fileId });
      moved++;
    } catch (err) {
      failed++;
      console.error(`content ${c._id}:`, err instanceof Error ? err.message : err);
    }
  }
  console.log(`Moved ${moved} file${moved === 1 ? "" : "s"} to Cloudinary${failed ? `; ${failed} failed (run again to retry)` : ""}.`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(err instanceof Error ? err.message : err);
    await mongoose.disconnect();
    process.exit(1);
  });
