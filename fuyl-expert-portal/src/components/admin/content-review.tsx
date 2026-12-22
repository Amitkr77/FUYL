"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import type { ContentStatus } from "@/lib/domain/types";
import { CLAIMS_CHECKLIST } from "@/lib/content";
import { reviewContent } from "@/server/admin-actions";

/** Review controls for one content item: claims checklist, comment, and the next step for its status. */
export function ContentReview({ id, status, checklist }: { id: string; status: ContentStatus; checklist?: string[] }) {
  const [ticked, setTicked] = useState<string[]>(checklist ?? []);
  const [comment, setComment] = useState("");
  const [where, setWhere] = useState("");
  const { pending, run } = useAction();
  const go = (action: Parameters<typeof reviewContent>[1]) => run(() => reviewContent(id, action, { comment, checklist: ticked, where }), () => setComment(""));
  const reviewing = status === "submitted" || status === "in_review";
  const allTicked = ticked.length === CLAIMS_CHECKLIST.length;

  return (
    <div className="space-y-4">
      {reviewing ? (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-[14px] font-semibold">Claims check</legend>
          {CLAIMS_CHECKLIST.map((c) => (
            <label key={c.id} className="flex items-start gap-3 py-1.5 text-[15px]">
              <input
                type="checkbox"
                className="mt-1 size-4"
                checked={ticked.includes(c.id)}
                onChange={(e) => setTicked((t) => (e.target.checked ? [...t, c.id] : t.filter((x) => x !== c.id)))}
              />
              {c.label}
            </label>
          ))}
        </fieldset>
      ) : null}
      {/* The comment only goes anywhere with Approve or Ask for changes, so the box shows only when those buttons do. */}
      {reviewing || status === "approved" ? (
        <div className="space-y-2">
          <Label htmlFor={`c-${id}`}>Comment to the expert (required to ask for changes)</Label>
          <Textarea id={`c-${id}`} value={comment} onChange={(e) => setComment(e.target.value)} rows={2} className="bg-white/70" />
        </div>
      ) : null}
      {status === "approved" || status === "published" ? (
        <div className="space-y-2">
          <Label htmlFor={`w-${id}`}>Where it is published</Label>
          <Input id={`w-${id}`} value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Product page, Instagram post link, ad name" className="h-11 bg-white/70" />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {status === "submitted" ? (
          <Button size="sm" variant="outline" disabled={pending} onClick={() => go("start")}>
            Start review
          </Button>
        ) : null}
        {reviewing ? (
          <Button size="sm" disabled={pending || !allTicked} onClick={() => go("approve")} title={allTicked ? undefined : "Tick every claims check first"}>
            Approve
          </Button>
        ) : null}
        {reviewing || status === "approved" ? (
          <Button size="sm" variant="outline" disabled={pending || comment.trim().length < 5} onClick={() => go("changes")}>
            Ask for changes
          </Button>
        ) : null}
        {status === "approved" || status === "published" ? (
          <Button size="sm" disabled={pending || !where.trim()} onClick={() => go("publish")}>
            {status === "published" ? "Add another place" : "Mark published"}
          </Button>
        ) : null}
        {status !== "archived" ? (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => window.confirm("Archive this content?") && go("archive")}>
            Archive
          </Button>
        ) : null}
      </div>
    </div>
  );
}
