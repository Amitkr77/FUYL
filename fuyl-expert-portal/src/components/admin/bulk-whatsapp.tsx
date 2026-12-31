"use client";

import { CheckCircle2, FileUp, Loader2, Send, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useSafeTransition } from "@/components/use-action";
import { cleanParam, cleanPhone, fillBody, guessColumns, MAX_RECIPIENTS, parseCsv, type BulkTemplate } from "@/lib/broadcast";
import { cn } from "@/lib/utils";
import { cancelBulkSend, createBulkSend, sendBulkBatch, sendBulkTest } from "@/server/broadcast-actions";

type Source = { kind: "column"; column: number } | { kind: "text"; text: string };

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="glass rounded-[20px] p-5 sm:p-6" aria-labelledby={`bulk-step-${n}`}>
      <h2 id={`bulk-step-${n}`} className="mb-4 flex items-center gap-3 text-[19px] font-semibold">
        <span className={cn("grid size-8 place-items-center rounded-full text-[14px]", done ? "bg-mint text-mint-ink" : "bg-forest text-white")}>{done ? "✓" : n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What the person sees on their phone. */
function Bubble({ template, vars }: { template: BulkTemplate; vars: string[] }) {
  return (
    <div className="max-w-sm rounded-2xl rounded-tl-sm bg-white p-4 text-[15px] shadow-sm ring-1 ring-line">
      <p className="whitespace-pre-line">{fillBody(template.body, vars)}</p>
      {template.footer ? <p className="mt-2 text-[13px] text-muted-foreground">{template.footer}</p> : null}
      {template.buttons.length ? (
        <div className="mt-3 divide-y divide-line border-t border-line">
          {template.buttons.map((b) => (
            <p key={b} className="py-2 text-center text-[15px] font-medium text-[#0a7cff]">
              {b}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function BulkComposer({ templates, templatesError }: { templates: BulkTemplate[]; templatesError?: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string>();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [phoneCol, setPhoneCol] = useState(-1);
  const [nameCol, setNameCol] = useState(-1);
  const [templateKey, setTemplateKey] = useState<string>();
  const [sources, setSources] = useState<Source[]>([]);
  const [preview, setPreview] = useState(0);
  const [name, setName] = useState("");
  const [testPhone, setTestPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [pending, start] = useSafeTransition();

  const template = templates.find((t) => `${t.name}:${t.language}` === templateKey);

  const read = async (f: File) => {
    if (f.size > 5 * 1024 * 1024) return void toast.error("That file is over 5 MB. Split the list into smaller files.");
    const bytes = new Uint8Array(await f.slice(0, 1024).arrayBuffer());
    const isXlsx = bytes[0] === 0x50 && bytes[1] === 0x4b; // .xlsx files are zip archives
    const isOldExcel = bytes[0] === 0xd0 && bytes[1] === 0xcf; // .xls (Excel 97-2003)
    if (isOldExcel) return void toast.error("That's an old Excel file (.xls). In Excel, choose File → Save As → Excel Workbook (.xlsx) or CSV, then upload that.");
    let h: string[];
    let r: string[][];
    if (isXlsx) {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/admin/broadcasts/read", { method: "POST", body: fd }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { headers?: string[]; rows?: string[][]; error?: string } | null;
      if (!res?.ok || !body?.headers) return void toast.error(body?.error ?? "Couldn't read that file. Try again.");
      h = body.headers;
      r = body.rows ?? [];
    } else {
      if (bytes.includes(0)) return void toast.error("That isn't a CSV or Excel file. Upload a .csv or .xlsx file.");
      ({ headers: h, rows: r } = parseCsv(await f.text()));
    }
    if (!h.length || !r.length) return void toast.error("That file has no rows. Use a header row (name, phone…), then one person a row.");
    const g = guessColumns(h);
    setFile(f.name);
    setHeaders(h);
    setRows(r);
    setPhoneCol(g.phone);
    setNameCol(g.name);
  };

  // Recipients: cleaned numbers, first copy of each number only.
  const list = useMemo(() => {
    const seen = new Set<string>();
    const ok: { phone: string; row: string[] }[] = [];
    const invalid: string[][] = [];
    let duplicate = 0;
    if (phoneCol < 0) return { ok, invalid, duplicate };
    for (const r of rows) {
      const p = cleanPhone(r[phoneCol] ?? "");
      if (!p) invalid.push(r);
      else if (seen.has(p)) duplicate++;
      else {
        seen.add(p);
        ok.push({ phone: p, row: r });
      }
    }
    return { ok, invalid, duplicate };
  }, [rows, phoneCol]);

  // Picking a template: its first blank defaults to the name column, the rest to typed text.
  const choose = (key: string) => {
    const t = templates.find((x) => `${x.name}:${x.language}` === key);
    if (!t) return;
    setTemplateKey(key);
    setSources(Array.from({ length: t.params }, (_, i) => (i === 0 && nameCol >= 0 ? { kind: "column", column: nameCol } : { kind: "text", text: "" })));
    setName(`${t.name.replace(/_/g, " ")}, ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`);
    setPreview(0);
  };

  const varsFor = (row: string[]) => sources.map((s) => cleanParam(s.kind === "text" ? s.text : (row[s.column] ?? "")));
  const ready = list.ok.filter((r) => varsFor(r.row).every(Boolean));
  const blankRows = list.ok.length - ready.length;
  const sample = ready[preview] ?? list.ok[preview];
  const allFilled = template && sources.length === template.params && sources.every((s) => (s.kind === "text" ? cleanParam(s.text) : true));
  const over = ready.length > MAX_RECIPIENTS;

  const sendTest = () =>
    start(async () => {
      if (!template || !sample) return;
      const r = await sendBulkTest({ templateName: template.name, language: template.language, phone: testPhone, vars: varsFor(sample.row) });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Test sent");
    });

  const send = () =>
    start(async () => {
      if (!template) return;
      if (!window.confirm(`Send "${template.name}" on WhatsApp to ${ready.length.toLocaleString("en-IN")} people now?`)) return;
      const r = await createBulkSend({
        name,
        templateName: template.name,
        language: template.language,
        params: sources.map((s) => (s.kind === "text" ? { kind: "text" as const, text: s.text } : { kind: "column" as const })),
        rows: ready.map((r) => ({ phone: r.phone, name: nameCol >= 0 ? r.row[nameCol] : undefined, values: sources.map((s) => (s.kind === "column" ? (r.row[s.column] ?? "") : "")) })),
        leftOut: { invalid: list.invalid.length, duplicate: list.duplicate },
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(r.message ?? "Sending");
      router.push(`/admin/broadcasts/${r.id}`);
    });

  const selectCls = "h-11 w-full rounded-xl border border-line bg-white px-3 text-[15px]";

  return (
    <div className="grid gap-6 [&>*]:min-w-0">
      <Step n={1} title="Upload your list" done={list.ok.length > 0}>
        <p className="mb-4 text-[14px] text-muted-foreground">
          Not sure how to lay out the file?{" "}
          <a href="/api/admin/broadcasts/sample" className="font-medium text-pine underline underline-offset-4">
            Download a sample Excel file
          </a>
          , fill it in and upload it here.
        </p>
        <input ref={fileRef} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" aria-label="CSV file" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
        {!file ? (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) read(f);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line bg-white/60 px-6 py-10 text-center hover:border-sage"
          >
            <FileUp className="size-8 text-pine" aria-hidden />
            <span className="text-[17px] font-semibold">Choose an Excel or CSV file, or drop it here</span>
            <span className="text-[14px] text-muted-foreground">A header row, then one person a row: name, phone, email… Excel (.xlsx) and CSV both work.</span>
          </button>
        ) : (
          <div className="space-y-4">
            <p className="text-[15px]">
              <span className="font-semibold">{file}</span>: {rows.length.toLocaleString("en-IN")} rows.{" "}
              <button type="button" onClick={() => fileRef.current?.click()} className="font-medium text-pine hover:underline">
                Choose another file
              </button>
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="text-[14px] font-semibold">Phone number column</span>
                <select className={selectCls} value={phoneCol} onChange={(e) => setPhoneCol(Number(e.target.value))}>
                  <option value={-1}>Choose…</option>
                  {headers.map((h, i) => (
                    <option key={h + i} value={i}>{h}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="text-[14px] font-semibold">Name column</span>
                <select className={selectCls} value={nameCol} onChange={(e) => setNameCol(Number(e.target.value))}>
                  <option value={-1}>No name column</option>
                  {headers.map((h, i) => (
                    <option key={h + i} value={i}>{h}</option>
                  ))}
                </select>
              </label>
            </div>
            {phoneCol >= 0 ? (
              <div className="flex flex-wrap gap-3 text-[15px]" data-testid="list-summary">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-mint-ink">
                  <CheckCircle2 className="size-4" aria-hidden /> {list.ok.length.toLocaleString("en-IN")} numbers ready
                </span>
                {list.invalid.length ? <span className="rounded-full bg-rose px-3 py-1 text-rose-ink">{list.invalid.length} invalid, left out</span> : null}
                {list.duplicate ? <span className="rounded-full bg-sand px-3 py-1">{list.duplicate} repeated, sent once</span> : null}
              </div>
            ) : null}
            {list.invalid.length ? (
              <details className="text-[14px]">
                <summary className="cursor-pointer font-medium text-pine">See the invalid numbers</summary>
                <ul className="mt-2 space-y-1 text-muted-foreground">
                  {list.invalid.slice(0, 20).map((r, i) => (
                    <li key={i}>
                      {nameCol >= 0 ? `${r[nameCol] || "(no name)"}: ` : ""}
                      {r[phoneCol] || "(empty)"}
                    </li>
                  ))}
                  {list.invalid.length > 20 ? <li>and {list.invalid.length - 20} more</li> : null}
                </ul>
              </details>
            ) : null}
            <p className="text-[13px] text-muted-foreground">10-digit Indian mobiles get +91 automatically. Other countries need their code, like +44. People who replied STOP to FUYL are left out when you send.</p>
          </div>
        )}
      </Step>

      <Step n={2} title="Choose a template" done={Boolean(template)}>
        {templatesError ? (
          <p className="rounded-xl bg-rose p-4 text-[15px] text-rose-ink">Couldn&apos;t load templates from WhatsApp: {templatesError}</p>
        ) : !templates.length ? (
          <p className="text-[15px] text-muted-foreground">No approved templates yet. New templates appear here once Meta approves them.</p>
        ) : (
          <div role="radiogroup" aria-label="Template" className="grid gap-3 md:grid-cols-2">
            {templates.map((t) => {
              const key = `${t.name}:${t.language}`;
              const on = key === templateKey;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => choose(key)}
                  className={cn("rounded-2xl border p-4 text-left transition-colors", on ? "border-forest bg-mint/50" : "border-line bg-white/70 hover:border-sage")}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[14px] font-semibold break-all">{t.name}</span>
                    <span className="rounded-full bg-sand px-2 py-0.5 text-[12px]">{t.category === "MARKETING" ? "Marketing" : "Utility"}</span>
                  </span>
                  <span className="mt-2 line-clamp-3 block text-[14px] text-muted-foreground">{t.body}</span>
                </button>
              );
            })}
          </div>
        )}
      </Step>

      {template ? (
        <Step n={3} title="Fill in the blanks and check the message" done={Boolean(allFilled)}>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <div className="space-y-4">
              {!template.params ? <p className="text-[15px] text-muted-foreground">This template has no blanks: everyone gets the same message.</p> : null}
              {sources.map((s, i) => (
                <div key={i} className="space-y-2 rounded-2xl bg-white/70 p-4 ring-1 ring-line">
                  <label className="block text-[15px] font-semibold" htmlFor={`src-${i}`}>
                    {`{{${i + 1}}}`}
                  </label>
                  <select
                    id={`src-${i}`}
                    className={selectCls}
                    value={s.kind === "text" ? "text" : String(s.column)}
                    onChange={(e) => setSources((all) => all.map((x, j) => (j !== i ? x : e.target.value === "text" ? { kind: "text", text: "" } : { kind: "column", column: Number(e.target.value) })))}
                  >
                    {headers.map((h, c) => (
                      <option key={h + c} value={c}>
                        Column: {h}
                      </option>
                    ))}
                    <option value="text">The same text for everyone</option>
                  </select>
                  {s.kind === "text" ? (
                    <Textarea
                      aria-label={`Text for {{${i + 1}}}`}
                      value={s.text}
                      maxLength={1000}
                      rows={2}
                      onChange={(e) => setSources((all) => all.map((x, j) => (j === i ? { kind: "text", text: e.target.value } : x)))}
                      placeholder="Type what goes here"
                      className="rounded-xl bg-white text-[15px]"
                    />
                  ) : null}
                </div>
              ))}
              {blankRows ? (
                <p className="flex items-start gap-2 rounded-xl bg-ember-wash p-3 text-[14px] text-ember-ink">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {blankRows} {blankRows === 1 ? "person has" : "people have"} an empty value for a blank and will be left out.
                </p>
              ) : null}
            </div>
            <div className="space-y-3">
              <p className="text-[14px] font-semibold">
                Preview{sample && nameCol >= 0 ? ` for ${sample.row[nameCol] || sample.phone}` : ""}
              </p>
              <div className="rounded-2xl bg-[#e7ded3] p-4" data-testid="bulk-preview">
                <Bubble template={template} vars={sample ? varsFor(sample.row) : []} />
              </div>
              {ready.length > 1 ? (
                <div className="flex gap-3 text-[14px]">
                  <button type="button" disabled={preview === 0} onClick={() => setPreview((p) => p - 1)} className="font-medium text-pine disabled:opacity-40">
                    Previous person
                  </button>
                  <button type="button" disabled={preview >= Math.min(ready.length, 20) - 1} onClick={() => setPreview((p) => p + 1)} className="font-medium text-pine disabled:opacity-40">
                    Next person
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </Step>
      ) : null}

      {template ? (
        <Step n={4} title="Test, then send">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-[15px] font-semibold">Send yourself a test first</p>
              <p className="text-[14px] text-muted-foreground">It uses the first person&apos;s details, so you see exactly what they&apos;ll get.</p>
              <div className="flex gap-2">
                <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="Your mobile number" inputMode="tel" aria-label="Test number" className="h-11 rounded-xl bg-white" />
                <Button variant="outline" className="h-11 rounded-xl" disabled={pending || !allFilled || !sample || !testPhone} onClick={sendTest}>
                  Send test
                </Button>
              </div>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-[15px] font-semibold">Name this send</span>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="h-11 rounded-xl bg-white" />
              </label>
              <label className="flex items-start gap-3 text-[14px]">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-4" />
                <span>Everyone on this list agreed to hear from FUYL on WhatsApp. (Messaging people who didn&apos;t can get FUYL&apos;s number blocked.)</span>
              </label>
              {over ? <p className="text-[14px] text-rose-ink">Up to {MAX_RECIPIENTS.toLocaleString("en-IN")} people per send. Split the list.</p> : null}
              <Button size="xl" className="h-12 w-full rounded-xl" disabled={pending || !allFilled || !ready.length || !consent || over} onClick={send}>
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                Send to {ready.length.toLocaleString("en-IN")} {ready.length === 1 ? "person" : "people"}
              </Button>
              <p className="text-[13px] text-muted-foreground">Meta charges per message. New WhatsApp numbers can reach about 1,000 different people a day; the limit grows as you send.</p>
            </div>
          </div>
        </Step>
      ) : null}
    </div>
  );
}

/** Keeps sending while the page is open; shows Stop while there's anyone left. */
export function BulkSender({ id, sending, waiting }: { id: string; sending: boolean; waiting: number }) {
  const router = useRouter();
  const [pending, start] = useSafeTransition();
  const [running, setRunning] = useState(sending && waiting > 0);
  const stop = useRef(false);

  useEffect(() => {
    if (!running) return;
    stop.current = false;
    let alive = true;
    (async () => {
      while (alive && !stop.current) {
        const r = await sendBulkBatch(id);
        router.refresh();
        if (!r.ok) {
          toast.error(r.error);
          break;
        }
        if (!r.remaining || r.sent + r.failed === 0) break;
      }
      if (alive) setRunning(false);
    })();
    return () => {
      alive = false;
    };
  }, [id, running, router]);

  if (!sending) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {running ? (
        <p className="inline-flex items-center gap-2 text-[15px] text-pine">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Sending… keep this page open to finish faster.
        </p>
      ) : waiting ? (
        <Button variant="outline" className="rounded-xl" onClick={() => setRunning(true)}>
          Carry on sending
        </Button>
      ) : null}
      {waiting ? (
        <Button
          variant="outline"
          className="rounded-xl text-rose-ink"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (!window.confirm(`Stop? The ${waiting.toLocaleString("en-IN")} people not sent to yet won't get it.`)) return;
              stop.current = true;
              const r = await cancelBulkSend(id);
              if (!r.ok) return void toast.error(r.error);
              toast.success(r.message ?? "Stopped");
              setRunning(false);
              router.refresh();
            })
          }
        >
          Stop sending
        </Button>
      ) : null}
    </div>
  );
}
