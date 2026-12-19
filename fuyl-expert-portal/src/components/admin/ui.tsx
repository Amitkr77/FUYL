"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/server/actions";

type Variant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";

/** A button that runs a server action and toasts the result. */
export function ActButton({
  action,
  children,
  variant = "outline",
  size = "sm",
  confirm,
  className,
  disabled,
}: {
  action: () => Promise<ActionResult>;
  children: React.ReactNode;
  variant?: Variant;
  size?: "sm" | "default" | "lg";
  confirm?: string;
  className?: string;
  disabled?: boolean;
}) {
  const { pending, run } = useAction();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      disabled={pending || disabled}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        run(action);
      }}
    >
      {children}
    </Button>
  );
}

/** A button that opens a dialog asking for one value (a reason, a link, a UTR), then runs the action. */
export function AskButton({
  label,
  title,
  description,
  field,
  placeholder,
  multiline = false,
  optional = false,
  submitLabel = "Save",
  variant = "outline",
  size = "sm",
  initial = "",
  onSubmit,
  children,
}: {
  label: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  field: string;
  placeholder?: string;
  multiline?: boolean;
  optional?: boolean;
  submitLabel?: string;
  variant?: Variant;
  size?: "sm" | "default" | "lg";
  initial?: string;
  onSubmit: (value: string) => Promise<ActionResult>;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(initial);
  const { pending, run } = useAction();
  return (
    <>
      <Button type="button" variant={variant} size={size} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => onSubmit(value), () => {
                setOpen(false);
                setValue(initial);
              });
            }}
          >
            {children}
            <div className="space-y-2">
              <Label htmlFor={`ask-${field}`}>{field}</Label>
              {multiline ? (
                <Textarea id={`ask-${field}`} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} rows={4} className="bg-white/70" />
              ) : (
                <Input id={`ask-${field}`} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className="h-11 bg-white/70" />
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || (!optional && !value.trim())}>
                {submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function KV({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 py-2 text-[15px]">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0 break-words">{children || "—"}</dd>
    </div>
  );
}
