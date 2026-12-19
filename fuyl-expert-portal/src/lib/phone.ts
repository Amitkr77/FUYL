/** Indian mobile numbers, normalised to E.164 ("+919876543210"). */
export function toE164(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^\+?91(?=\d{10}$)/, "").replace(/^0(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

/** "+91 98XXX X2210" */
export function maskPhone(e164: string): string {
  const d = e164.replace(/^\+91/, "");
  return d.length === 10 ? `+91 ${d.slice(0, 2)}XXX X${d.slice(6)}` : "••••";
}
