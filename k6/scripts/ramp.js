import http from "k6/http";
import { check } from "k6";

const targetHost = __ENV.TARGET_HOST || "haproxy";

export const options = {
  scenarios: {
    rps_ramp: {
      executor: "ramping-arrival-rate",
      startRate: 1000,
      timeUnit: "1s",
      preAllocatedVUs: 200,
      maxVUs: 3000,
      stages: [
        { target: 1000, duration: "10s" },
        { target: 5000, duration: "10s" },
        { target: 10000, duration: "10s" },
        { target: 25000, duration: "10s" },
        { target: 50000, duration: "10s" },
        { target: 100000, duration: "10s" },
        { target: 250000, duration: "10s" },
        { target: 500000, duration: "10s" },
        { target: 1000000, duration: "10s" },
      ],
    },
  },
  thresholds: {
    // Collect stats without failing run so complete ceiling profile is recorded
    http_req_failed: ["rate<0.50"],
  },
};

export default function () {
  const res = http.get(`http://${targetHost}/api/test`);

  check(res, {
    "status is 200": (r) => r.status === 200,
  });
}
