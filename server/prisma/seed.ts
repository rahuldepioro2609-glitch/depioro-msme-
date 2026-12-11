/**
 * Demo data: log in with mobile 9999999999 (OTP is shown on screen in development).
 * Run: npm run db:seed   (safe to re-run, it replaces only the demo account)
 */
import { prisma } from "../src/db.js";
import { publicId } from "../src/lib/ids.js";
import { createInvoice } from "../src/routes/invoices.js";
import { listRules } from "../src/services/automation.js";
import { addEntry } from "../src/services/ledger.js";

const DEMO_PHONE = "+919999999999";
const days = (n: number) => new Date(Date.now() - n * 86400_000);

async function main() {
  await prisma.user.deleteMany({ where: { phone: DEMO_PHONE } });

  const user = await prisma.user.create({ data: { phone: DEMO_PHONE, name: "Rahul Sharma" } });
  const b = await prisma.business.create({
    data: {
      ownerId: user.id,
      name: "Sharma Kirana Store",
      category: "Kirana / General Store",
      phone: DEMO_PHONE,
      address: "12, Main Bazaar, Malviya Nagar",
      city: "Jaipur",
      stateCode: "08",
      pincode: "302017",
      gstin: "08ABCDE1234F1Z5",
      upiId: "sharmakirana@okaxis",
      invoicePrefix: "SKS",
      invoiceTerms: "Goods once sold will not be taken back. Subject to Jaipur jurisdiction.",
      storeSlug: "sharma-kirana",
      storeTagline: "Ghar ka saaman, ghar tak 🛵",
      storeDeliveryNote: "Free home delivery above ₹499 in Malviya Nagar",
    },
  });
  await listRules(b.id);
  await prisma.automationRule.update({ where: { businessId_type: { businessId: b.id, type: "PAYMENT_REMINDER" } }, data: { enabled: true } });

  const products = await Promise.all(
    [
      { name: "Aashirvaad Atta 5kg", category: "Atta & Rice", unit: "bag", price: 24500, mrp: 29000, hsnCode: "1101", gstRate: 5, stock: 40, lowStockAt: 10 },
      { name: "India Gate Basmati Rice 1kg", category: "Atta & Rice", unit: "kg", price: 13500, mrp: 16000, hsnCode: "1006", gstRate: 5, stock: 60, lowStockAt: 15 },
      { name: "Fortune Sunflower Oil 1L", category: "Oil & Ghee", unit: "pcs", price: 14000, mrp: 16500, hsnCode: "1512", gstRate: 5, stock: 8, lowStockAt: 10 },
      { name: "Amul Ghee 1L", category: "Oil & Ghee", unit: "pcs", price: 55000, mrp: 63000, hsnCode: "0405", gstRate: 5, stock: 15, lowStockAt: 5 },
      { name: "Tata Salt 1kg", category: "Masala & Salt", unit: "pcs", price: 2500, mrp: 2800, hsnCode: "2501", gstRate: 0, stock: 100, lowStockAt: 20 },
      { name: "Toor Dal 1kg", category: "Dal & Pulses", unit: "kg", price: 15000, mrp: 17500, hsnCode: "0713", gstRate: 0, stock: 50, lowStockAt: 10 },
      { name: "Surf Excel 1kg", category: "Cleaning", unit: "pcs", price: 11000, mrp: 13000, hsnCode: "3402", gstRate: 18, stock: 25, lowStockAt: 5 },
      { name: "Colgate 200g", category: "Personal Care", unit: "pcs", price: 9500, mrp: 11000, hsnCode: "3306", gstRate: 18, stock: 30, lowStockAt: 5 },
      { name: "Parle-G 800g", category: "Snacks", unit: "pcs", price: 8000, mrp: 9000, hsnCode: "1905", gstRate: 5, stock: 45, lowStockAt: 10 },
      { name: "Tata Tea Gold 500g", category: "Tea & Coffee", unit: "pcs", price: 27000, mrp: 31000, hsnCode: "0902", gstRate: 5, stock: 20, lowStockAt: 5 },
    ].map((p) => prisma.product.create({ data: { ...p, businessId: b.id } })),
  );

  const customers = await Promise.all(
    [
      { name: "Ramesh Kumar", phone: "+919000000001", tags: ["regular"], address: "Sector 5, Malviya Nagar" },
      { name: "Sunita Devi", phone: "+919000000002", tags: ["regular", "wholesale"] },
      { name: "Gupta Tea Stall", phone: "+919000000003", tags: ["wholesale"], gstin: "08PQRSX6789K1Z2" },
      { name: "Mohit Verma", phone: "+919000000004", tags: [] },
      { name: "Anita Sharma", phone: "+919000000005", tags: ["regular"] },
      { name: "Vikas Meena", phone: "+919000000006", tags: [] },
    ].map((c) => prisma.customer.create({ data: { ...c, businessId: b.id, publicId: publicId() } })),
  );
  const [ramesh, sunita, gupta, mohit, anita, vikas] = customers;

  // khata entries
  const entries: [typeof ramesh, "GAVE" | "GOT", number, string, number][] = [
    [ramesh, "GAVE", 120000, "Monthly ration", 20],
    [ramesh, "GOT", 50000, "Cash", 12],
    [ramesh, "GAVE", 35000, "Doodh, bread", 4],
    [sunita, "GAVE", 280000, "Shaadi ka saaman", 15],
    [sunita, "GOT", 100000, "UPI", 7],
    [mohit, "GAVE", 45000, "Ration", 9],
    [anita, "GAVE", 60000, "Ration", 6],
    [anita, "GOT", 60000, "UPI", 2],
    [vikas, "GOT", 20000, "Advance", 3],
  ];
  for (const [c, type, amount, note, ago] of entries) {
    await prisma.$transaction((tx) => addEntry(tx, { businessId: b.id, customerId: c.id, type, amount, note, date: days(ago) }));
  }

  const p = (name: string) => products.find((x) => x.name.startsWith(name))!;
  const line = (name: string, qty: number) => {
    const prod = p(name);
    return { productId: prod.id, name: prod.name, hsnCode: prod.hsnCode, unit: prod.unit, qty, unitPrice: prod.price, gstRate: prod.gstRate };
  };
  const fresh = () => prisma.business.findUniqueOrThrow({ where: { id: b.id } });

  await createInvoice(await fresh(), { customerId: gupta.id, items: [line("Tata Tea", 10), line("Parle-G", 12)], pricesIncludeTax: false, paidAmount: 0, date: days(5), sendWhatsApp: false });
  await createInvoice(await fresh(), { customerId: ramesh.id, items: [line("Aashirvaad", 1), line("Toor Dal", 2), line("Tata Salt", 1)], pricesIncludeTax: false, paidAmount: 30000, date: days(2), sendWhatsApp: false });
  await createInvoice(await fresh(), { customerName: "Walk-in customer", items: [line("Surf Excel", 2), line("Colgate", 1)], pricesIncludeTax: false, paidAmount: 37200, paymentMode: "UPI", sendWhatsApp: false });
  await createInvoice(await fresh(), { customerId: anita.id, items: [line("Amul Ghee", 1), line("India Gate", 2)], pricesIncludeTax: false, paidAmount: 86100, paymentMode: "CASH", sendWhatsApp: false });

  await prisma.order.create({
    data: {
      businessId: b.id,
      number: 1001,
      customerName: "Pooja Jain",
      customerPhone: "+919000000007",
      address: "B-24, Shanti Nagar",
      total: 2 * Math.round(24500 * 1.05) + Math.round(14000 * 1.05),
      items: {
        create: [
          { productId: p("Aashirvaad").id, name: p("Aashirvaad").name, qty: 2, price: Math.round(24500 * 1.05), total: 2 * Math.round(24500 * 1.05) },
          { productId: p("Fortune").id, name: p("Fortune").name, qty: 1, price: Math.round(14000 * 1.05), total: Math.round(14000 * 1.05) },
        ],
      },
    },
  });

  await prisma.campaign.create({
    data: {
      businessId: b.id,
      name: "Diwali Offer 2026",
      message: "🪔 Shubh Deepawali {name} ji!\n{business} par sabhi products par *10% chhoot*! 🎁\nAbhi order karein: {store}",
      audience: "ALL",
      status: "DRAFT",
    },
  });

  const plans = [
    {
      code: "FREE" as const,
      name: "Free",
      tagline: "Try Depioro AI on 1 business",
      monthlyPrice: 0,
      annualPrice: 0,
      monthlyCredits: 50,
      maxBusinesses: 1,
      sortOrder: 0,
      features: ["50 AI credits / month", "1 business profile", "Google Score & basic audit", "Manual social poster studio"],
    },
    {
      code: "STARTER" as const,
      name: "Starter",
      tagline: "For growing local shops & clinics",
      monthlyPrice: 49900,
      annualPrice: 499000,
      monthlyCredits: 300,
      maxBusinesses: 1,
      sortOrder: 1,
      features: ["300 AI credits / month", "AI Review Replies", "Daily AI Content Agent", "WhatsApp & Store ordering"],
    },
    {
      code: "PROFESSIONAL" as const,
      name: "Professional",
      tagline: "Full autopilot for serious growth",
      monthlyPrice: 129900,
      annualPrice: 1299000,
      monthlyCredits: 1200,
      maxBusinesses: 3,
      sortOrder: 2,
      features: ["1,200 AI credits / month", "Up to 3 business profiles", "Facebook, Instagram & Google auto-posting", "Competitor & Keyword tracking"],
    },
    {
      code: "BUSINESS" as const,
      name: "Business",
      tagline: "For multi-branch brands & agencies",
      monthlyPrice: 299900,
      annualPrice: 2999000,
      monthlyCredits: 5000,
      maxBusinesses: 10,
      sortOrder: 3,
      features: ["5,000 AI credits / month", "Up to 10 business profiles", "Priority AI generation & support", "Full analytics & PDF reports"],
    },
  ];
  for (const plan of plans) {
    await prisma.plan.upsert({ where: { code: plan.code }, update: plan, create: plan });
  }
  const freePlan = await prisma.plan.findUniqueOrThrow({ where: { code: "FREE" } });
  await prisma.subscription.create({
    data: {
      businessId: b.id,
      planId: freePlan.id,
      billingCycle: "MONTHLY",
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: "credit_costs" },
    update: {},
    create: {
      key: "credit_costs",
      value: { AI_POST: 2, AI_REWRITE: 1, AI_AUDIT: 3, AI_REPLY: 1, AI_CHAT: 1, AI_COMPETITOR: 2, AI_KEYWORDS: 2 },
    },
  });
  await prisma.systemSetting.upsert({
    where: { key: "platform_config" },
    update: {},
    create: {
      key: "platform_config",
      value: { maintenanceMode: false, announcementBanner: "", supportEmail: "support@depioro.ai", defaultFreeCredits: 50 },
    },
  });

  // let background automation hooks finish before disconnecting
  await new Promise((r) => setTimeout(r, 1500));
  console.log(`✅ Demo data ready. Log in with mobile 9999999999 (store: /s/${b.storeSlug})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
