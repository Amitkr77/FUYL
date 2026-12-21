import "server-only";
import { connection } from "next/server";
import type { ConsultationRequest, Expert, SupportRequest, SupportStatus } from "@/lib/domain/types";
import { formatPhone, longDate, time12 } from "@/lib/format";
import { SUPPORT_CATEGORY_LABEL } from "@/lib/support";
import { connectDB } from "./db";
import { env } from "./env";
import { ExpertModel, RequestModel, SupportModel } from "./models";
import { plain, plainAll } from "./serialize";

/** The booking a help request is about, as the help form and the inbox show it. */
export interface BookingContext {
  requestId: string;
  name: string;
  email: string;
  phone: string;
  slotStart: string;
  expertId?: string;
  expertName?: string;
  status: ConsultationRequest["status"];
}

/** Look up a consultation by id (the `ref` in /help?ref=…, from the customer's own messages). */
export async function bookingContext(requestId: string | undefined): Promise<BookingContext | null> {
  if (!requestId || !/^req[_-][\w-]{1,40}$/.test(requestId)) return null;
  // Per-request data: render at request time.
  await connection();
  await connectDB();
  const doc = await RequestModel.findById(requestId).lean();
  if (!doc) return null;
  const r = plain<ConsultationRequest>(doc);
  const e = r.expertId ? plain<Expert>(await ExpertModel.findById(r.expertId, { fullName: 1, displayName: 1 }).lean()) : null;
  return {
    requestId: r.id,
    name: r.visitor.name,
    email: r.visitor.email,
    phone: r.visitor.phone,
    slotStart: r.slotStart,
    expertId: r.expertId,
    expertName: e ? e.displayName || e.fullName : undefined,
    status: r.status,
  };
}

/** "Mon 12 Jan, 4:00 pm with Ananya Rao" */
export const bookingLabel = (slotStart: string, expertName?: string) =>
  `${longDate(slotStart)}, ${time12(slotStart)} IST${expertName ? ` with ${expertName}` : ""}`;

export const supportLink = (id: string) => new URL(`/admin/support/${id}`, env().APP_URL).toString();

/** Variables for the support message templates. */
export function supportVars(s: SupportRequest, expertName?: string) {
  const booking = s.slotStart ? bookingLabel(s.slotStart, expertName) : "";
  return {
    ref: s.ref,
    name: s.name.split(" ")[0],
    fullName: s.name,
    email: s.email,
    phone: s.phone ? formatPhone(s.phone) : "no phone given",
    phoneLine: s.phone ? `, ${formatPhone(s.phone)}` : "",
    category: SUPPORT_CATEGORY_LABEL[s.category],
    message: s.message,
    bookingLine: booking ? `\nConsultation: ${booking}` : "",
    /** One-line booking for WhatsApp, which can't carry new lines. */
    booking: booking || "none",
    urgentTag: s.urgent ? "URGENT · " : "",
    link: supportLink(s.id),
  };
}

/* --------------------------------- Inbox ---------------------------------- */

export type SupportView = SupportStatus | "all";

export async function supportCounts(): Promise<Record<SupportStatus, number> & { urgent: number }> {
  // Per-request data: render at request time.
  await connection();
  await connectDB();
  const [rows, urgent] = await Promise.all([
    SupportModel.aggregate<{ _id: SupportStatus; n: number }>([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    SupportModel.countDocuments({ urgent: true, status: { $ne: "resolved" } }),
  ]);
  const by = Object.fromEntries(rows.map((r) => [r._id, r.n]));
  return { open: by.open ?? 0, in_progress: by.in_progress ?? 0, resolved: by.resolved ?? 0, urgent };
}

export async function getSupportInbox(view: SupportView) {
  // Per-request data: render at request time.
  await connection();
  await connectDB();
  const filter = view === "all" ? {} : { status: view };
  // Urgent first while it's still open; then newest.
  const sort: Record<string, -1> = view === "resolved" || view === "all" ? { createdAt: -1 } : { urgent: -1, createdAt: -1 };
  const items = plainAll<SupportRequest>(await SupportModel.find(filter, { thread: 0 }).sort(sort).limit(200).lean());
  const expertIds = [...new Set(items.map((i) => i.expertId).filter(Boolean))] as string[];
  const names = new Map(
    (await ExpertModel.find({ _id: { $in: expertIds } }, { fullName: 1, displayName: 1 }).lean<{ _id: string; fullName: string; displayName?: string }[]>()).map((e) => [
      e._id,
      e.displayName || e.fullName,
    ]),
  );
  return { items: items.map((i) => ({ ...i, expertName: i.expertId ? names.get(i.expertId) : undefined })), counts: await supportCounts() };
}

export async function getSupportRequest(id: string) {
  // Per-request data: render at request time.
  await connection();
  await connectDB();
  const doc = await SupportModel.findById(id).lean();
  if (!doc) return null;
  const s = plain<SupportRequest>(doc);
  const booking = await bookingContext(s.requestId);
  return { ...s, booking };
}
