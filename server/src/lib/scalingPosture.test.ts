import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryCacheStore } from "./cache.js";
import { JobQueue } from "./jobQueue.js";
import {
  evaluateHorizontalScalingReadiness,
  resolveProcessRole,
} from "./scalingPosture.js";

describe("P176 scalingPosture", () => {
  it("resolves web-only, worker-only, and combined process roles accurately", () => {
    assert.equal(resolveProcessRole({ httpEnabled: true, workerEnabled: false }), "web-only");
    assert.equal(resolveProcessRole({ httpEnabled: false, workerEnabled: true }), "worker-only");
    assert.equal(resolveProcessRole({ httpEnabled: true, workerEnabled: true }), "combined");
  });

  it("scores 100 and marks multiReplicaReady when Redis, S3, pooling, and separated roles are enabled", () => {
    const posture = evaluateHorizontalScalingReadiness({
      httpEnabled: true,
      workerEnabled: false,
      cacheBackend: "redis-rest",
      objectStorageEnabled: true,
      dbConnectionLimit: 10,
      pgBouncer: true,
      trustProxy: true,
    });
    assert.equal(posture.processRole, "web-only");
    assert.equal(posture.statelessReady, true);
    assert.equal(posture.multiReplicaReady, true);
    assert.equal(posture.score, 100);
  });

  it("flags missing Redis and S3 when evaluating single-node defaults for multi-replica scale-out", () => {
    const posture = evaluateHorizontalScalingReadiness({
      httpEnabled: true,
      workerEnabled: true,
      cacheBackend: "memory",
      objectStorageEnabled: false,
      dbConnectionLimit: 10,
      pgBouncer: false,
      trustProxy: true,
    });
    assert.equal(posture.processRole, "combined");
    assert.equal(posture.statelessReady, true);
    assert.equal(posture.multiReplicaReady, false);
    assert.ok(posture.score < 100);
    const failedKeys = posture.checks.filter((c) => !c.passed).map((c) => c.key);
    assert.ok(failedKeys.includes("distributed_cache_and_locks"));
    assert.ok(failedKeys.includes("external_object_storage"));
    assert.ok(failedKeys.includes("separated_worker_role"));
  });

  it("prevents duplicate execution across two concurrent worker replicas sharing a lock store", async () => {
    const sharedStore = new MemoryCacheStore("p176-replica-lock:");
    const workerPodA = new JobQueue(sharedStore);
    const workerPodB = new JobQueue(sharedStore);

    let executions = 0;
    const job = async () => {
      executions += 1;
      await new Promise((r) => setTimeout(r, 25));
      return "done";
    };

    const [resA, resB] = await Promise.all([
      workerPodA.runLocked("automation-tick", job, { lockTtlMs: 5_000 }),
      workerPodB.runLocked("automation-tick", job, { lockTtlMs: 5_000 }),
    ]);

    assert.equal(executions, 1);
    const skippedCount = [resA, resB].filter((r) => r.status === "skipped_locked").length;
    const okCount = [resA, resB].filter((r) => r.status === "completed").length;
    assert.equal(skippedCount, 1);
    assert.equal(okCount, 1);
  });
});
