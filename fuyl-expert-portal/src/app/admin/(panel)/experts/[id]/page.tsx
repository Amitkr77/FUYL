import { shareLink } from "@/server/env";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminProfileEditor, PlanAndCodes, ReviewActions, StatusActions, VerifyToggle } from "@/components/admin/expert-actions";
import { STATUS_TONE, statusLabel } from "@/components/admin/experts-table";
import { KV } from "@/components/admin/ui";
import { ExpertCommercialsForm } from "@/components/admin/expert-commercials-form";
import { PracticePanel } from "@/components/admin/practice-panel";
import { TextDiffView } from "@/components/admin/text-diff-view";
import { Commercials } from "@/components/commercials";
import { FeedbackComments, RatingSummaryView } from "@/components/feedback";
import { PayoutSummaryView } from "@/components/join/steps";
import { PageHeader, PageSkeleton, Panel, PanelHeader, Pill, Stat, td, th } from "@/components/kit";
import { AcceptingToggle, AvailabilityTarget, BookingRules, Overrides, WeeklySchedule } from "@/components/portal/availability";
import type { Weekday } from "@/lib/domain/types";
import { dayMonthLong, PAYOUT_LABEL, formatDob, formatPhone, GENDER_LABEL, inr, monthYear, professionName } from "@/lib/format";
import { planChanges } from "@/lib/plan-text";
import { STANDARD_PLAN_ID } from "@/lib/products";
import { DOC_LABEL } from "@/lib/signup";
import { slotsInWindows } from "@/lib/slots";
import { deleteInfo, getExpertDetail } from "@/server/admin-queries";
import { expertFeedback } from "@/server/feedback";

export const metadata: Metadata = { title: "Expert" };

const WEEK: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export default function ExpertPage(props: PageProps<"/admin/experts/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Detail params={props.params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/experts/[id]">["params"] }) {
  const { id } = await params;
  const [d, fb] = await Promise.all([getExpertDetail(id), expertFeedback(id, { comments: true, limit: 5 })]);
  if (!d) notFound();
  const { expert: e, stats } = d;
  const inReview = !e.archivedAt && ["under_review", "changes_requested", "draft"].includes(e.status);
  const applicant = !e.code;
  const delInfo = e.archivedAt && d.admin.role === "super_admin" ? await deleteInfo(e.id) : undefined;
  const allMissing = [...d.signup.profile, ...d.signup.documents, ...d.signup.agreement];
  const defaultPlan = e.commissionPlanId ?? d.plans.find((p) => p.id === STANDARD_PLAN_ID)?.id;
  // Approve on the standard, on their own plan, or (already approved) on the plan they're on.
  const plans = d.plans.filter((p) => p.id === STANDARD_PLAN_ID || p.customFor === e.id || p.id === e.commissionPlanId);
  const approved = Boolean(e.code);
  const commercials = d.plan ?? d.plans.find((p) => p.id === STANDARD_PLAN_ID);
  const standard = d.plans.find((p) => p.id === commercials?.basePlanId) ?? d.plans.find((p) => p.id === STANDARD_PLAN_ID);
  const own = commercials?.customFor === e.id;
  // An offer from the score matrix is the starting point: show what the expert changed from their offer, not from the standard.
  const offerBase =
    commercials?.offer && standard
      ? {
          ...commercials,
          products: (commercials.products ?? []).map((p) => (p.product === "complete" ? { ...p, feeType: "flat" as const, own: commercials.offer!.rate, fuylLead: commercials.offer!.rate } : p)),
          customerDiscountPercent: standard.customerDiscountPercent,
        }
      : undefined;
  const changes = own && commercials ? (offerBase ? planChanges(offerBase, commercials) : standard ? planChanges(standard, commercials) : []) : [];
  const lastAcceptance = d.acceptances[0];
  const ownWording = e.agreementText && d.agreementBase !== undefined ? e.agreementText : undefined;
  // They accepted, then the commercials changed (an admin edited them): what they agreed isn't what they'd be approved on.
  const agreedOther = Boolean(!approved && e.agreementVersion && lastAcceptance && commercials && (lastAcceptance.planId !== commercials.id || (lastAcceptance.planVersion ?? 1) !== (commercials.version ?? 1)));
  const canChangeCommercials = !approved || d.admin.role === "super_admin";
  const av = e.availability;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={applicant ? "/admin/applications" : "/admin/experts"} className="hover:underline">
            ← {applicant ? "Applications" : "Experts"}
          </Link>
        }
        title={e.fullName || "(no name yet)"}
        actions={
          <span className="flex flex-wrap gap-2">
            {e.archivedAt ? <Pill tone="neutral">Archived</Pill> : null}
            <Pill tone={STATUS_TONE[e.status]}>{statusLabel(e.status, Boolean(e.rejectedAt))}</Pill>
          </span>
        }
      />
      {e.archivedAt ? (
        <p className="mb-5 rounded-xl bg-sand p-4">
          Archived on {dayMonthLong(e.archivedAt)}
          {e.archiveNote ? `: ${e.archiveNote}` : ""}. They can&apos;t sign in. Use Restore from archive under Status to bring the profile back.
        </p>
      ) : null}
      {e.statusNote ? <p className="mb-5 rounded-xl bg-ember-wash p-4 text-ember-ink">Note: {e.statusNote}</p> : null}
      {e.reviewNote && e.status === "changes_requested" ? <p className="mb-5 rounded-xl bg-ember-wash p-4 text-ember-ink">Changes asked for: {e.reviewNote}</p> : null}

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          {inReview ? (
            <Panel>
              <PanelHeader title="Review" aside={e.submittedAt ? `Sent ${dayMonthLong(e.submittedAt)}` : undefined} />
              <p className="mb-4 text-[15px]">
                {allMissing.length ? (
                  <span className="text-ember-ink">Still missing: {allMissing.join(", ")}.</span>
                ) : (
                  <span className="text-pine">Profile, documents and agreement are complete.</span>
                )}
                {d.signup.payout.length ? <span className="mt-1 block text-muted-foreground">No payout details yet. You can still approve; payouts wait until they add them.</span> : null}
              </p>
              {changes.length || ownWording || lastAcceptance?.comments?.length || lastAcceptance?.note ? (
                <ul className="mb-4 space-y-1 rounded-xl bg-dusk p-4 text-[15px] text-dusk-ink">
                  {changes.length ? <li>{commercials?.proposedAt ? "They proposed their own commercials" : "Their commercials were adjusted for them"} ({changes.length} change{changes.length === 1 ? "" : "s"} from the standard terms). See Commercials.</li> : null}
                  {ownWording ? <li>They proposed their own wording of the agreement text. See Agreement.</li> : null}
                  {lastAcceptance?.comments?.length || lastAcceptance?.note ? <li>They left comments on the agreement. See Agreement.</li> : null}
                </ul>
              ) : null}
              {e.status === "under_review" ? (
                <ReviewActions expert={e} plans={plans} defaultPlanId={defaultPlan} canApprove={!allMissing.length} />
              ) : (
                <div className="space-y-3">
                  <p className="text-muted-foreground">Approve, Request changes and Reject open once they send the profile for review. Until then you can put it on hold or archive it.</p>
                  <StatusActions expert={e} superAdmin={d.admin.role === "super_admin"} deleteInfo={delInfo} />
                </div>
              )}
            </Panel>
          ) : (
            <Panel>
              <PanelHeader title="Status" />
              <StatusActions expert={e} superAdmin={d.admin.role === "super_admin"} deleteInfo={delInfo} />
            </Panel>
          )}

          <Panel>
            <PanelHeader title="Profile" />
            {e.photoAt ? (
              <a href={`/api/admin/photos/${e.id}?v=${encodeURIComponent(e.photoAt)}`} target="_blank" rel="noopener" className="mb-4 inline-block" title="Open the full photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- a private, session-checked image */}
                <img src={`/api/admin/photos/${e.id}?v=${encodeURIComponent(e.photoAt)}`} alt={`${e.fullName}'s profile photo`} className="size-28 rounded-full border border-line object-cover" />
              </a>
            ) : (
              <p className="mb-4 text-sm text-muted-foreground">No profile photo yet.</p>
            )}
            <dl className="divide-y divide-line">
              <KV k="Profession">{professionName(e)}</KV>
              <KV k="Phone">{formatPhone(e.phone)}</KV>
              <KV k="Date of birth">{formatDob(e.dateOfBirth)}</KV>
              <KV k="Gender">{e.gender ? GENDER_LABEL[e.gender] : ""}</KV>
              <KV k="Email">
                {e.email} {e.email ? <Pill tone={e.emailVerifiedAt ? "approved" : "pending"}>{e.emailVerifiedAt ? "Verified" : "Not verified"}</Pill> : null}
              </KV>
              <KV k="City">{e.city}</KV>
              <KV k="Qualification">{e.qualification}</KV>
              <KV k="Registration no.">{e.registrationNumber}</KV>
              <KV k="Experience">{e.yearsOfPractice}</KV>
              <KV k="Practice">{e.practiceName}</KV>
              <KV k="Specialisations">{e.specialisations.join(", ")}</KV>
              <KV k="Languages">{e.languages.join(", ")}</KV>
              <KV k="Short bio">{e.shortBio}</KV>
              <KV k="Instagram">{e.instagram}</KV>
              <KV k="Website">{e.website}</KV>
              <KV k="Consultations">{e.consultationsOptIn ? "Opted in" : "Not taking consultations"}</KV>
            </dl>
            <div className="mt-4">
              <AdminProfileEditor expert={e} />
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Documents" />
            {d.documents.length ? (
              <ul className="divide-y divide-line">
                {d.documents.map((doc) => (
                  <li key={doc.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-[12rem] flex-1">
                      <span className="block font-semibold">{DOC_LABEL[doc.type]}</span>
                      <a href={`/api/admin/documents/${doc.id}`} className="break-all text-pine hover:underline">
                        {doc.filename}
                      </a>
                    </span>
                    {doc.verifiedAt ? <Pill tone="approved">Verified {dayMonthLong(doc.verifiedAt)}</Pill> : <Pill tone="neutral">Not verified</Pill>}
                    <VerifyToggle id={doc.id} verified={Boolean(doc.verifiedAt)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">No documents uploaded.</p>
            )}
          </Panel>

          {e.code ? (
            <Panel>
              <PanelHeader title="Availability" aside="Edits are made on the expert's behalf and logged" />
              <AvailabilityTarget expertId={e.id}>
                <div className="mb-5">
                  <AcceptingToggle accepting={av.acceptingConsultations} />
                </div>
                <WeeklySchedule week={WEEK.map((day) => ({ day, windows: av.weekly[day], slots: slotsInWindows(av.weekly[day], av) }))} />
                <div className="mt-6 grid gap-6 lg:grid-cols-2">
                  <BookingRules rules={av.rules} />
                  <Overrides overrides={av.overrides} today={d.today} />
                </div>
              </AvailabilityTarget>
            </Panel>
          ) : null}

          {e.code || fb.summary.count ? (
            <Panel>
              <PanelHeader
                title="Customer feedback"
                aside={
                  fb.summary.count ? (
                    <Link href={`/admin/feedback?expert=${e.id}`} className="text-pine hover:underline">
                      See all {fb.summary.count}
                    </Link>
                  ) : undefined
                }
              />
              <RatingSummaryView summary={fb.summary} empty="No customer has rated a consultation with this expert yet." />
              {fb.recent.length ? (
                <div className="mt-6">
                  <h3 className="mb-3 text-[15px] font-semibold">Latest</h3>
                  <FeedbackComments items={fb.recent} />
                </div>
              ) : null}
            </Panel>
          ) : null}
        </div>

        <div className="space-y-6">
          {e.practice || e.offerFlow ? <PracticePanel expert={e} offer={commercials?.offer} today={d.today} /> : null}
          <Panel>
            <PanelHeader title="Commercials" aside={commercials ? (own ? (commercials.proposedAt ? "Proposed by the expert" : "Changed for this expert") : "FUYL standard") : undefined} />
            <p className="mb-4 text-[15px]">
              {e.code ? (
                <>
                  Code <span className="font-mono font-semibold">{e.code}</span>
                </>
              ) : e.proposedCode ? (
                <>
                  Proposed code <span className="font-mono font-semibold">{e.proposedCode}</span>
                  <span className="text-muted-foreground"> (made from their profile; becomes live at approval)</span>
                </>
              ) : (
                <span className="text-muted-foreground">Their code is made once they save their profile.</span>
              )}
            </p>
            {own && commercials?.proposedAt && !approved ? (
              <div className="mb-4 rounded-xl border border-line bg-dusk p-4 text-[15px] text-dusk-ink">
                <p className="font-semibold">
                  {commercials.offer ? `Changes the expert suggested on ${dayMonthLong(commercials.proposedAt)} (their offer was ${inr(commercials.offer.rate)} a box)` : `Proposed by the expert on ${dayMonthLong(commercials.proposedAt)}`}
                  {standard && !commercials.offer ? ` (from ${standard.name})` : ""}
                </p>
                {changes.length ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1">Same as the standard terms.</p>
                )}
                <p className="mt-2 text-sm">Approving puts them on these terms. To ask for different terms, use Request changes with a note.</p>
              </div>
            ) : null}
            {own && commercials?.adjustedAt && !commercials.proposedAt && !approved ? (
              <div className="mb-4 rounded-xl border border-line bg-dusk p-4 text-[15px] text-dusk-ink">
                <p className="font-semibold">Changed by FUYL on {dayMonthLong(commercials.adjustedAt)}</p>
                {changes.length ? (
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-2 text-sm">{e.agreementVersion ? "They've accepted these terms." : "Waiting for the expert to check and accept these terms."}</p>
              </div>
            ) : null}
            {agreedOther ? (
              <p className="mb-4 rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink">
                These commercials changed after the expert accepted the agreement (they agreed to version {lastAcceptance?.planVersion ?? 1}). Use Request changes so they can accept the current terms.
              </p>
            ) : null}
            {commercials ? <Commercials plan={commercials} code={e.code ?? e.proposedCode} /> : <p className="text-muted-foreground">No standard commercials yet. Set them up in Commission plans.</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {!canChangeCommercials ? (
                <p className="text-sm text-muted-foreground">Locked since they were approved and agreed. Only a super admin can change them.</p>
              ) : commercials ? (
                <ExpertCommercialsForm expertId={e.id} name={e.fullName} plan={commercials} open={!approved} submitted={["under_review", "changes_requested"].includes(e.status)} />
              ) : null}
              {approved && canChangeCommercials ? <span className="text-sm text-ember-ink">They&apos;re approved: changes apply to new orders and are logged.</span> : null}
            </div>
          </Panel>
          {e.code ? (
            <>
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Orders · 30 days" value={stats.orders} sub={inr(stats.revenue)} />
                <Stat label="Commission · 30 days" value={inr(stats.commission)} />
                <Stat label="Leads · 30 days" value={stats.assigned} sub={`${stats.completed} completed, ${stats.noShow} no-show`} />
                <Stat label="Converted" value={stats.completed ? `${Math.round((stats.converted / stats.completed) * 100)}%` : "—"} sub={`${stats.converted} of ${stats.completed} completed`} />
              </div>
              <Panel>
                <PanelHeader title="Codes" />
                {d.plan?.terms?.trim() ? (
                  <p className={d.termsPending ? "mb-4 rounded-xl bg-ember-wash p-3 text-[15px] text-ember-ink" : "mb-4 text-[15px] text-muted-foreground"}>
                    {d.termsPending
                      ? `Hasn't accepted the ${d.plan.name} plan terms (version ${d.plan.termsVersion ?? 1}) yet. Payouts wait until they do.`
                      : `Accepted the ${d.plan.name} plan terms (version ${e.planTerms?.termsVersion ?? 1})${e.planTerms?.acceptedAt ? ` on ${dayMonthLong(e.planTerms.acceptedAt)}` : ""}.`}
                  </p>
                ) : null}
                <PlanAndCodes expert={e} sync={d.codeSync} shopify={d.shopify} />
                <p className="mt-4 text-sm text-muted-foreground">
                  Link: {shareLink(e.code, e.refSlug ?? "").replace(/^https?:\/\//, "")} · {stats.content} approved content items ·{" "}
                  <Link href={`/admin/orders?expert=${e.id}`} className="text-pine hover:underline">
                    their orders
                  </Link>
                </p>
              </Panel>
            </>
          ) : null}

          <Panel>
            <PanelHeader title="Agreement" aside={d.latestAgreement ? `Current: ${d.latestAgreement}` : undefined} />
            {ownWording ? (
              <div className="mb-4 space-y-2">
                <p className="text-[15px] font-semibold">
                  {e.code ? "Their own wording of the text" : "They proposed their own wording of the text"}
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    (based on {ownWording.basedOn}, edited {dayMonthLong(ownWording.editedAt)})
                  </span>
                </p>
                <TextDiffView before={d.agreementBase ?? ""} after={ownWording.body} />
                {!e.code ? <p className="text-sm text-muted-foreground">Approving agrees to this wording. The key clauses are FUYL&apos;s. To ask for different wording, use Request changes with a note.</p> : null}
              </div>
            ) : null}
            {d.acceptances.length ? (
              <ul className="space-y-3 text-[15px]">
                {d.acceptances.map((a) => (
                  <li key={a.id} className="rounded-xl bg-muted/60 p-3">
                    <span className="font-semibold">{a.version}</span> accepted by {a.name} on {dayMonthLong(a.acceptedAt)}
                    <span className="block text-sm text-muted-foreground">
                      IP {a.ip ?? "—"} · {a.clauses.length} clauses · {a.userAgent?.slice(0, 60) ?? ""}
                    </span>
                    {a.comments?.length || a.note ? (
                      <dl className="mt-3 space-y-2 border-t border-line pt-3">
                        {(a.comments ?? []).map((c) => (
                          <div key={c.clauseId}>
                            <dt className="text-sm text-muted-foreground">On: {c.label}</dt>
                            <dd className="whitespace-pre-line">{c.text}</dd>
                          </div>
                        ))}
                        {a.note ? (
                          <div>
                            <dt className="text-sm text-muted-foreground">Overall comment</dt>
                            <dd className="whitespace-pre-line">{a.note}</dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{e.agreementVersion ? `Accepted ${e.agreementVersion} (before records were kept).` : "Not accepted yet."}</p>
            )}
            {e.agreementVersion && d.latestAgreement && e.agreementVersion !== d.latestAgreement ? (
              <p className="mt-3 text-sm text-ember-ink">Hasn&apos;t accepted {d.latestAgreement}: payouts are on hold.</p>
            ) : null}
          </Panel>

          <Panel>
            <PanelHeader title="Payout details" />
            {d.payout ? <PayoutSummaryView payout={d.payout} /> : <p className="text-muted-foreground">Not added yet.</p>}
          </Panel>

          {d.payouts.length ? (
            <Panel>
              <PanelHeader title="Payouts" />
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line">
                    <th className={th}>Month</th>
                    <th className={`${th} text-right`}>Net</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.payouts.map((p) => (
                    <tr key={p.id}>
                      <td className={td}>
                        <Link href={`/admin/payouts/statement/${p.id}`} className="text-pine hover:underline">
                          {monthYear(`${p.period}-01T12:00:00+05:30`)}
                        </Link>
                      </td>
                      <td className={`${td} text-right tabular`}>{inr(p.net)}</td>
                      <td className={td}>{PAYOUT_LABEL[p.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
