"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The referral link without "https://", for display. */

export function shareText(code: string, url: string) {
  return `I recommend FUYL Complete+ to my customers. Order here and my code ${code} is applied for your discount: ${url}\n\n(I'm a paid FUYL expert partner.)`;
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
  url,
  children = "Share on WhatsApp",
  className,
  ...props
}: Props & { code: string; url: string }) {
  return (
    <Button
      type="button"
      size="xl"
      className={cn(className)}
      onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareText(code, url))}`, "_blank", "noopener")}
      {...props}
    >
      {children}
    </Button>
  );
}

export function ShareLinkButton({ code, url, ...props }: Props & { code: string; url: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="xl"
      onClick={async () => {
        if (navigator.share) {
          try {
            await navigator.share({ title: "FUYL Complete+", text: shareText(code, url), url });
          } catch (err) {
            // The person closed the share sheet: do nothing. Anything else: copy instead.
            if (err instanceof DOMException && err.name === "AbortError") return;
            copy(url, "Link");
          }
          return;
        }
        copy(url, "Link");
      }}
      {...props}
    >
      Share my link
    </Button>
  );
}
