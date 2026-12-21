import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./env", () => ({ env: () => ({ CLOUDINARY_URL: "cloudinary://123456:abcd@fuyl-test" }) }));
const { cloudinaryCreds, sign, cloudUpload, cloudDownload, cloudDelete } = await import("./cloudinary");

afterEach(() => vi.unstubAllGlobals());

describe("Cloudinary", () => {
  it("reads CLOUDINARY_URL", () => {
    expect(cloudinaryCreds("cloudinary://123456:abcd@fuyl-test")).toEqual({ key: "123456", secret: "abcd", cloud: "fuyl-test" });
    expect(cloudinaryCreds("https://example.com")).toBeNull();
    expect(cloudinaryCreds("")).toBeNull();
  });

  it("signs like Cloudinary's documented example", () => {
    // From Cloudinary's "Generating authentication signatures" guide.
    expect(sign({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 }, "abcd")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });

  it("uploads documents privately as raw files and videos as video", async () => {
    const seen: { url: string; form: FormData }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { body: FormData }) => {
      seen.push({ url, form: init.body });
      return Response.json({ public_id: init.body.get("public_id") });
    });
    const doc = await cloudUpload(Buffer.from("%PDF-1.4"), "application/pdf", "fuyl-expert/documents/exp_1/abc");
    expect(doc).toEqual({ provider: "cloudinary", publicId: "fuyl-expert/documents/exp_1/abc", resourceType: "raw" });
    expect(seen[0].url).toBe("https://api.cloudinary.com/v1_1/fuyl-test/raw/upload");
    expect(seen[0].form.get("type")).toBe("authenticated");
    expect(seen[0].form.get("api_key")).toBe("123456");
    const ts = Number(seen[0].form.get("timestamp"));
    expect(seen[0].form.get("signature")).toBe(sign({ public_id: "fuyl-expert/documents/exp_1/abc", timestamp: ts, type: "authenticated", overwrite: "false" }, "abcd"));
    const video = await cloudUpload(Buffer.from("x"), "video/mp4", "fuyl-expert/contents/exp_1/v");
    expect(video.resourceType).toBe("video");
    expect(seen[1].url).toBe("https://api.cloudinary.com/v1_1/fuyl-test/video/upload");
  });

  it("downloads through a signed, short-lived link and deletes with a signed request", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return url.includes("/download?") ? new Response("bytes") : Response.json({ result: "ok" });
    });
    const ref = { provider: "cloudinary" as const, publicId: "fuyl-expert/documents/exp_1/abc", resourceType: "raw" as const };
    expect((await cloudDownload(ref)).toString()).toBe("bytes");
    const q = new URL(urls[0]).searchParams;
    expect(urls[0]).toMatch(/^https:\/\/api\.cloudinary\.com\/v1_1\/fuyl-test\/raw\/download\?/);
    expect(q.get("type")).toBe("authenticated");
    expect(Number(q.get("expires_at")) - Number(q.get("timestamp"))).toBe(60);
    expect(q.get("signature")).toBe(sign({ public_id: ref.publicId, type: "authenticated", timestamp: q.get("timestamp")!, expires_at: q.get("expires_at")! }, "abcd"));
    await cloudDelete(ref);
    expect(urls[1]).toBe("https://api.cloudinary.com/v1_1/fuyl-test/raw/destroy");
  });
});
