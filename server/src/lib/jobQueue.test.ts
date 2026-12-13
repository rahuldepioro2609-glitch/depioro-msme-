import assert from "node:assert/strict";
import test from "node:test";
import { MemoryCacheStore, UpstashRestCacheStore } from "./cache.js";
import { JobQueue } from "./jobQueue.js";

test("JobQueue skips duplicate concurrent executions when lock is held", async () => {
  const store = new MemoryCacheStore("jq:");
  const queue = new JobQueue(store);

  let executions = 0;
  let releaseFirst!: () => void;
  const gate = new Promise<void>((r) => {
    releaseFirst = r;
  });

  const first = queue.runLocked("daily-sync", async () => {
    executions += 1;
    await gate;
    return "done";
  });

  // Give first job a tick to acquire the lock
  await new Promise((r) => setTimeout(r, 5));
  const second = await queue.runLocked("daily-sync", async () => {
    executions += 1;
    return "duplicate";
  });

  assert.equal(second.status, "skipped_locked");
  releaseFirst();
  const firstResult = await first;
  assert.equal(firstResult.status, "completed");
  assert.equal(executions, 1);
  assert.equal(queue.getStats().skippedLocked, 1);
  assert.equal(queue.getStats().completed, 1);
});

test("JobQueue retries transient failures and succeeds on subsequent attempt", async () => {
  const queue = new JobQueue(new MemoryCacheStore("jq-retry:"));
  let tries = 0;

  const result = await queue.runLocked(
    "publish-posts",
    async () => {
      tries += 1;
      if (tries < 2) throw new Error("temporary network blip");
      return { published: 3 };
    },
    { maxAttempts: 3, baseDelayMs: 5 },
  );

  assert.equal(result.status, "completed");
  if (result.status === "completed") {
    assert.equal(result.attempts, 2);
    assert.deepEqual(result.value, { published: 3 });
  }
});

test("JobQueue records dead letters when all retry attempts fail", async () => {
  const queue = new JobQueue(new MemoryCacheStore("jq-dlq:"));

  const result = await queue.runLocked(
    "broken-job",
    async () => {
      throw new Error("provider outage");
    },
    { maxAttempts: 2, baseDelayMs: 5 },
  );

  assert.equal(result.status, "failed");
  const stats = queue.getStats();
  assert.equal(stats.failed, 1);
  assert.equal(stats.deadLetterCount, 1);
  assert.equal(stats.recentDeadLetters[0]?.jobName, "broken-job");
  assert.equal(stats.recentDeadLetters[0]?.error, "provider outage");
});

test("UpstashRestCacheStore acquireLock sends SET NX PX and honors OK/null responses", async () => {
  const seenCommands: unknown[][] = [];
  let lockCount = 0;
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const cmd = JSON.parse(String(init?.body)) as unknown[];
    seenCommands.push(cmd);
    if (cmd[0] === "SET") {
      lockCount += 1;
      return new Response(JSON.stringify({ result: lockCount === 1 ? "OK" : null }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: 1 }), { status: 200 });
  }) as typeof fetch;

  const store = new UpstashRestCacheStore("https://redis.example.test", "tok_test", "depioro:", mockFetch);
  assert.equal(await store.acquireLock("job:1", 5000), true);
  assert.equal(await store.acquireLock("job:1", 5000), false);
  await store.releaseLock("job:1");

  assert.deepEqual(seenCommands[0], ["SET", "depioro:job:1", "1", "NX", "PX", 5000]);
  assert.deepEqual(seenCommands[2], ["DEL", "depioro:job:1"]);
});
