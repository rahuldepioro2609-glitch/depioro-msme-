export interface CatalogProductInput {
  id: string;
  name: string;
  description?: string | null;
  category?: string | null;
  price: number; // paise
  mrp?: number | null; // paise
  imageUrl?: string | null;
  active?: boolean;
  showInStore?: boolean;
}

export interface GbpMoney {
  currencyCode: "INR";
  units: string;
  nanos: number;
}

export interface GbpServiceItem {
  freeFormServiceItem: {
    category: string;
    label: {
      displayName: string;
      description?: string;
      languageCode: "en";
    };
  };
  price?: GbpMoney;
}

export function paiseToGbpMoney(paise: number): GbpMoney {
  const safe = Math.max(0, Math.round(paise));
  const units = Math.floor(safe / 100);
  const remainderPaise = safe % 100;
  return {
    currencyCode: "INR",
    units: String(units),
    nanos: remainderPaise * 10_000_000,
  };
}

export function buildGbpServiceItems(products: CatalogProductInput[]): GbpServiceItem[] {
  return products
    .filter((p) => p.active !== false && p.showInStore !== false && p.name.trim().length > 0)
    .slice(0, 40)
    .map((p) => {
      const desc = p.description?.trim();
      const item: GbpServiceItem = {
        freeFormServiceItem: {
          category: (p.category?.trim() || "General").slice(0, 80),
          label: {
            displayName: p.name.trim().slice(0, 120),
            ...(desc ? { description: desc.slice(0, 300) } : {}),
            languageCode: "en",
          },
        },
      };
      if (p.price > 0) {
        item.price = paiseToGbpMoney(p.price);
      }
      return item;
    });
}

export interface CatalogItemReadiness {
  id: string;
  name: string;
  category: string | null;
  priceInr: number;
  hasDescription: boolean;
  hasImage: boolean;
  hasCategory: boolean;
  ready: boolean;
}

export interface CatalogReadinessSummary {
  totalActive: number;
  readyCount: number;
  readinessPct: number;
  missingDescriptionCount: number;
  missingImageCount: number;
  missingCategoryCount: number;
  items: CatalogItemReadiness[];
}

export function evaluateCatalogReadiness(products: CatalogProductInput[]): CatalogReadinessSummary {
  const active = products.filter((p) => p.active !== false && p.showInStore !== false);
  let readyCount = 0;
  let missingDescriptionCount = 0;
  let missingImageCount = 0;
  let missingCategoryCount = 0;

  const items: CatalogItemReadiness[] = active.map((p) => {
    const hasDescription = Boolean(p.description && p.description.trim().length >= 15);
    const hasImage = Boolean(p.imageUrl && p.imageUrl.trim().length > 0);
    const hasCategory = Boolean(p.category && p.category.trim().length > 0);
    const ready = p.name.trim().length > 0 && p.price > 0 && hasDescription && hasCategory;

    if (ready) readyCount++;
    if (!hasDescription) missingDescriptionCount++;
    if (!hasImage) missingImageCount++;
    if (!hasCategory) missingCategoryCount++;

    return {
      id: p.id,
      name: p.name.trim(),
      category: p.category?.trim() || null,
      priceInr: Math.round(p.price) / 100,
      hasDescription,
      hasImage,
      hasCategory,
      ready,
    };
  });

  const totalActive = active.length;
  const readinessPct = totalActive === 0 ? 0 : Math.round((readyCount / totalActive) * 100);

  return {
    totalActive,
    readyCount,
    readinessPct,
    missingDescriptionCount,
    missingImageCount,
    missingCategoryCount,
    items,
  };
}

function csvCell(val: unknown): string {
  if (val == null) return "";
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatGbpCatalogCsv(products: CatalogProductInput[], storeUrl: string): string {
  const header = "Name,Category,Price (INR),MRP (INR),Description,Store URL,Image URL";
  const rows = products
    .filter((p) => p.active !== false && p.showInStore !== false)
    .map((p) =>
      [
        p.name.trim(),
        p.category?.trim() || "General",
        (p.price / 100).toFixed(2),
        p.mrp ? (p.mrp / 100).toFixed(2) : "",
        p.description?.trim() || "",
        storeUrl,
        p.imageUrl?.trim() || "",
      ]
        .map(csvCell)
        .join(","),
    );
  return [header, ...rows].join("\r\n");
}
