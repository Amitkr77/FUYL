import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { Document, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";

/** A one-page sample report: the header example Meta reviews with the template, and the file in test messages. */
function SamplePdf() {
  const logo = { data: readFileSync(path.join(process.cwd(), "assets", "std", "logo.png")), format: "png" as const };
  return (
    <Document title="FUYL Wellness Report (sample)" author="FUYL">
      <Page size="A4" style={{ padding: 48, fontSize: 12, color: "#12291f" }}>
        <Image src={logo} style={{ width: 80, marginBottom: 32 }} />
        <Text style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>FUYL Wellness Report</Text>
        <Text style={{ color: "#5b6b62", marginBottom: 24 }}>Sample report</Text>
        <View style={{ backgroundColor: "#e7ebdf", borderRadius: 10, padding: 20 }}>
          <Text>Wellness Score</Text>
          <Text style={{ fontSize: 40, fontWeight: 700 }}>72 / 100</Text>
        </View>
        <Text style={{ marginTop: 24, color: "#5b6b62" }}>
          The real report covers the Wellness Score, six pillars, focus areas, habits, popular supplements and where FUYL Complete+ fits.
        </Text>
      </Page>
    </Document>
  );
}

export const SAMPLE_PDF_NAME = "FUYL-Wellness-Report-sample.pdf";

export async function renderSamplePdf(): Promise<Buffer> {
  return renderToBuffer(createElement(SamplePdf) as Parameters<typeof renderToBuffer>[0]);
}
