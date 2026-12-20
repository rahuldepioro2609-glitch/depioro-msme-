import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MOBILE_APP_SCHEME,
  MOBILE_MAX_STACK_DEPTH,
  MOBILE_UNIVERSAL_HOSTS,
  buildInitialNavState,
  buildMobileDeepLink,
  getActiveNavTitle,
  parseMobileDeepLink,
  pushRouteWithHistory,
} from "@depioro/shared";

const scheme = (path: string) => `${MOBILE_APP_SCHEME}:${"/"}/${path}`;
const universal = (host: string, path: string) => `https:${"//"}${host}/${path}`;

describe("Phase 161 — Mobile Navigation & Deep Linking Engine", () => {
  it("parses custom scheme, universal links, relative paths, and query params safely", () => {
    const schemeUrl = scheme("customers/cust_123");
    const schemeCustomer = parseMobileDeepLink(schemeUrl);
    assert.deepEqual(schemeCustomer, {
      kind: "route",
      tab: "more",
      route: { name: "customer", id: "cust_123" },
      path: "/customers/cust_123",
      sourceUrl: schemeUrl,
    });

    const newBillUrl = universal(MOBILE_UNIVERSAL_HOSTS[0], "bills/new?customerId=cust_9");
    const universalNewBill = parseMobileDeepLink(newBillUrl);
    assert.deepEqual(universalNewBill, {
      kind: "route",
      tab: "more",
      route: { name: "newBill", customerId: "cust_9" },
      path: "/bills/new?customerId=cust_9",
      sourceUrl: newBillUrl,
    });

    const aiOccasion = parseMobileDeepLink("/ai/posts?occasion=Diwali%20Sale");
    assert.deepEqual(aiOccasion, {
      kind: "route",
      tab: "posts",
      route: { name: "aiPosts", occasion: "Diwali Sale" },
      path: "/ai/posts?occasion=Diwali%20Sale",
      sourceUrl: "/ai/posts?occasion=Diwali%20Sale",
    });

    const reviewsTab = parseMobileDeepLink(scheme("reviews"));
    assert.equal(reviewsTab?.kind, "tab");
    assert.equal(reviewsTab?.tab, "reviews");
  });

  it("rejects untrusted hosts, unsafe schemes, path traversal, and unknown routes", () => {
    assert.equal(parseMobileDeepLink("javascript:alert(1)"), null);
    assert.equal(parseMobileDeepLink("data:text/html,<h1>hi</h1>"), null);
    assert.equal(parseMobileDeepLink(universal("untrusted.invalid", "billing")), null);
    assert.equal(parseMobileDeepLink(scheme("customers/..")), null);
    assert.equal(parseMobileDeepLink(scheme("does-not-exist/abc")), null);
    assert.equal(parseMobileDeepLink(""), null);
    assert.equal(parseMobileDeepLink(null), null);
  });

  it("builds canonical scheme and universal links that round-trip cleanly", () => {
    const schemeUrl = buildMobileDeepLink({ route: { name: "bill", id: "inv_42" } }, "scheme");
    assert.equal(schemeUrl, scheme("bills/inv_42"));
    assert.deepEqual(parseMobileDeepLink(schemeUrl)?.route, { name: "bill", id: "inv_42" });

    const universalUrl = buildMobileDeepLink({ route: { name: "support" } }, "universal");
    assert.equal(universalUrl, universal(MOBILE_UNIVERSAL_HOSTS[0], "support"));
    assert.deepEqual(parseMobileDeepLink(universalUrl)?.route, { name: "support" });

    const tabUrl = buildMobileDeepLink({ tab: "reviews" }, "universal");
    assert.equal(tabUrl, universal(MOBILE_UNIVERSAL_HOSTS[0], "reviews"));
    assert.equal(parseMobileDeepLink(tabUrl)?.tab, "reviews");
  });

  it("resolves cold-start state, deduplicates top routes, caps stack depth, and resolves titles", () => {
    const cold = buildInitialNavState(scheme("google-audit"));
    assert.deepEqual(cold, { tab: "home", stack: [{ name: "googleAudit" }] });

    const fallback = buildInitialNavState(universal("untrusted.invalid", "hack"));
    assert.deepEqual(fallback, { tab: "home", stack: [] });

    let stack = pushRouteWithHistory([], { name: "support" });
    stack = pushRouteWithHistory(stack, { name: "support" });
    assert.equal(stack.length, 1);

    for (let i = 0; i < MOBILE_MAX_STACK_DEPTH + 10; i++) {
      stack = pushRouteWithHistory(stack, { name: "customer", id: `c_${i}` });
    }
    assert.equal(stack.length, MOBILE_MAX_STACK_DEPTH);
    assert.deepEqual(stack[stack.length - 1], { name: "customer", id: `c_${MOBILE_MAX_STACK_DEPTH + 9}` });

    assert.equal(getActiveNavTitle("home", []), "Home");
    assert.equal(getActiveNavTitle("home", [{ name: "keywords" }]), "SEO Keywords");
  });
});
