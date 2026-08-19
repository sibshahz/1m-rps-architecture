# Horizontal Scaling Benchmark Results

**Target RPS:** 3000 | **Duration per stage:** 5s | **Timestamp:** 2026-08-19 09:37:49 UTC

| API Replicas | Target RPS | Achieved RPS | P95 Latency | P99 Latency | Error Rate | Status |
|-------------:|-----------:|-------------:|------------:|------------:|-----------:|:------:|
| 1 | 3000 | 2513.9 | 118.66ms | 295.04ms | 0.00% | ✅ Pass |
| 2 | 3000 | 2175.0 | 49.13ms | 266.21ms | 0.00% | ✅ Pass |
| 3 | 3000 | 2146.0 | 351.54ms | 1205.15ms | 0.00% | ✅ Pass |
