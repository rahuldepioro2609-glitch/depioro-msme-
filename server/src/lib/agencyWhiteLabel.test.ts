import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildWhiteLabelCssTokens,
  computeContrastRatio,
  evaluateWhiteLabelReadiness,
  formatWhiteLabelAuditCsv,
  normalizeWhiteLabelConfig,
  renderWhiteLabelEmailPreviewHtml,
  renderWhiteLabelPdfHtml,
} from "./agencyWhiteLabel.js";

describe("Phase 143 — White-Label Branding Engine (Logo, Colors, Email Sender, Branded PDFs)", () => {
  it("normalizes branding config, validates hex colors, and blocks XSS image/support URLs", () => {
    const cfg = normalizeWhiteLabelConfig(
      {
        brandName: "Apex Digital Growth",
        primaryColor: "#1d4ed8",
        secondaryColor: "not-a-hex",
        logoUrl: "javascript:alert(1)",
        faviconUrl: "data:image/svg+xml;base64,PHN2Zz4=",
        supportUrl: "javascript:void(0)",
        emailSenderAddress: "reports@apexgrowth.in",
        pdfHeaderStyle: "DARK_HEADER",
      },
      { agencyName: "Fallback Agency", email: "owner@fallback.in" },
    );

    assert.equal(cfg.brandName, "Apex Digital Growth");
    assert.equal(cfg.primaryColor, "#1D4ED8");
    assert.equal(cfg.secondaryColor, "#0F172A");
    assert.equal(cfg.logoUrl, "");
    assert.equal(cfg.faviconUrl, "");
    assert.equal(cfg.supportUrl, "");
    assert.equal(cfg.emailSenderAddress, "reports@apexgrowth.in");
    assert.equal(cfg.pdfHeaderStyle, "DARK_HEADER");

    // Allows safe /api/images/ path
    const safeCfg = normalizeWhiteLabelConfig(
      { logoUrl: "/api/images/logo_123" },
      { agencyName: "Apex", email: "team@apex.in" },
    );
    assert.equal(safeCfg.logoUrl, "/api/images/logo_123");
  });

  it("computes WCAG contrast ratio, CSS custom property tokens, and 0-100 readiness score", () => {
    const darkPrimary = normalizeWhiteLabelConfig(
      {
        brandName: "Indore Growth Labs",
        tagline: "Local SEO & WhatsApp Growth",
        logoUrl: "/api/images/brand_logo",
        primaryColor: "#1E3A8A",
        emailSenderName: "Indore Growth Desk",
        emailSenderAddress: "desk@indoregrowth.in",
        pdfFooterNote: "Prepared exclusively for Indore Growth Labs clients.",
      },
      { agencyName: "Indore Growth Labs" },
    );

    const contrast = computeContrastRatio("#1E3A8A", "#FFFFFF");
    assert.ok(contrast > 8);
    const tokens = buildWhiteLabelCssTokens(darkPrimary);
    assert.equal(tokens["--wl-primary-fg"], "#FFFFFF");

    const readiness = evaluateWhiteLabelReadiness(darkPrimary);
    assert.equal(readiness.score, 100);
    assert.equal(readiness.grade, "A+");
    assert.equal(readiness.readyForClientDelivery, true);

    const lightPrimaryTokens = buildWhiteLabelCssTokens({
      ...darkPrimary,
      primaryColor: "#FEF08A",
    });
    assert.equal(lightPrimaryTokens["--wl-primary-fg"], "#0F172A");
  });

  it("renders XSS-escaped white-label Email & PDF HTML and honors hideDepioroBranding", () => {
    const cfg = normalizeWhiteLabelConfig(
      {
        brandName: "<script>alert(1)</script>Alpha Agency",
        tagline: "Trusted Local Partner",
        primaryColor: "#4F46E5",
        hideDepioroBranding: true,
        emailSenderName: "Alpha Desk",
        emailSenderAddress: "hello@alpha.in",
        pdfHeaderStyle: "MINIMAL_CLEAN",
      },
      { agencyName: "Alpha" },
    );

    const email = renderWhiteLabelEmailPreviewHtml(cfg, {
      clientName: "<b>Spice Villa</b>",
      monthLabel: "December 2026",
      healthScore: 91,
      revenueFormatted: "₹1,45,000",
      openLeads: 14,
    });
    assert.equal(email.fromHeader, "Alpha Desk <hello@alpha.in>");
    assert.ok(!email.html.includes("<script>alert(1)</script>"));
    assert.ok(email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;Alpha Agency"));
    assert.ok(!email.html.includes("Powered by DEPIORO AI"));

    const pdfHtml = renderWhiteLabelPdfHtml(cfg, {
      clientName: "Spice Villa Group",
      city: "Indore",
      periodLabel: "Last 30 Days",
      avgHealthScore: 88,
      totalClients: 3,
      revenueFormatted: "₹3,20,000",
      retainerFormatted: "₹45,000/mo",
      rows: [{ name: "Spice Villa", group: "Hospitality", healthScore: 91, revenueFormatted: "₹1,45,000", rating: "4.7★" }],
    });
    assert.ok(pdfHtml.includes("@media print"));
    assert.ok(!pdfHtml.includes("<script>alert(1)</script>"));
    assert.ok(!pdfHtml.includes("Powered by DEPIORO AI"));
  });

  it("neutralizes OWASP CSV formula injection in white-label audit export", () => {
    const cfg = normalizeWhiteLabelConfig(
      {
        brandName: "=CMD|' /C calc'!A0",
        tagline: "+HYPERLINK()",
      },
      { agencyName: "Safe" },
    );
    const readiness = evaluateWhiteLabelReadiness(cfg);
    const csv = formatWhiteLabelAuditCsv(cfg, readiness);
    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("'+HYPERLINK()"));
  });
});
