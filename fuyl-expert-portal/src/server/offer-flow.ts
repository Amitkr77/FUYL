import "server-only";
import { ExpertModel } from "./models";

/**
 * Open applications that haven't accepted terms yet move to the offer flow
 * ("About your practice" and an instant offer). Anyone who already accepted,
 * sent their application, or was approved keeps what they have.
 */
const MOVABLE = {
  status: { $in: ["draft", "changes_requested"] },
  offerFlow: { $ne: true },
  archivedAt: { $exists: false },
  agreementAcceptedAt: { $exists: false },
};

export async function moveOpenApplications(expertId?: string): Promise<number> {
  const res = await ExpertModel.updateMany(expertId ? { ...MOVABLE, _id: expertId } : MOVABLE, { $set: { offerFlow: true } });
  return res.modifiedCount;
}
