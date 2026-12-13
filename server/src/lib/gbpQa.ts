import { DAY_LABELS, DAYS_OF_WEEK, normalizeBusinessHours } from "./businessProfile.js";

export interface QaBusinessContext {
  name: string;
  category?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  gstin?: string | null;
  upiId?: string | null;
  storeSlug?: string | null;
  storeDeliveryNote?: string | null;
  websiteUrl?: string | null;
  businessHours?: unknown;
}

export interface StarterFaq {
  key: string;
  question: string;
  answer: string;
  topic: "HOURS" | "DELIVERY" | "PAYMENTS" | "LOCATION" | "CONTACT";
}

function summarizeRegularHours(rawHours: unknown): string {
  const hours = normalizeBusinessHours(rawHours);
  const openDays = DAYS_OF_WEEK.filter((d) => !hours[d].closed);
  if (openDays.length === 0) return "Please call us for today's timings.";
  const first = hours[openDays[0]];
  const uniform = openDays.every((d) => hours[d].open === first.open && hours[d].close === first.close);
  if (uniform) {
    const daySpan =
      openDays.length === 7
        ? "all 7 days"
        : `${DAY_LABELS[openDays[0]]}–${DAY_LABELS[openDays[openDays.length - 1]]}`;
    return `We are open ${daySpan} from ${first.open} to ${first.close}.`;
  }
  return openDays
    .slice(0, 4)
    .map((d) => `${DAY_LABELS[d]} ${hours[d].open}–${hours[d].close}`)
    .join(", ");
}

/**
 * Generates high-intent starter FAQs grounded strictly in the business's live profile fields.
 */
export function buildStarterFaqs(b: QaBusinessContext): StarterFaq[] {
  const locationLine = [b.address, b.city, b.pincode].filter(Boolean).join(", ");
  const hoursLine = summarizeRegularHours(b.businessHours);

  const faqs: StarterFaq[] = [
    {
      key: "faq-hours",
      topic: "HOURS",
      question: `What are ${b.name}'s opening hours?`,
      answer: `${hoursLine}${b.phone ? ` You can also call us on ${b.phone} before visiting.` : ""}`,
    },
    {
      key: "faq-delivery",
      topic: "DELIVERY",
      question: `Do you offer home delivery or WhatsApp ordering?`,
      answer: b.storeDeliveryNote?.trim()
        ? `${b.storeDeliveryNote.trim()}${b.phone ? ` Message or call us on ${b.phone} to place an order.` : ""}`
        : `Yes! You can place orders directly with ${b.name}${b.phone ? ` on ${b.phone}` : ""} for quick pickup or local delivery.`,
    },
    {
      key: "faq-payments",
      topic: "PAYMENTS",
      question: `What payment methods do you accept? Do you provide GST bills?`,
      answer: `We accept UPI${b.upiId ? ` (${b.upiId})` : ""}, cash, and digital payments.${b.gstin ? " Proper GST tax invoices are available on request." : ""}`,
    },
    {
      key: "faq-location",
      topic: "LOCATION",
      question: `Where is ${b.name} located?`,
      answer: locationLine
        ? `${b.name} is located at ${locationLine}. Tap Directions on our Google listing to navigate directly to us.`
        : `Tap Directions on our Google Maps listing or call ${b.phone || "us"} for landmarks and parking details.`,
    },
    {
      key: "faq-contact",
      topic: "CONTACT",
      question: `How can I contact ${b.name} for bulk orders or inquiries?`,
      answer: `Reach us directly${b.phone ? ` by phone/WhatsApp at ${b.phone}` : ""}${b.websiteUrl ? ` or visit ${b.websiteUrl}` : ""}. We respond promptly during business hours.`,
    },
  ];

  return faqs;
}

/**
 * Drafts a grounded, concise GBP Q&A answer from the workspace's real profile details.
 */
export function draftQaAnswer(questionText: string, b: QaBusinessContext): string {
  const q = questionText.toLowerCase();
  const locationLine = [b.address, b.city, b.pincode].filter(Boolean).join(", ");

  if (/\b(time|timing|open|close|hours|sunday|holiday|today)\b/.test(q)) {
    return `${summarizeRegularHours(b.businessHours)}${b.phone ? ` Call ${b.phone} for festive or holiday timings.` : ""}`;
  }
  if (/\b(deliver|home delivery|online|whatsapp|order|pickup)\b/.test(q)) {
    const note = b.storeDeliveryNote?.trim();
    return `${note ? `${note} ` : `Yes, we support quick orders at ${b.name}. `}${b.phone ? `Contact us on ${b.phone} to order.` : ""}`.trim();
  }
  if (/\b(upi|paytm|gpay|phonepe|card|cash|payment|gst|bill|invoice)\b/.test(q)) {
    return `We accept UPI${b.upiId ? ` (${b.upiId})` : ""}, cash, and digital payments at ${b.name}.${b.gstin ? " GST invoices are provided on request." : ""}`;
  }
  if (/\b(where|address|location|near|parking|direction|landmark)\b/.test(q)) {
    return locationLine
      ? `You can find ${b.name} at ${locationLine}. Use Google Maps Directions or call ${b.phone || "us"} if you need help reaching us.`
      : `Tap Directions on our Google Maps listing${b.phone ? ` or call ${b.phone}` : ""} for exact directions to ${b.name}.`;
  }

  return `Thank you for asking! At ${b.name}${b.category ? ` (${b.category})` : ""}, we're happy to help with this.${b.phone ? ` Please call or WhatsApp us on ${b.phone}` : ""}${locationLine ? ` or visit us at ${locationLine}` : ""} for the latest details.`;
}

export interface QaHealthSummary {
  total: number;
  unanswered: number;
  drafted: number;
  published: number;
  answerRate: number;
}

export function summarizeQaHealth(questions: Array<{ status: string }>): QaHealthSummary {
  let unanswered = 0;
  let drafted = 0;
  let published = 0;

  for (const q of questions) {
    if (q.status === "PUBLISHED") published++;
    else if (q.status === "DRAFTED") drafted++;
    else unanswered++;
  }

  const total = questions.length;
  const answerRate = total === 0 ? 100 : Math.round((published / total) * 100);
  return { total, unanswered, drafted, published, answerRate };
}
