import "server-only";
import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import type { Report } from "../report";
import { StdReportPdf } from "./StdReportPdf";

/** The report as a PDF (same data as the screen). */
export async function renderReportPdf(report: Report, opts: { shopUrl: string; consultUrl: string }): Promise<Buffer> {
  return renderToBuffer(createElement(StdReportPdf, { report, shopUrl: opts.shopUrl, consultUrl: opts.consultUrl }) as Parameters<typeof renderToBuffer>[0]);
}
