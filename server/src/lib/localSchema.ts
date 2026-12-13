/**
 * Local Schema Markup (JSON-LD) generator & storefront on-page SEO readiness auditor.
 * Produces Schema.org LocalBusiness (with subtype detection), OfferCatalog, and FAQPage @graph.
 */

export interface LocalSchemaProductInput {
  name: string;
  description?: string | null;
  pricePaise: number;
  inStock?: boolean;
  imageUrl?: string | null;
}

export interface LocalSchemaFaqInput {
  question: string;
  answer: string;
}

export interface LocalSchemaInput {
  name: string;
  category?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  description?: string | null;
  storeTagline?: string | null;
  storeUrl: string;
  websiteUrl?: string | null;
  logoUrl?: string | null;
  coverUrl?: string | null;
  lat?: number | null;
  lng?: number | null;
  googleMapsUrl?: string | null;
  businessHours?: unknown;
  socialLinks?: { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null;
  rating?: number | null;
  reviewCount?: number;
  keywords?: string[];
  products?: LocalSchemaProductInput[];
  faqs?: LocalSchemaFaqInput[];
}

export interface SchemaAuditCheck {
  key: string;
  label: string;
  passed: boolean;
  tip: string;
}

export interface LocalSchemaBundle {
  schemaType: string;
  meta: {
    title: string;
    description: string;
    canonicalUrl: string;
    ogTitle: string;
    ogDescription: string;
    ogImage: string | null;
    keywords: string[];
  };
  jsonLd: Record<string, unknown>;
  scriptTag: string;
  audit: {
    score: number;
    passedCount: number;
    totalChecks: number;
    checks: SchemaAuditCheck[];
  };
}

const SCHEMA_TYPE_RULES: [RegExp, string][] = [
  [/bakery|cake|sweet|mithai|pastry/i, "Bakery"],
  [/kirana|grocery|supermarket|provision|mart|dairy/i, "GroceryStore"],
  [/restaurant|cafe|dhaba|food|biryani|pizza|chai|coffee/i, "Restaurant"],
  [/pharmacy|medical|chemist|medicine/i, "Pharmacy"],
  [/salon|parlour|parlor|spa|beauty|barber/i, "BeautySalon"],
  [/hardware|paint|plumb|electrical|cement/i, "HardwareStore"],
  [/cloth|garment|boutique|saree|fashion|apparel|textile/i, "ClothingStore"],
  [/mobile|electronic|computer|laptop|repair|gadget/i, "ElectronicsStore"],
  [/clinic|doctor|dental|hospital|physio|diagnostic/i, "MedicalClinic"],
  [/auto|car|bike|garage|tyre|tire|wash|detail/i, "AutoRepair"],
  [/jewel|gold|silver|diamond/i, "JewelryStore"],
  [/gym|fitness|yoga/i, "HealthClub"],
  [/school|coaching|tuition|academy|institute/i, "EducationalOrganization"],
  [/shop|store|traders|enterprises|retail/i, "Store"],
];

export function resolveSchemaBusinessType(category?: string | null): string {
  const cat = (category ?? "").trim();
  if (!cat) return "LocalBusiness";
  for (const [pattern, schemaType] of SCHEMA_TYPE_RULES) {
    if (pattern.test(cat)) return schemaType;
  }
  return "LocalBusiness";
}

const DAY_SCHEMA_NAMES: Record<string, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

function buildOpeningHoursSpec(businessHours: unknown): Record<string, unknown>[] {
  if (!businessHours || typeof businessHours !== "object") return [];
  const obj = businessHours as Record<string, { open?: string; close?: string; closed?: boolean }>;
  const specs: Record<string, unknown>[] = [];
  for (const [k, dayName] of Object.entries(DAY_SCHEMA_NAMES)) {
    const row = obj[k];
    if (!row || row.closed) continue;
    if (typeof row.open === "string" && typeof row.close === "string" && row.open && row.close) {
      specs.push({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: dayName,
        opens: row.open,
        closes: row.close,
      });
    }
  }
  return specs;
}

function clampText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/** Safely serialize JSON-LD into a <script> tag while neutralizing </script> injection. */
export function buildJsonLdScriptTag(jsonLd: Record<string, unknown>): string {
  const safeJson = JSON.stringify(jsonLd, null, 2).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">\n${safeJson}\n</script>`;
}

export function buildLocalSeoSchemaBundle(input: LocalSchemaInput): LocalSchemaBundle {
  const schemaType = resolveSchemaBusinessType(input.category);
  const categoryLabel = (input.category ?? "Local Business").trim();
  const cityLabel = (input.city ?? "").trim();

  const rawTitle = cityLabel
    ? `${input.name} — ${categoryLabel} in ${cityLabel}`
    : `${input.name} — ${categoryLabel}`;
  const title = clampText(rawTitle, 60);

  const fallbackDesc = cityLabel
    ? `Visit ${input.name} in ${cityLabel} for ${categoryLabel.toLowerCase()}. Check timings, contact details, and order online.`
    : `Visit ${input.name} for ${categoryLabel.toLowerCase()}. Check timings, contact details, and order online.`;
  const description = clampText(input.description || input.storeTagline || fallbackDesc, 158);

  const canonicalUrl = input.websiteUrl?.trim() || input.storeUrl;
  const ogImage = input.coverUrl || input.logoUrl || null;

  const sameAs = [
    input.googleMapsUrl,
    input.socialLinks?.instagram,
    input.socialLinks?.facebook,
    input.socialLinks?.youtube,
  ].filter((u): u is string => typeof u === "string" && u.trim().length > 0);

  const openingHoursSpecification = buildOpeningHoursSpec(input.businessHours);

  const localBusinessNode: Record<string, unknown> = {
    "@type": schemaType,
    "@id": `${canonicalUrl}#business`,
    name: input.name,
    url: canonicalUrl,
    description,
    ...(input.phone ? { telephone: input.phone } : {}),
    ...(input.email ? { email: input.email } : {}),
    ...(input.logoUrl ? { logo: input.logoUrl } : {}),
    ...(ogImage ? { image: ogImage } : {}),
    ...(input.address || input.city || input.pincode
      ? {
          address: {
            "@type": "PostalAddress",
            ...(input.address ? { streetAddress: input.address } : {}),
            ...(input.city ? { addressLocality: input.city } : {}),
            ...(input.pincode ? { postalCode: input.pincode } : {}),
            addressCountry: "IN",
          },
        }
      : {}),
    ...(input.lat != null && input.lng != null
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: input.lat,
            longitude: input.lng,
          },
        }
      : {}),
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(input.rating != null && (input.reviewCount ?? 0) > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(input.rating * 10) / 10,
            reviewCount: input.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  const validProducts = (input.products ?? []).filter((p) => p.name.trim().length > 0).slice(0, 12);
  if (validProducts.length > 0) {
    localBusinessNode.hasOfferCatalog = {
      "@type": "OfferCatalog",
      name: `${input.name} Catalog`,
      itemListElement: validProducts.map((p) => ({
        "@type": "Offer",
        priceCurrency: "INR",
        price: (Math.max(0, p.pricePaise) / 100).toFixed(2),
        availability: p.inStock === false ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
        itemOffered: {
          "@type": "Product",
          name: p.name.trim(),
          ...(p.description ? { description: clampText(p.description, 160) } : {}),
          ...(p.imageUrl ? { image: p.imageUrl } : {}),
        },
      })),
    };
  }

  const graph: Record<string, unknown>[] = [localBusinessNode];

  const validFaqs = (input.faqs ?? [])
    .filter((f) => f.question.trim().length > 0 && f.answer.trim().length > 0)
    .slice(0, 10);
  if (validFaqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${canonicalUrl}#faq`,
      mainEntity: validFaqs.map((f) => ({
        "@type": "Question",
        name: f.question.trim(),
        acceptedAnswer: {
          "@type": "Answer",
          text: f.answer.trim(),
        },
      })),
    });
  }

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@graph": graph,
  };

  const checks: SchemaAuditCheck[] = [
    {
      key: "nap_address",
      label: "Complete PostalAddress (Street, City, PIN)",
      passed: Boolean(input.address && input.city && input.pincode),
      tip: "Add street address, city, and 6-digit PIN code in Settings → Business Profile.",
    },
    {
      key: "phone",
      label: "Verified telephone in LocalBusiness",
      passed: Boolean(input.phone && input.phone.trim().length >= 10),
      tip: "Ensure your primary business phone number is saved.",
    },
    {
      key: "geo",
      label: "GeoCoordinates (Latitude & Longitude)",
      passed: input.lat != null && input.lng != null,
      tip: "Link your Google Place in the Google Score tab to populate exact map coordinates.",
    },
    {
      key: "hours",
      label: "OpeningHoursSpecification",
      passed: openingHoursSpecification.length > 0,
      tip: "Set your weekly shop timings in Settings → Business Profile or GBP Optimization.",
    },
    {
      key: "description",
      label: "SEO Meta Description / Tagline",
      passed: Boolean((input.description && input.description.trim().length >= 30) || input.storeTagline),
      tip: "Write a 1–2 sentence business description with your city and main services.",
    },
    {
      key: "image",
      label: "Brand Logo or Cover Image",
      passed: Boolean(input.logoUrl || input.coverUrl),
      tip: "Upload a logo or cover photo in Settings → Brand Profile.",
    },
    {
      key: "same_as",
      label: "Social & Maps sameAs Authority Links",
      passed: sameAs.length > 0,
      tip: "Add your Google Maps URL, Instagram, or Facebook page to build entity trust.",
    },
    {
      key: "rating",
      label: "AggregateRating Rich Snippet",
      passed: Boolean(input.rating != null && (input.reviewCount ?? 0) > 0),
      tip: "Sync Google reviews so search engines can display star ratings.",
    },
    {
      key: "catalog",
      label: "Product OfferCatalog Schema (INR)",
      passed: validProducts.length > 0,
      tip: "Add active products to your online store to unlock product rich results.",
    },
    {
      key: "faq",
      label: "FAQPage Structured Data",
      passed: validFaqs.length > 0,
      tip: "Publish answers in GBP Q&A Manager to generate FAQ rich results.",
    },
  ];

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);

  return {
    schemaType,
    meta: {
      title,
      description,
      canonicalUrl,
      ogTitle: title,
      ogDescription: description,
      ogImage,
      keywords: (input.keywords ?? []).slice(0, 8),
    },
    jsonLd,
    scriptTag: buildJsonLdScriptTag(jsonLd),
    audit: {
      score,
      passedCount,
      totalChecks: checks.length,
      checks,
    },
  };
}
