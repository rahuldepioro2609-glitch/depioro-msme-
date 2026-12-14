import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifySocialComment,
  draftSocialCommentReply,
  formatSocialInboxCsv,
  mergeSocialComments,
  summarizeSocialInbox,
} from "./socialInbox.js";

describe("socialInbox", () => {
  it("classifies English and Hinglish comments by sentiment, buyer intent, and priority", () => {
    const priceLead = classifySocialComment("Bhaiya ye festive hamper kitne ka hai? Rate batao");
    assert.equal(priceLead.intent, "PRICE_REQUEST");
    assert.equal(priceLead.priority, "HIGH");
    assert.equal(priceLead.isHighIntentLead, true);

    const deliveryLead = classifySocialComment("Home delivery available in Indore? Share WhatsApp number");
    assert.equal(deliveryLead.intent, "LEAD_INQUIRY");
    assert.equal(deliveryLead.isHighIntentLead, true);

    const complaint = classifySocialComment("Worst experience, delivery was late and box damaged!");
    assert.equal(complaint.sentiment, "NEGATIVE");
    assert.equal(complaint.intent, "COMPLAINT");
    assert.equal(complaint.priority, "URGENT");

    const praise = classifySocialComment("Bahut accha collection hai, loved the quality!");
    assert.equal(praise.sentiment, "POSITIVE");
    assert.equal(praise.intent, "PRAISE");

    const spam = classifySocialComment("Earn $500 daily with crypto forex click bio");
    assert.equal(spam.intent, "SPAM");
    assert.equal(spam.priority, "LOW");
  });

  it("drafts grounded Hinglish, Hindi, and English replies tailored to comment intent", () => {
    const hinglishPrice = draftSocialCommentReply({
      comment: { authorName: "Priya Sharma", intent: "PRICE_REQUEST", sentiment: "NEUTRAL" },
      businessName: "Shree Sweets",
      city: "Indore",
      phone: "+919876543210",
      language: "hinglish",
    });
    assert.ok(hinglishPrice.includes("Priya"));
    assert.ok(hinglishPrice.includes("Shree Sweets"));
    assert.ok(hinglishPrice.includes("+919876543210"));

    const englishComplaint = draftSocialCommentReply({
      comment: { authorName: "Amit Verma", intent: "COMPLAINT", sentiment: "NEGATIVE" },
      businessName: "Shree Sweets",
      phone: "+919876543210",
      language: "english",
    });
    assert.ok(englishComplaint.toLowerCase().includes("sorry"));
    assert.ok(englishComplaint.includes("Amit"));
  });

  it("merges synced comments idempotently, auto-hides spam, and computes inbox KPIs", () => {
    const firstPass = mergeSocialComments([], [
      {
        externalId: "c1",
        postId: "p1",
        postHeadline: "Diwali Offer",
        channel: "INSTAGRAM",
        authorName: "Rohan",
        text: "Price please? Need 5 boxes",
        createdAt: "2026-12-14T10:00:00Z",
      },
      {
        externalId: "c2",
        postId: "p1",
        postHeadline: "Diwali Offer",
        channel: "FACEBOOK",
        authorName: "BotUser",
        text: "Follow for follow free followers",
        createdAt: "2026-12-14T11:00:00Z",
      },
      {
        externalId: "c3",
        postId: "p1",
        postHeadline: "Diwali Offer",
        channel: "FACEBOOK",
        authorName: "Neha",
        text: "Worst packing, item was damaged",
        createdAt: "2026-12-14T09:00:00Z",
      },
    ]);

    assert.equal(firstPass.addedCount, 3);
    assert.equal(firstPass.merged.length, 3);
    // Urgent complaint should sort first among open comments
    assert.equal(firstPass.merged[0].externalId, "c3");
    assert.equal(firstPass.merged.find((c) => c.externalId === "c2")?.status, "HIDDEN");

    // Re-merging same externalIds adds 0 duplicates
    const secondPass = mergeSocialComments(firstPass.merged, [
      {
        externalId: "c1",
        postId: "p1",
        postHeadline: "Diwali Offer",
        channel: "INSTAGRAM",
        authorName: "Rohan",
        text: "Price please? Need 5 boxes",
        createdAt: "2026-12-14T10:00:00Z",
      },
    ]);
    assert.equal(secondPass.addedCount, 0);

    const summary = summarizeSocialInbox(firstPass.merged);
    assert.equal(summary.kpis.total, 3);
    assert.equal(summary.kpis.highIntentLeads, 1);
    assert.equal(summary.kpis.urgentComplaints, 1);
    assert.equal(summary.kpis.hidden, 1);
  });

  it("exports OWASP formula-safe CSV neutralizing spreadsheet formula prefixes", () => {
    const { merged } = mergeSocialComments([], [
      {
        externalId: "c99",
        postId: "p1",
        postHeadline: "Mega Sale",
        channel: "INSTAGRAM",
        authorName: "=CMD('calc')",
        text: "+SUM(A1:A2) price?",
        createdAt: "2026-12-14T12:00:00Z",
      },
    ]);
    const csv = formatSocialInboxCsv(merged);
    assert.ok(csv.includes("\"'=CMD('calc')\""));
    assert.ok(csv.includes("\"'+SUM(A1:A2) price?\""));
  });
});
