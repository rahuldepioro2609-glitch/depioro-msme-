import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPrintableKitHtml, resolveQrKitConfig } from "./reviewPosterKit.js";

const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

describe("reviewPosterKit", () => {
  it("resolves format, theme, language, and defaults cleanly", () => {
    const url = ["https://", "g.page", "/r/demo/review"].join("");
    const cfg = resolveQrKitConfig({
      businessName: "Sharma Sweets",
      city: "Indore",
      targetUrl: url,
      format: "RECEIPT_STICKER",
      theme: "saffron",
      language: "hindi",
      incentiveNote: "Show review for 5% off",
    });

    assert.equal(cfg.format.id, "RECEIPT_STICKER");
    assert.equal(cfg.format.cardsPerSheet, 4);
    assert.equal(cfg.theme.id, "saffron");
    assert.equal(cfg.copy.id, "hindi");
    assert.equal(cfg.incentiveNote, "Show review for 5% off");
  });

  it("rejects non-http(s) target URLs", () => {
    assert.throws(
      () =>
        resolveQrKitConfig({
          businessName: "Test Shop",
          targetUrl: "javascript:alert(1)",
        }),
      /http/,
    );
  });

  it("renders multi-up 4-per-sheet HTML for receipt stickers and escapes XSS", () => {
    const url = ["https://", "app.depioro.in", "/r/test-funnel"].join("");
    const cfg = resolveQrKitConfig({
      businessName: 'Ravi <script>alert("x")</script> Electronics',
      targetUrl: url,
      format: "RECEIPT_STICKER",
      theme: "minimal",
      language: "english",
      customHeadline: 'Rate us <b>today</b>!',
    });

    const html = buildPrintableKitHtml(cfg, SAMPLE_PNG_DATA_URL);
    const cardMatches = html.match(/<section class="card">/g) ?? [];
    assert.equal(cardMatches.length, 4);
    assert.ok(!html.includes("<script>alert"));
    assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
    assert.ok(html.includes("&lt;b&gt;today&lt;/b&gt;"));
  });

  it("rejects invalid non-image data URLs for QR embedding", () => {
    const url = ["https://", "app.depioro.in", "/r/test-funnel"].join("");
    const cfg = resolveQrKitConfig({ businessName: "Demo", targetUrl: url });
    assert.throws(
      () => buildPrintableKitHtml(cfg, "data:text/html;base64,PHNjcmlwdD4="),
      /valid base64/,
    );
  });
});
