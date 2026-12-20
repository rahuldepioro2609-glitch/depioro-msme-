import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createBackupManifest,
  DEFAULT_BACKUP_POLICY,
  evaluateRestoreDrill,
  normalizeBackupPolicy,
  selectExpiredBackups,
  verifyBackupPayloadChecksum,
} from "./backupRecovery.js";

describe("P177 backupRecovery", () => {
  it("creates SHA-256 manifests and detects tampered payloads", () => {
    const payload = Buffer.from("PGDMP_SAMPLE_BACKUP_BYTES_2026");
    const manifest = createBackupManifest({
      backupId: "bk_20261220_01",
      payload,
      schemaVersion: "20261220_p171_indexes",
    });

    assert.equal(manifest.sizeBytes, payload.byteLength);
    assert.equal(manifest.verified, true);
    assert.equal(verifyBackupPayloadChecksum(payload, manifest.sha256), true);
    assert.equal(verifyBackupPayloadChecksum(Buffer.from("TAMPERED"), manifest.sha256), false);
  });

  it("grades a compliant restore drill as A and flags RTO/RPO/parity breaches", () => {
    const manifest = createBackupManifest({
      backupId: "bk_ok",
      payload: "ok-bytes",
      schemaVersion: "v1",
    });

    const good = evaluateRestoreDrill({
      drillId: "drill_01",
      backup: manifest,
      checksumMatched: true,
      restoreDurationSec: 420,
      pitrTargetLagMinutes: 5,
      tableChecks: [
        { table: "User", expectedRows: 120, restoredRows: 120 },
        { table: "Invoice", expectedRows: 4500, restoredRows: 4500 },
      ],
    });
    assert.equal(good.passed, true);
    assert.equal(good.grade, "A");
    assert.equal(good.findings.length, 0);

    const bad = evaluateRestoreDrill({
      drillId: "drill_02",
      backup: manifest,
      checksumMatched: true,
      restoreDurationSec: 5400,
      pitrTargetLagMinutes: 45,
      tableChecks: [{ table: "Invoice", expectedRows: 4500, restoredRows: 4490 }],
    });
    assert.equal(bad.passed, false);
    assert.equal(bad.rtoPassed, false);
    assert.equal(bad.rpoPassed, false);
    assert.equal(bad.rowParityPassed, false);
    assert.equal(bad.grade, "D");
    assert.equal(bad.mismatchedTables.length, 1);
  });

  it("prunes expired snapshots while preserving minVerifiedBackups safety floor", () => {
    const now = Date.parse("2026-12-20T00:00:00Z");
    const makeOld = (id: string, daysAgo: number) =>
      createBackupManifest({
        backupId: id,
        payload: id,
        schemaVersion: "v1",
        createdAt: new Date(now - daysAgo * 86_400_000).toISOString(),
      });

    const manifests = [
      makeOld("bk_1", 5),
      makeOld("bk_2", 35),
      makeOld("bk_3", 40),
      makeOld("bk_4", 45),
      makeOld("bk_5", 60),
    ];

    const { keep, expire } = selectExpiredBackups(manifests, DEFAULT_BACKUP_POLICY, now);
    // Keep bk_1 (not expired) + bk_2 & bk_3 to satisfy minVerifiedBackups=3; expire bk_4 & bk_5
    assert.deepEqual(
      keep.map((m) => m.backupId),
      ["bk_1", "bk_2", "bk_3"],
    );
    assert.deepEqual(
      expire.map((m) => m.backupId),
      ["bk_4", "bk_5"],
    );
  });

  it("clamps backup policy settings into safe bounds", () => {
    const policy = normalizeBackupPolicy({
      rpoMinutes: 0,
      rtoMinutes: 9999,
      retentionDays: 2,
      pitrWindowDays: 90,
      minVerifiedBackups: 0,
    });
    assert.equal(policy.rpoMinutes, 1);
    assert.equal(policy.rtoMinutes, 1440);
    assert.equal(policy.retentionDays, 7);
    assert.equal(policy.pitrWindowDays, 35);
    assert.equal(policy.minVerifiedBackups, 1);
  });
});
