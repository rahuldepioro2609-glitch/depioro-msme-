import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildProductWhatsAppCard,
  buildQuickOrderCartMessage,
  buildUpiDeepLink,
  evaluateCatalogCommerceReadiness,
  formatCommerceCatalogCsv,
  isValidUpiVpa,
  normalizeCommerceConfig,
} from "./whatsappCommerce.js";

describe("Phase 97 — WhatsApp Commerce & Catalog Links", () => {
  it("normalizes commerce config and validates Indian UPI VPAs", () => {
    assert.equal(isValidUpiVpa("sharma.kirana@okhdfcbank"), true);
    assert.equal(isValidUpiVpa("not-a-vpa"), false);

    const cfg = normalizeCommerceConfig({
      whatsappOrderPhone: "9876543210",
      upiId: "sharma@okaxis",
      upiPayeeName: "Sharma Kirana",
      sharedCount: 9,
    });
    assert.equal(cfg.whatsappOrderPhone, "9876543210");
    assert.equal(cfg.upiId, "sharma@okaxis");
    assert.equal(cfg.sharedCount, 9);

    const bad = normalizeCommerceConfig({ upiId: "invalid@@upi" });
    assert.equal(bad.upiId, null);
  });

  it("builds standard UPI deep links and Click-to-WhatsApp product cards", () => {
    const upi = buildUpiDeepLink({
      upiId: "sharma@okaxis",
      payeeName: "Sharma Kirana",
      amountPaise: 45_000,
      note: "Order #101",
    });
    assert.ok(upi?.startsWith("upi://pay?"));
    assert.ok(upi?.includes("pa=sharma%40okaxis"));
    assert.ok(upi?.includes("am=450.00"));
    assert.ok(upi?.includes("cu=INR"));

    const cfg = normalizeCommerceConfig({ whatsappOrderPhone: "9876543210" });
    const card = buildProductWhatsAppCard({
      product: { id: "p1", name: "Basmati Rice 5kg", price: 65_000, stock: 12, description: "Aged long grain" },
      businessName: "Sharma Kirana",
      storeUrl: "/s/sharma-kirana",
      config: cfg,
    });
    assert.equal(card.priceFormatted, "₹650");
    assert.equal(card.inStock, true);
    assert.ok(card.clickToOrderUrl.includes("wa.me/919876543210?text="));
    assert.ok(card.message.includes("Basmati Rice 5kg"));
    assert.ok(card.message.includes("₹650"));
  });

  it("builds multi-item quick-order cart messages with exact INR totals and UPI link", () => {
    const cfg = normalizeCommerceConfig({
      whatsappOrderPhone: "9876543210",
      upiId: "sharma@okaxis",
      upiPayeeName: "Sharma Kirana",
      includeUpiInCart: true,
    });

    const cart = buildQuickOrderCartMessage({
      items: [
        { product: { id: "p1", name: "Basmati Rice 5kg", price: 65_000 }, quantity: 2 },
        { product: { id: "p2", name: "Mustard Oil 1L", price: 18_500 }, quantity: 1 },
      ],
      businessName: "Sharma Kirana",
      customerName: "Amit",
      storeUrl: "/s/sharma-kirana",
      config: cfg,
    });

    assert.equal(cart.totalPaise, 148_500);
    assert.equal(cart.totalFormatted, "₹1,485");
    assert.ok(cart.upiLink?.includes("am=1485.00"));
    assert.ok(cart.message.includes("Namaste Amit ji!"));
    assert.ok(cart.message.includes("Basmati Rice 5kg × 2 = ₹1,300"));
    assert.ok(cart.message.includes("*Total: ₹1,485*"));
  });

  it("evaluates commerce readiness score and neutralizes OWASP CSV formula injection", () => {
    const cfg = normalizeCommerceConfig({
      whatsappOrderPhone: "9876543210",
      upiId: "sharma@okaxis",
    });
    const readiness = evaluateCatalogCommerceReadiness({
      products: [{ id: "p1", name: "=HYPERLINK(\"x\")", price: 10_000, description: "Fresh" }],
      config: cfg,
      storeSlug: "sharma-kirana",
    });
    assert.equal(readiness.score, 100);
    assert.equal(readiness.grade, "A");

    const card = buildProductWhatsAppCard({
      product: { id: "p1", name: "=SUM(A1:A5) Rice", price: 10_000 },
      businessName: "Sharma Kirana",
      config: cfg,
    });
    const csv = formatCommerceCatalogCsv([card]);
    assert.ok(csv.includes("\"'=SUM(A1:A5) Rice\""));
  });
});
