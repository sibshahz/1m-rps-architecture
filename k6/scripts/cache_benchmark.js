import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const cacheHits = new Counter("cache_hits");
const cacheMisses = new Counter("cache_misses");
const cacheLatency = new Trend("cache_hit_latency");
const dbLatency = new Trend("db_sim_latency");

const targetHost = __ENV.TARGET_HOST || "haproxy";

export const options = {
  scenarios: {
    cache_test: {
      executor: "constant-arrival-rate",
      rate: 3000,
      timeUnit: "1s",
      duration: "20s",
      preAllocatedVUs: 50,
      maxVUs: 500,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
  },
};

export default function () {
  // 90% of requests hit IDs 1-10 (Hot cache keys), 10% hit cold keys
  const isHot = Math.random() < 0.90;
  const productId = isHot ? Math.floor(Math.random() * 10) + 1 : Math.floor(Math.random() * 5000) + 100;

  const res = http.get(`http://${targetHost}/api/product/${productId}`);

  const passed = check(res, {
    "status is 200": (r) => r.status === 200,
  });

  if (passed) {
    try {
      const json = res.json();
      if (json.source === "cache") {
        cacheHits.add(1);
        cacheLatency.add(res.timings.duration);
      } else {
        cacheMisses.add(1);
        dbLatency.add(res.timings.duration);
      }
    } catch (e) {
      // Ignored
    }
  }
}
