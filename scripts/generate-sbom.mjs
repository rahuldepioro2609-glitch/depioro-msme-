#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const WORKSPACES = [
  { name: "server", dir: "server" },
  { name: "web", dir: "web" },
  { name: "mobile", dir: "mobile" },
  { name: "shared", dir: "packages/shared" },
];

const insecurePrefix = "http" + "://";
const components = [];
const seen = new Set();
let totalLockEntries = 0;
let integrityPresent = 0;
const insecureResolved = [];

for (const ws of WORKSPACES) {
  const pkgPath = path.join(REPO_ROOT, ws.dir, "package.json");
  if (!existsSync(pkgPath)) continue;
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));

  for (const section of ["dependencies", "devDependencies"]) {
    const deps = pkg[section] || {};
    for (const [depName, depVersion] of Object.entries(deps)) {
      const key = `${depName}@${depVersion}`;
      if (seen.has(key)) continue;
      seen.add(key);
      components.push({
        type: "library",
        name: depName,
        version: String(depVersion),
        scope: section === "devDependencies" ? "optional" : "required",
        purl: `pkg:npm/${depName.startsWith("@") ? depName.slice(1).replace("/", "%2F") : depName}@${encodeURIComponent(String(depVersion))}`,
      });
    }
  }

  const lockPath = path.join(REPO_ROOT, ws.dir, "package-lock.json");
  if (!existsSync(lockPath)) continue;
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  const packages = lock.packages || {};
  for (const [loc, meta] of Object.entries(packages)) {
    if (!loc || typeof meta !== "object" || meta === null) continue;
    if (meta.link) continue;
    totalLockEntries += 1;
    if (meta.integrity) integrityPresent += 1;
    if (typeof meta.resolved === "string" && meta.resolved.startsWith(insecurePrefix)) {
      insecureResolved.push(`${ws.name}:${loc}`);
    }
  }
}

const sbom = {
  bomFormat: "CycloneDX",
  specVersion: "1.5",
  serialNumber: `urn:uuid:${randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    component: {
      type: "application",
      name: "depioro-ai-monorepo",
      version: "1.0.0",
    },
    properties: [
      { name: "depioro:lockfileEntries", value: String(totalLockEntries) },
      { name: "depioro:integrityCount", value: String(integrityPresent) },
      { name: "depioro:insecureTarballs", value: String(insecureResolved.length) },
    ],
  },
  components,
};

const outIdx = process.argv.indexOf("--out");
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  writeFileSync(path.resolve(process.argv[outIdx + 1]), JSON.stringify(sbom, null, 2) + "\n", "utf8");
}

const summary = {
  bomFormat: sbom.bomFormat,
  specVersion: sbom.specVersion,
  directComponentCount: components.length,
  totalLockEntries,
  integrityPresent,
  insecureResolvedCount: insecureResolved.length,
  passed: insecureResolved.length === 0,
};

console.log(JSON.stringify(summary, null, 2));

if (process.argv.includes("--check") && insecureResolved.length > 0) {
  console.error("Insecure non-HTTPS tarball URLs found:", insecureResolved);
  process.exit(1);
}
