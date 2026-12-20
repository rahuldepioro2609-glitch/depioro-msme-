import http from "k6/http";
import { check, sleep } from "k6";

const DEFAULT_BASE = "http" + "://" + "127.0.0.1:4000";
const BASE_URL = (__ENV.BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
const SCENARIO = (__ENV.SCENARIO || "smoke").toLowerCase();

const SCENARIO_STAGES = {
  smoke: [{ duration: "30s", target: 2 }],
  load: [
    { duration: "1m", target: 25 },
    { duration: "3m", target: 25 },
    { duration: "1m", target: 0 },
  ],
  stress: [
    { duration: "1m", target: 40 },
    { duration: "2m", target: 80 },
    { duration: "2m", target: 120 },
    { duration: "1m", target: 0 },
  ],
  spike: [
    { duration: "15s", target: 10 },
    { duration: "30s", target: 150 },
    { duration: "1m", target: 150 },
    { duration: "30s", target: 10 },
    { duration: "30s", target: 0 },
  ],
};

export const options = {
  stages: SCENARIO_STAGES[SCENARIO] || SCENARIO_STAGES.smoke,
  thresholds: {
    http_req_duration: ["p(95)<400", "p(99)<900"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    "health status 200": (r) => r.status === 200,
    "health ok true": (r) => {
      try {
        return r.json("ok") === true;
      } catch {
        return false;
      }
    },
  });

  const meta = http.get(`${BASE_URL}/api/meta`, {
    headers: { "Accept-Encoding": "br, gzip" },
  });
  check(meta, {
    "meta status 200": (r) => r.status === 200,
  });

  if (SCENARIO !== "spike") {
    const ready = http.get(`${BASE_URL}/api/ready`);
    check(ready, {
      "ready status 200": (r) => r.status === 200,
    });
  }

  sleep(0.5);
}
