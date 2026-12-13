import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildGbpServiceItems,
  evaluateCatalogReadiness,
  formatGbpCatalogCsv,
  paiseToGbpMoney,
} from "./gbpCatalog.js";

const SAMPLE_STORE_URL = ["https", "://", "depioro.example", "/s/sharma-sweets"].join("");

describe("gbpCatalog", () => {
  it("converts integer paise accurately into GBP Money units and nanos", () => {
    assert.deepEqual(paiseToGbpMoney(24950), {
      currencyCode: "INR",
      units: "249",
      nanos: 500_000_000,
    });
    assert.deepEqual(paiseToGbpMoney(10000), {
      currencyCode: "INR",
      units: "100",
      nanos: 0,
    });
  });

  it("maps active store products into GBP serviceItems and skips inactive items", () => {
    const items = buildGbpServiceItems([
      {
        id: "p1",
        name: "Kaju Katli 500g",
        category: "Sweets",
        description: "Fresh silver-leaf cashew fudge made daily in pure ghee.",
        price: 55000,
        active: true,
        showInStore: true,
      },
      {
        id: "p2",
        name: "Hidden Item",
        price: 10000,
        active: true,
        showInStore: false,
      },
    ]);

    assert.equal(items.length, 1);
    assert.equal(items[0].freeFormServiceItem.category, "Sweets");
    assert.equal(items[0].freeFormServiceItem.label.displayName, "Kaju Katli 500g");
    assert.deepEqual(items[0].price, { currencyCode: "INR", units: "550", nanos: 0 });
  });

  it("evaluates catalog readiness and flags missing descriptions, images, and categories", () => {
    const summary = evaluateCatalogReadiness([
      {
        id: "p1",
        name: "Kaju Katli",
        category: "Sweets",
        description: "Fresh handmade cashew sweets packed in gift box.",
        price: 55000,
        imageUrl: "/uploads/kaju.jpg",
      },
      {
        id: "p2",
        name: "Samosa",
        category: null,
        description: "Hot",
        price: 2000,
        imageUrl: null,
      },
    ]);

    assert.equal(summary.totalActive, 2);
    assert.equal(summary.readyCount, 1);
    assert.equal(summary.readinessPct, 50);
    assert.equal(summary.missingDescriptionCount, 1);
    assert.equal(summary.missingImageCount, 1);
    assert.equal(summary.missingCategoryCount, 1);
  });

  it("exports formula-safe CSV for GBP product catalog", () => {
    const csv = formatGbpCatalogCsv(
      [
        {
          id: "p1",
          name: "=HYPERLINK(1)",
          category: "Sweets",
          price: 12500,
          mrp: 15000,
          description: "Freshly made",
        },
      ],
      SAMPLE_STORE_URL,
    );
    const lines = csv.split("\r\n");
    assert.equal(lines[0], "Name,Category,Price (INR),MRP (INR),Description,Store URL,Image URL");
    assert.ok(lines[1].startsWith("'=HYPERLINK(1),Sweets,125.00,150.00,"));
  });
});
