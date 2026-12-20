import { describe, expect, it } from "vitest";
import { parseBounce } from "@/std/bounces";

const at = new Date("2026-12-20T10:00:00Z");

/** Shape of a Gmail "Delivery Status Notification (Failure)" (trimmed). */
const gmailFailure = [
  "From: Mail Delivery Subsystem <mailer-daemon@googlemail.com>",
  "Subject: Delivery Status Notification (Failure)",
  "Content-Type: multipart/report; report-type=delivery-status; boundary=\"b1\"",
  "",
  "--b1",
  "Content-Type: text/plain",
  "",
  "Address not found",
  "",
  "--b1",
  "Content-Type: message/delivery-status",
  "",
  "Reporting-MTA: dns; googlemail.com",
  "",
  "Final-Recipient: rfc822; No.Such.User@Example.com",
  "Action: failed",
  "Status: 5.1.1",
  "Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does",
  " not exist. Please try 550-5.1.1 double-checking the recipient's email address",
  " https://support.google.com/mail/?p=NoSuchUser abc123",
  "",
  "--b1",
  "Content-Type: text/rfc822-headers",
  "",
  "Message-ID: <a1b2c3@fuyl.in>",
  "Subject: Your FUYL Wellness Report",
  "",
  "--b1--",
].join("\r\n");

describe("parseBounce", () => {
  it("reads recipient, status, Message-ID and a clean reason from a Gmail failure notice", () => {
    const b = parseBounce(gmailFailure, at)!;
    expect(b.recipient).toBe("no.such.user@example.com");
    expect(b.status).toBe("5.1.1");
    expect(b.messageId).toBe("<a1b2c3@fuyl.in>");
    expect(b.reason).toBe("The email account that you tried to reach does not exist. Please try double-checking the recipient's email address");
    expect(b.at).toBe(at);
  });

  it("skips 'delayed' warnings: Gmail is still retrying", () => {
    const delayed = gmailFailure.replace("Action: failed", "Action: delayed").replace("Status: 5.1.1", "Status: 4.4.1");
    expect(parseBounce(delayed, at)).toBeNull();
  });

  it("ignores mail that isn't a delivery report", () => {
    expect(parseBounce("From: someone@example.com\r\nSubject: hello\r\n\r\nHi there", at)).toBeNull();
  });
});
