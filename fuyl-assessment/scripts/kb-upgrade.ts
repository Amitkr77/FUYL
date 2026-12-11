/**
 * Bring an existing knowledge-base DRAFT up to date with the seed — currently
 * the concern-based assessment (Dec 2026):
 *   - a concern question per focus area (concern_<area>) and the health-score
 *     questions (fruit & veg, water, sleep, stress, exercise, digestion, colds),
 *     each asked once — with its priority or in the health score (…_g)
 *   - the concern library: foods (with diet versions), habits, supplements
 *     with evidence levels, and COMPLETE+ ingredients for each concern
 *   - the old check-in, deep dives, lifestyle questions, "typical week" food
 *     grid and gap-driven questions are retired; shared questions (priorities,
 *     diet, sleep hours, water, colds, smoking, alcohol…) take the new wording
 *   - plus everything earlier: new focus areas, reference values, safety rules,
 *     food groups, wellness weights, question cap
 *
 * Retiring only removes questions the seed retired (see RETIRED_QUESTIONS in
 * src/kb/upgrade.ts) — anything your team added stays; if one of those still
 * uses a retired question, it is kept and reported. The dry run lists every
 * change, so you can see if it would overwrite edits your team made, and
 * runs the same checks as publishing. Every changed entry is marked "draft"
 * for review, and nothing reaches users until an admin publishes.
 *
 * Deploy the code first: the published version must be readable by the
 * running app (older code rejects the new fields).
 *
 *   npm run kb:upgrade            # dry run — shows what would change
 *   npm run kb:upgrade -- --apply # writes the draft (refused if it wouldn't publish)
 */
import mongoose from "mongoose";
import { getDraft, saveDraft } from "../src/lib/admin/kbStore";
import { seedKnowledgeBase } from "../src/kb";
import { upgradeDraft } from "../src/kb/upgrade";

const apply = process.argv.includes("--apply");

async function main() {
  const { kb: draft, reviews } = await getDraft();
  const { kb, reviews: rev, changes, problems } = upgradeDraft(draft, reviews, seedKnowledgeBase());

  if (!changes.length) console.log("The draft is already up to date. Nothing to do.");
  else console.log(`${changes.length} change(s):\n  ${changes.join("\n  ")}`);

  if (problems.length) {
    console.log(`\n${problems.length} problem(s) — the draft would not publish as it is:\n  ${problems.join("\n  ")}`);
    if (apply) console.log("\nNot saved. Fix these first (e.g. remove or edit the questions named above in /admin), then re-run.");
  } else if (changes.length) {
    if (apply) {
      await saveDraft(kb, rev, "kb-upgrade script");
      console.log("\nSaved to the draft. Review the marked entries in /admin, then publish.");
    } else console.log("\nDry run — nothing saved. Re-run with --apply to write the draft.");
  }
  await mongoose.disconnect();
  if (problems.length && apply) process.exit(1);
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
