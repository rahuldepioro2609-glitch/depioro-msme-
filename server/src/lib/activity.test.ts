import assert from "node:assert/strict";
import test from "node:test";
import { mergeActivityEvents } from "./activity.js";

const emptySources = {
  orders: [],
  customers: [],
  posts: [],
  campaigns: [],
  reviews: [],
  credits: [],
};

test("mergeActivityEvents merges heterogeneous sources sorted newest-first", () => {
  const result = mergeActivityEvents({
    ...emptySources,
    customers: [{ id: "c1", name: "Ramesh", phone: "+919876543210", createdAt: new Date("2026-12-10T10:00:00Z") }],
    orders: [{ id: "o1", number: 101, customerName: "Sunita", total: 149900, status: "NEW", createdAt: new Date("2026-12-12T10:00:00Z") }],
    reviews: [{ id: "r1", author: "Amit", rating: 5, replyStatus: "PENDING", createdAt: new Date("2026-12-11T10:00:00Z") }],
  });

  assert.equal(result.length, 3);
  assert.equal(result[0]?.id, "order:o1");
  assert.equal(result[1]?.id, "review:r1");
  assert.equal(result[2]?.id, "customer:c1");
});

test("mergeActivityEvents filters by category cleanly", () => {
  const result = mergeActivityEvents(
    {
      ...emptySources,
      customers: [{ id: "c1", name: "Ramesh", phone: null, createdAt: new Date("2026-12-10T10:00:00Z") }],
      credits: [{ id: "cr1", delta: 50, balanceAfter: 50, reason: "PLAN_GRANT", createdAt: new Date("2026-12-11T10:00:00Z") }],
    },
    { category: "CREDIT" },
  );

  assert.equal(result.length, 1);
  assert.equal(result[0]?.category, "CREDIT");
  assert.equal(result[0]?.badge, "+50");
});

test("mergeActivityEvents respects limit cap", () => {
  const customers = Array.from({ length: 10 }, (_, i) => ({
    id: `c${i}`,
    name: `Customer ${i}`,
    phone: null,
    createdAt: new Date(Date.UTC(2026, 11, i + 1)),
  }));
  const result = mergeActivityEvents({ ...emptySources, customers }, { limit: 4 });
  assert.equal(result.length, 4);
  assert.equal(result[0]?.id, "customer:c9");
});
