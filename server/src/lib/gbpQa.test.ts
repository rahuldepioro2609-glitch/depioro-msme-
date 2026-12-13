import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildStarterFaqs, draftQaAnswer, summarizeQaHealth } from "./gbpQa.js";

const SAMPLE_BIZ = {
  name: "Sharma Sweets & Dairy",
  category: "Indian sweets shop",
  phone: "+919876543210",
  address: "14 MG Road",
  city: "Indore",
  pincode: "452001",
  gstin: "23AAAAA0000A1Z5",
  upiId: "sharmasweets@upi",
  storeDeliveryNote: "Free delivery within 3 km on orders above ₹499.",
  businessHours: {
    mon: { open: "08:00", close: "22:00", closed: false },
    tue: { open: "08:00", close: "22:00", closed: false },
    wed: { open: "08:00", close: "22:00", closed: false },
    thu: { open: "08:00", close: "22:00", closed: false },
    fri: { open: "08:00", close: "22:00", closed: false },
    sat: { open: "08:00", close: "22:00", closed: false },
    sun: { open: "08:00", close: "22:00", closed: false },
  },
};

describe("gbpQa", () => {
  it("builds 5 business-grounded starter FAQs covering hours, delivery, payments, location, and contact", () => {
    const faqs = buildStarterFaqs(SAMPLE_BIZ);
    assert.equal(faqs.length, 5);
    assert.ok(faqs[0].answer.includes("08:00 to 22:00"));
    assert.ok(faqs[1].answer.includes("Free delivery within 3 km"));
    assert.ok(faqs[2].answer.includes("sharmasweets@upi"));
    assert.ok(faqs[2].answer.includes("GST"));
    assert.ok(faqs[3].answer.includes("14 MG Road, Indore, 452001"));
  });

  it("drafts intent-matched answers for hours, payments, delivery, and location queries", () => {
    const hoursAnswer = draftQaAnswer("Are you open on Sunday morning?", SAMPLE_BIZ);
    assert.ok(hoursAnswer.includes("08:00"));

    const payAnswer = draftQaAnswer("Do you accept UPI and give GST bill?", SAMPLE_BIZ);
    assert.ok(payAnswer.includes("sharmasweets@upi"));
    assert.ok(payAnswer.includes("GST"));

    const locAnswer = draftQaAnswer("Where is your shop address?", SAMPLE_BIZ);
    assert.ok(locAnswer.includes("14 MG Road"));
  });

  it("produces a polite grounded fallback for general questions", () => {
    const ans = draftQaAnswer("Do you have sugar-free kaju katli?", SAMPLE_BIZ);
    assert.ok(ans.includes("Sharma Sweets & Dairy"));
    assert.ok(ans.includes("+919876543210"));
  });

  it("calculates Q&A health counts and answer rate accurately", () => {
    const health = summarizeQaHealth([
      { status: "PUBLISHED" },
      { status: "PUBLISHED" },
      { status: "DRAFTED" },
      { status: "UNANSWERED" },
    ]);
    assert.deepEqual(health, {
      total: 4,
      unanswered: 1,
      drafted: 1,
      published: 2,
      answerRate: 50,
    });
  });
});
