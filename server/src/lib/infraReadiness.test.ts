import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { auditProductionBlueprint } from "./infraReadiness.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("infraReadiness (P191)", () => {
  it("validates render.production.yaml covers web/worker split, Postgres 17, Redis, R2, and dedicated keys", () => {
    const blueprintPath = path.join(REPO_ROOT, "render.production.yaml");
    assert.equal(existsSync(blueprintPath), true);
    const yaml = readFileSync(blueprintPath, "utf8");
    const audit = auditProductionBlueprint(yaml);
    const failed = audit.checks.filter((c) => !c.passed).map((c) => c.id);
    assert.equal(audit.passed, true, `Failed blueprint checks: ${failed.join(", ")}`);
  });

  it("flags incomplete blueprints missing worker or encryption key separation", () => {
    const bad = "services:\n  - name: depioro-prod-web\n";
    const audit = auditProductionBlueprint(bad);
    assert.equal(audit.passed, false);
    assert.ok(audit.checks.some((c) => !c.passed && c.id === "dedicated_token_key"));
    assert.ok(audit.checks.some((c) => !c.passed && c.id === "worker_service"));
  });
});
