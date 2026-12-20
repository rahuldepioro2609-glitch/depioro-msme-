#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const DIST_ASSETS = path.resolve(process.cwd(), "web/dist/assets");
const BUDGET = {
  entryRawKb: 420,
  entryGzipKb: 140,
  maxChunkRawKb: 650,
  totalCssRawKb: 140,
};

function toKb(bytes) {
  return Math.round((bytes / 1024) * 100) / 100;
}

const files = readdirSync(DIST_ASSETS).filter((f) => f.endsWith(".js") || f.endsWith(".css"));
const assets = files.map((file) => {
  const fullPath = path.join(DIST_ASSETS, file);
  const rawBytes = statSync(fullPath).size;
  const gzipBytes = gzipSync(readFileSync(fullPath)).length;
  return { file, rawKb: toKb(rawBytes), gzipKb: toKb(gzipBytes) };
});

const jsAssets = assets.filter((a) => a.file.endsWith(".js"));
const cssAssets = assets.filter((a) => a.file.endsWith(".css"));
const entry = jsAssets.find((a) => /^index-.*\.js$/.test(a.file));
const maxChunk = jsAssets.reduce((best, cur) => (!best || cur.rawKb > best.rawKb ? cur : best), null);
const totalCssRawKb = Math.round(cssAssets.reduce((sum, a) => sum + a.rawKb, 0) * 100) / 100;

const violations = [];
if (!entry) violations.push("Missing entry bundle index-*.js in web/dist/assets");
if (entry && entry.rawKb > BUDGET.entryRawKb) {
  violations.push(`Entry raw ${entry.rawKb} kB > ${BUDGET.entryRawKb} kB (${entry.file})`);
}
if (entry && entry.gzipKb > BUDGET.entryGzipKb) {
  violations.push(`Entry gzip ${entry.gzipKb} kB > ${BUDGET.entryGzipKb} kB (${entry.file})`);
}
if (maxChunk && maxChunk.rawKb > BUDGET.maxChunkRawKb) {
  violations.push(`Largest chunk ${maxChunk.file} (${maxChunk.rawKb} kB) > ${BUDGET.maxChunkRawKb} kB`);
}
if (totalCssRawKb > BUDGET.totalCssRawKb) {
  violations.push(`Total CSS ${totalCssRawKb} kB > ${BUDGET.totalCssRawKb} kB`);
}

console.log(
  JSON.stringify(
    {
      entryFile: entry?.file ?? null,
      entryRawKb: entry?.rawKb ?? 0,
      entryGzipKb: entry?.gzipKb ?? 0,
      maxChunkFile: maxChunk?.file ?? null,
      maxChunkRawKb: maxChunk?.rawKb ?? 0,
      totalCssRawKb,
      budget: BUDGET,
      passed: violations.length === 0,
      violations,
    },
    null,
    2,
  ),
);

if (violations.length > 0) {
  process.exit(1);
}
