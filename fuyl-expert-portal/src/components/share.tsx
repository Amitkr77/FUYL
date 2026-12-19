"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const REF_BASE = "fuyl.in/?ref=";

export function shareText(code: string, slug: string) {
  return `I recommend FUYL Complete+ to my clients. Use my code ${code} for a discount, or order here: https://${REF_BASE}${slug}\n\n(I'm a paid FUYL expert partner.)`;
}

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it manually.");
  }
}

type Props = Omit<React.ComponentProps<typeof Button>, "onClick">;

export function CopyButton({ text, label = "Copied", children = "Copy", ...props }: Props & { text: string; label?: string }) {
  return (
    <Button type="button" variant="outline" size="xl" onClick={() => copy(text, label)} {...props}>
      {children}
    </Button>
  );
}

export function WhatsAppShareButton({
  code,
  slug,
  children = "Share on WhatsApp",
  className,
  ...props
}: Props & { code: string; slug: string }) {
  return (
    <Button
      type="button"
      size="xl"
      className={cn(className)}
      onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText(code, slug))}`, "_blank", "noopener")}
      {...props}
    >
      {children}
    </Button>
  );
}

export function ShareLinkButton({ code, slug, ...props }: Props & { code: string; slug: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="xl"
      onClick={async () => {
        const url = `https://${REF_BASE}${slug}`;
        if (navigator.share) {
          try {
            await navigator.share({ title: "FUYL Complete+", text: shareText(code, slug), url });
            return;
          } catch {
            /* cancelled: fall through to copy */
          }
        }
        copy(url, "Link");
      }}
      {...props}
    >
      Share my link
    </Button>
  );
}
