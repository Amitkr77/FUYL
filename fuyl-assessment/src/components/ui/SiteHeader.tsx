import Image from "next/image";
import Link from "next/link";

export function SiteHeader({ children, wide = false, flow = false }: { children?: React.ReactNode; wide?: boolean; /** Question pages: lines up with the question column + profile panel. */ flow?: boolean }) {
  const width = wide ? "max-w-[1400px] lg:px-8" : flow ? "max-w-4xl lg:max-w-6xl" : "max-w-5xl sm:px-6";
  return (
    <header className={`relative z-10 mx-auto flex w-full items-center justify-between px-4 pt-4 sm:pt-5 ${width}`}>
      <Link href="/" aria-label="FUYL assessment home" className="rounded-lg">
        <Image src="/logo.webp" alt="FUYL" width={84} height={34} className="h-7 w-auto sm:h-8" priority />
      </Link>
      {children}
    </header>
  );
}
