/** ₹ formatting with Indian digit grouping (1,23,456.50). */
export function rupees(paise: number): string {
  const value = paise / 100;
  return (
    "₹" +
    value.toLocaleString("en-IN", {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}

export function dateIN(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
