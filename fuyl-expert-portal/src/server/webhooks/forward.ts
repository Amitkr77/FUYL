import "server-only";

/**
 * Pass a Meta webhook on to another FUYL app on the same Meta account (the
 * assessment). The raw body and Meta's X-Hub-Signature-256 header go unchanged,
 * so the receiver checks the signature with the same app secret. Best effort:
 * a failure is logged, never retried, and never affects the portal's answer to Meta.
 */
export async function forwardWhatsAppWebhook(url: string, raw: string, signature: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": signature, "user-agent": "FUYL-Expert-Portal-Webhook-Forwarder/1.0" },
      body: raw,
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.warn(`[webhook:whatsapp] forward to ${new URL(url).host} answered ${res.status}`);
    return res.ok;
  } catch (err) {
    console.warn("[webhook:whatsapp] forward failed:", err instanceof Error ? err.message : err);
    return false;
  }
}
