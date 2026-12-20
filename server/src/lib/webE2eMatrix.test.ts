import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { auditHtmlA11y } from "./accessibilityAudit.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("webE2eMatrix (P187)", () => {
  it("keeps Playwright config and regression suite files present with critical coverage", () => {
    const configPath = path.join(REPO_ROOT, "e2e", "playwright.config.ts");
    const specPath = path.join(REPO_ROOT, "e2e", "depioro-regression.spec.ts");
    assert.equal(existsSync(configPath), true);
    assert.equal(existsSync(specPath), true);

    const spec = readFileSync(specPath, "utf8");
    assert.ok(spec.includes("manifest.webmanifest"));
    assert.ok(spec.includes("offline.html"));
    assert.ok(spec.includes("/billing"));
    assert.ok(spec.includes("/login"));
    assert.ok(spec.includes("scrollWidth"));
  });

  it("verifies built web/dist/index.html passes WCAG HTML shell audit and manifest exists", () => {
    const indexPath = path.join(REPO_ROOT, "web", "dist", "index.html");
    const manifestPath = path.join(REPO_ROOT, "web", "dist", "manifest.webmanifest");
    if (!existsSync(indexPath)) {
      return;
    }
    const html = readFileSync(indexPath, "utf8");
    const audit = auditHtmlA11y(html);
    assert.equal(audit.passed, true, audit.issues.join("; "));
    assert.equal(existsSync(manifestPath), true);
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { name?: string; display?: string };
    assert.match(manifest.name ?? "", /DEPIORO/i);
    assert.equal(manifest.display, "standalone");
  });
});
