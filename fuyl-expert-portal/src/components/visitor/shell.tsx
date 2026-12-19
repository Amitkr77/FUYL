/** The plain FUYL page frame visitors see (booking links, feedback). */
export function VisitorShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/70 bg-white/45 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 py-6">
          <span className="text-[30px] leading-none font-semibold tracking-[0.18em]">FUYL</span>
          <a href="https://fuyl.in" className="text-[17px] font-medium underline underline-offset-4">
            Shop Complete+
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-5 py-8">{children}</main>
    </div>
  );
}
