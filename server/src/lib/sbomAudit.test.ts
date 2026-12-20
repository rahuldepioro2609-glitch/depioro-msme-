import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("sbomAudit (P189)", () => {
  it("generates a valid CycloneDX 1.5 SBOM summary with zero insecure non-HTTPS tarballs", () => {
    const scriptPath = path.join(REPO_ROOT, "scripts", "generate-sbom.mjs");
    const stdout = execFileSync(process.execPath, [scriptPath, "--check"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
    });
    const summary = JSON.parse(stdout) as {
      bomFormat: string;
      specVersion: string;
      directComponentCount: number;
      totalLockEntries: number;
      integrityPresent: number;
      insecureResolvedCount: number;
      passed: boolean;
    };
    assert.equal(summary.bomFormat, "CycloneDX");
    assert.equal(summary.specVersion, "1.5");
    assert.ok(summary.directComponentCount >= 10);
    assert.ok(summary.totalLockEntries > 0);
    assert.equal(summary.insecureResolvedCount, 0);
    assert.equal(summary.passed, true);
  });
});
