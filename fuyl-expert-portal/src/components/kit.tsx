import { cn } from "@/lib/utils";

export function Logo({ tagline = "Expert portal", inline = false, className }: { tagline?: string; inline?: boolean; className?: string }) {
  return (
    <div className={cn(inline ? "flex items-baseline gap-4" : "flex flex-col gap-1", className)}>
      <span className="text-[26px] leading-none font-bold tracking-[0.16em]">FUYL</span>
      {tagline ? <span className="text-[13px] font-medium opacity-60">{tagline}</span> : null}
    </div>
  );
}

const TONES = {
  pending: "bg-ember-soft text-ember-ink",
  approved: "bg-mint text-mint-ink",
  confirmed: "bg-mint text-mint-ink",
  ordered: "bg-mint text-mint-ink",
  solid: "bg-forest text-white",
  danger: "bg-rose text-rose-ink",
  info: "bg-dusk text-dusk-ink",
  neutral: "bg-white/60 text-muted-foreground ring-1 ring-line",
} as const;

export type Tone = keyof typeof TONES;

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-7 items-center rounded-full px-3 text-[13px] font-medium whitespace-nowrap", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Panel({ className, children, ...props }: React.ComponentProps<"section">) {
  return (
    <section className={cn("glass min-w-0 rounded-[20px] p-5 sm:p-7", className)} {...props}>
      {children}
    </section>
  );
}

export function PanelHeader({ title, aside, className }: { title: React.ReactNode; aside?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-5 flex items-center justify-between gap-4", className)}>
      <h2 className="text-[18px] font-semibold tracking-tight sm:text-[19px]">{title}</h2>
      {aside ? <div className="shrink-0 text-sm text-muted-foreground">{aside}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  dark = false,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  sub?: React.ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-[20px] p-5 sm:p-6",
        dark ? "glass-dark text-white" : "glass",
        className,
      )}
    >
      <p className={cn("text-[14px]", dark ? "text-white/70" : "text-muted-foreground")}>{label}</p>
      <p className="mt-3 text-[32px] leading-none font-semibold tracking-[-0.02em] tabular sm:text-[36px]">{value}</p>
      {sub ? <p className={cn("mt-3 text-[13px]", dark ? "text-[#f6c9a8]" : "text-pine")}>{sub}</p> : null}
    </div>
  );
}

export function PageHeader({ eyebrow, title, actions }: { eyebrow?: React.ReactNode; title: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-8 lg:flex-row lg:items-end lg:justify-between">
      <div>
        {eyebrow ? <p className="max-w-[72ch] text-[15px] text-muted-foreground">{eyebrow}</p> : null}
        <h1 className="mt-1.5 text-[28px] leading-tight font-semibold tracking-[-0.025em] sm:text-[34px]">{title}</h1>
      </div>
      {actions ? <div className="flex flex-wrap items-end gap-3">{actions}</div> : null}
    </header>
  );
}

export function SampleNote({ children = "Sample data shown for design review." }: { children?: React.ReactNode }) {
  return <p className="mt-8 text-sm text-muted-foreground">{children}</p>;
}

/** Table cell helpers styled like the designs. */
export const th = "px-4 pb-3 text-left text-[13px] font-medium text-muted-foreground";
export const td = "px-4 py-3.5 text-[15px]";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-[20px] bg-white/40", className)} />;
}

export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Skeleton className="mb-3 h-5 w-48" />
      <Skeleton className="mb-8 h-10 w-80" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}
