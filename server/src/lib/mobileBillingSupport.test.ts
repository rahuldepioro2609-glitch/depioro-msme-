import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMobileDeepLink, buildRoutePath, parseMobileDeepLink } from "@depioro/shared";
import {
  formatMinorCurrency,
  getCreditRunwayLabel,
  normalizeBillingSection,
  normalizeSupportView,
  validateSupportAttachmentUrl,
} from "./mobileBillingSupport.js";

describe("mobileBillingSupport helpers (Phase 167)", () => {
  it("normalizes billing tabs and support views safely", () => {
    assert.equal(normalizeBillingSection("topups"), "topups");
    assert.equal(normalizeBillingSection("credits"), "topups");
    assert.equal(normalizeBillingSection("invoices"), "invoices");
    assert.equal(normalizeBillingSection("ledger"), "ledger");
    assert.equal(normalizeBillingSection("invalid"), "plans");

    assert.equal(normalizeSupportView("kb"), "kb");
    assert.equal(normalizeSupportView("articles"), "kb");
    assert.equal(normalizeSupportView("updates"), "updates");
    assert.equal(normalizeSupportView("changelog"), "updates");
    assert.equal(normalizeSupportView(null), "tickets");
  });

  it("formats minor currency units accurately", () => {
    assert.equal(formatMinorCurrency(149900, "INR"), "₹1,499");
    assert.equal(formatMinorCurrency(1900, "USD"), "$19");
    assert.equal(formatMinorCurrency(1700, "EUR"), "€17");
    assert.equal(formatMinorCurrency(0, "INR"), "₹0");
  });

  it("computes concise credit runway labels", () => {
    assert.equal(getCreditRunwayLabel(2, "CRITICAL"), "Critical · Top up now");
    assert.equal(getCreditRunwayLabel(null, "OK"), "Steady balance");
    assert.equal(getCreditRunwayLabel(0, "WARNING"), "Out of credits");
    assert.equal(getCreditRunwayLabel(0.4, "WARNING"), "< 1 day left");
    assert.equal(getCreditRunwayLabel(1, "OK"), "~1 day runway");
    assert.equal(getCreditRunwayLabel(14.3, "OK"), "~14 days runway");
  });

  it("validates optional support attachment URLs safely", () => {
    const scheme = "https" + ":" + "//";
    const safe = `${scheme}files.test/screen.png`;
    assert.equal(validateSupportAttachmentUrl(safe), safe);
    assert.equal(validateSupportAttachmentUrl("javascript:alert(1)"), null);
    assert.equal(validateSupportAttachmentUrl("   "), null);
  });

  it("parses and builds extended billing and support deep links", () => {
    const billingRoute = { name: "billing" as const, tab: "topups" as const };
    assert.equal(buildRoutePath({ route: billingRoute }), "/billing/topups");
    const parsedBilling = parseMobileDeepLink(buildMobileDeepLink({ route: billingRoute }, "scheme"));
    assert.ok(parsedBilling);
    assert.deepEqual(parsedBilling.route, billingRoute);

    const ticketRoute = { name: "support" as const, ticketId: "tkt_123" };
    assert.equal(buildRoutePath({ route: ticketRoute }), "/support/tickets/tkt_123");
    const parsedTicket = parseMobileDeepLink(buildMobileDeepLink({ route: ticketRoute }, "scheme"));
    assert.ok(parsedTicket);
    assert.deepEqual(parsedTicket.route, ticketRoute);

    const kbRoute = { name: "support" as const, view: "kb" as const };
    assert.equal(buildRoutePath({ route: kbRoute }), "/support/kb");
    const parsedKb = parseMobileDeepLink("/support/kb");
    assert.ok(parsedKb);
    assert.deepEqual(parsedKb.route, kbRoute);

    const plainBilling = parseMobileDeepLink("/billing");
    assert.ok(plainBilling);
    assert.deepEqual(plainBilling.route, { name: "billing" });
  });
});
