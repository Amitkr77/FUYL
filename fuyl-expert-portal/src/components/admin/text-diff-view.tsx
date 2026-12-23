import { changedHunks, diffLines } from "@/lib/text-diff";
import { cn } from "@/lib/utils";

/** What an expert changed in a text: removed lines struck through, added lines highlighted, unchanged context around them. */
export function TextDiffView({ before, after }: { before: string; after: string }) {
  const hunks = changedHunks(diffLines(before, after), 1);
  if (!hunks.length) return <p className="text-muted-foreground">Same as FUYL&apos;s wording.</p>;
  return (
    <div className="max-h-96 overflow-y-auto rounded-xl border border-line bg-white/70 text-[14px] leading-relaxed" aria-label="Changes to the agreement text">
      {hunks.map((l, i) =>
        l === null ? (
          <p key={i} className="border-y border-line bg-muted/50 px-4 py-1 text-center text-muted-foreground">
            …
          </p>
        ) : (
          <p
            key={i}
            className={cn(
              "min-h-6 px-4 py-0.5 whitespace-pre-wrap",
              l.kind === "added" && "bg-mint text-mint-ink",
              l.kind === "removed" && "bg-rose text-rose-ink line-through",
              l.kind === "same" && "text-muted-foreground",
            )}
          >
            <span className="sr-only">{l.kind === "added" ? "Added: " : l.kind === "removed" ? "Removed: " : ""}</span>
            {l.text || " "}
          </p>
        ),
      )}
    </div>
  );
}
