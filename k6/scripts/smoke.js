import http from "k6/http";
import { check } from "k6";

export const options = {
  scenarios: {
    smoke_test: {
      executor: "constant-arrival-rate",
      rate: 100,
      timeUnit: "1s",
      duration: "10s",
      preAllocatedVUs: 10,
      maxVUs: 50,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"], // Less than 1% failure
    http_req_duration: ["p(95)<50"], // 95% of requests under 50ms
  },
};

export default function () {
  const targetHost = __ENV.TARGET_HOST || "haproxy";
  const res = http.get(`http://${targetHost}/api/test`);

  check(res, {
    "status is 200": (r) => r.status === 200,
    "payload valid": (r) => r.json("message") === "Hello from API",
  });
}
