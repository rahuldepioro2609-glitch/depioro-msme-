import type { EntryType, Prisma } from "@prisma/client";
import { prisma } from "../db.js";

type Tx = Prisma.TransactionClient;

/** Balance = everything given on credit − everything received. Positive → customer owes us. */
export async function recomputeBalance(customerId: string, tx: Tx = prisma) {
  const sums = await tx.ledgerEntry.groupBy({
    by: ["type"],
    where: { customerId },
    _sum: { amount: true },
  });
  const gave = sums.find((s) => s.type === "GAVE")?._sum.amount ?? 0;
  const got = sums.find((s) => s.type === "GOT")?._sum.amount ?? 0;
  return tx.customer.update({ where: { id: customerId }, data: { balance: gave - got } });
}

export async function addEntry(
  tx: Tx,
  data: {
    businessId: string;
    customerId: string;
    type: EntryType;
    amount: number;
    note?: string | null;
    date?: Date;
    invoiceId?: string | null;
  },
) {
  const entry = await tx.ledgerEntry.create({
    data: { ...data, note: data.note ?? null, date: data.date ?? new Date() },
  });
  if (data.type === "GOT") {
    // a payment resets the reminder escalation counter
    await tx.customer.update({ where: { id: data.customerId }, data: { remindersSent: 0 } });
  }
  const customer = await recomputeBalance(data.customerId, tx);
  return { entry, customer };
}
