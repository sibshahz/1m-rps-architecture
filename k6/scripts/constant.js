import http from "k6/http";
import { check } from "k6";

const targetRps = Number(__ENV.TARGET_RPS || 5000);
const duration = __ENV.DURATION || "30s";
const preAllocatedVUs = Number(__ENV.PRE_VUS || 100);
const maxVUs = Number(__ENV.MAX_VUS || 2500);
const targetHost = __ENV.TARGET_HOST || "haproxy";
const endpoint = __ENV.ENDPOINT || "/api/test";

export const options = {
  scenarios: {
    constant_load: {
      executor: "constant-arrival-rate",
      rate: targetRps,
      timeUnit: "1s",
      duration: duration,
      preAllocatedVUs: preAllocatedVUs,
      maxVUs: maxVUs,
    },
  },
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
  thresholds: {
    http_req_failed: ["rate<0.50"],
  },
};

export default function () {
  const url = `http://${targetHost}${endpoint}`;
  const res = http.get(url);

  check(res, {
    "status is 200": (r) => r.status === 200,
  });
}
