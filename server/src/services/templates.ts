import type { Business, Customer, Invoice, Order, Product } from "@prisma/client";
import { config } from "../config.js";
import { rupees } from "../lib/format.js";

export const links = {
  pay: (c: Pick<Customer, "publicId">) => `${config.webUrl}/p/${c.publicId}`,
  invoice: (i: Pick<Invoice, "publicId">) => `${config.webUrl}/i/${i.publicId}`,
  store: (b: Pick<Business, "storeSlug">) => `${config.webUrl}/s/${b.storeSlug}`,
};

const sign = (b: Business) => `\n\n${b.name}\n📞 ${b.phone}`;

export function reminderText(b: Business, c: Customer): string {
  return (
    `Namaste ${c.name} ji 🙏\n` +
    `${b.name} mein aapka *${rupees(c.balance)}* baaki hai.\n` +
    `Kripya jaldi bhugtan karein.\n\n` +
    `Online pay karein (UPI): ${links.pay(c)}` +
    sign(b)
  );
}

export function reminderCallScript(b: Business, c: Customer): string {
  const amount = Math.round(c.balance / 100);
  return (
    `नमस्ते ${c.name} जी। यह ${b.name} की तरफ़ से एक रिमाइंडर कॉल है। ` +
    `आपका ${amount} रुपये बकाया है। कृपया जल्द से जल्द भुगतान करें। ` +
    `पेमेंट लिंक आपको व्हाट्सऐप पर भेजा गया है। धन्यवाद।`
  );
}

export function invoiceText(b: Business, inv: Invoice): string {
  const due = inv.total - inv.paidAmount;
  return (
    `Namaste ${inv.customerName} ji,\n` +
    `${b.name} se aapka bill *${inv.number}* (${rupees(inv.total)}) taiyaar hai.\n` +
    (due > 0 && inv.status !== "CANCELLED" ? `Baaki raashi: ${rupees(due)}\n` : `Poora bhugtan mil gaya hai ✅\n`) +
    `\nBill dekhein / download karein: ${links.invoice(inv)}` +
    sign(b)
  );
}

export function receiptText(b: Business, c: Customer, amount: number): string {
  return (
    `Namaste ${c.name} ji,\n` +
    `${b.name} ko aapka *${rupees(amount)}* ka bhugtan mil gaya hai. Dhanyavaad! 🙏\n` +
    (c.balance > 0 ? `Ab baaki: ${rupees(c.balance)}` : `Aapka khata ab clear hai ✅`) +
    sign(b)
  );
}

const ORDER_LINES: Record<Order["status"], string> = {
  NEW: "humein mil gaya hai. Hum jaldi confirm karenge.",
  ACCEPTED: "confirm ho gaya hai ✅",
  READY: "taiyaar hai 📦",
  DELIVERED: "deliver ho gaya hai. Dhanyavaad! 🙏",
  CANCELLED: "cancel kar diya gaya hai. Asuvidha ke liye maafi.",
};

export function orderStatusText(b: Business, o: Order): string {
  return `Namaste ${o.customerName} ji,\nAapka order *#${o.number}* (${rupees(o.total)}) ${ORDER_LINES[o.status]}` + sign(b);
}

export function newOrderOwnerText(o: Order): string {
  return `🛒 Naya online order #${o.number}\n${o.customerName} (${o.customerPhone})\nTotal: ${rupees(o.total)}\n\nDepioro app mein dekhein.`;
}

export function lowStockText(p: Product): string {
  return `⚠️ Stock kam ho gaya hai: *${p.name}* sirf ${p.stock} ${p.unit} bacha hai. Jaldi order karein.`;
}

/** Fill {name}, {business}, {balance}, {store}, {phone} placeholders in campaign messages. */
export function personalize(template: string, b: Business, c: Customer): string {
  return template
    .replace(/\{name\}/gi, c.name)
    .replace(/\{business\}/gi, b.name)
    .replace(/\{balance\}/gi, rupees(Math.max(c.balance, 0)))
    .replace(/\{store\}/gi, links.store(b))
    .replace(/\{phone\}/gi, b.phone);
}

export const CAMPAIGN_TEMPLATES = [
  {
    id: "diwali",
    title: "Diwali Offer",
    message:
      "🪔 Shubh Deepawali {name} ji!\n{business} ki taraf se aapko aur aapke parivaar ko dher saari shubhkamnayein.\nIs Diwali sabhi products par *10% chhoot*! 🎁\nAbhi order karein: {store}",
  },
  {
    id: "holi",
    title: "Holi Greetings",
    message: "🎨 Happy Holi {name} ji!\n{business} ki taraf se rang-birangi shubhkamnayein. Holi special offers ke liye visit karein: {store}",
  },
  {
    id: "new-stock",
    title: "New Stock Arrived",
    message: "Namaste {name} ji,\n{business} mein naya stock aa gaya hai! 🆕\nDekhein aur order karein: {store}",
  },
  {
    id: "weekend-sale",
    title: "Weekend Sale",
    message: "🔥 Weekend Sale!\n{name} ji, sirf is Shanivaar-Ravivaar {business} par special discount.\nOrder: {store}\nCall: {phone}",
  },
  {
    id: "dues",
    title: "Dues Reminder (bulk)",
    message: "Namaste {name} ji,\n{business} mein aapka {balance} baaki hai. Kripya samay par bhugtan karein. Dhanyavaad 🙏",
  },
];
