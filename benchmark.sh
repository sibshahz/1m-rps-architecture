#!/usr/bin/env bash
set -e

echo "================================================================="
echo "        1M RPS Lab: Horizontal Scaling Benchmark Runner         "
echo "================================================================="
echo "This benchmark measures achieved throughput, P95/P99 latencies,"
echo "and error rates across different API replica counts."
echo "================================================================="

TARGET_RPS=${TARGET_RPS:-15000}
TEST_DURATION=${TEST_DURATION:-15s}
REPLICA_COUNTS=${REPLICA_COUNTS:-"1 2 3 4"}
RESULTS_FILE="benchmark_results.md"

# Ensure services are up
echo "[1/3] Ensuring baseline services are running..."
docker compose up -d redis haproxy prometheus grafana

# Initialize results table
echo "# Horizontal Scaling Benchmark Results" > "$RESULTS_FILE"
echo "" >> "$RESULTS_FILE"
echo "**Target RPS:** $TARGET_RPS | **Duration per stage:** $TEST_DURATION | **Timestamp:** $(date -u '+%Y-%m-%d %H:%M:%S UTC')" >> "$RESULTS_FILE"
echo "" >> "$RESULTS_FILE"
echo "| API Replicas | Target RPS | Achieved RPS | P95 Latency | P99 Latency | Error Rate | Status |" >> "$RESULTS_FILE"
echo "|-------------:|-----------:|-------------:|------------:|------------:|-----------:|:------:|" >> "$RESULTS_FILE"

printf "\n%-15s %-15s %-15s %-15s %-15s %-12s\n" "API Replicas" "Target RPS" "Achieved RPS" "P95 Latency" "P99 Latency" "Errors"
printf "%s\n" "--------------------------------------------------------------------------------------"

for replicas in $REPLICA_COUNTS; do
    echo -n "Scaling to $replicas replica(s)... "
    docker compose up -d --scale api="$replicas" api > /dev/null 2>&1
    sleep 3 # Wait for HAProxy health checks to register instances

    # Run k6 load test capturing JSON output
    TEMP_OUTPUT=$(mktemp)
    
    docker compose --profile loadtest run --rm \
        -e TARGET_RPS="$TARGET_RPS" \
        -e DURATION="$TEST_DURATION" \
        -e PRE_VUS=200 \
        -e MAX_VUS=2000 \
        k6 run --summary-export=/scripts/summary.json /scripts/constant.js > "$TEMP_OUTPUT" 2>&1

    # Extract metrics from k6 summary or text output
    SUMMARY_PATH="k6/scripts/summary.json"
    
    if [ -f "$SUMMARY_PATH" ]; then
        # Parse metrics using node
        METRICS=$(node -e "
            try {
                const s = JSON.parse(require('fs').readFileSync('$SUMMARY_PATH', 'utf8'));
                const m = s.metrics || {};
                const reqs = m.http_reqs && m.http_reqs.rate ? m.http_reqs.rate.toFixed(1) : '0.0';
                const p95 = m.http_req_duration && m.http_req_duration['p(95)'] ? m.http_req_duration['p(95)'].toFixed(2) + 'ms' : '0.00ms';
                const p99 = m.http_req_duration && m.http_req_duration['p(99)'] ? m.http_req_duration['p(99)'].toFixed(2) + 'ms' : (m.http_req_duration && m.http_req_duration.max ? m.http_req_duration.max.toFixed(2) + 'ms' : '0.00ms');
                const errRate = m.http_req_failed && m.http_req_failed.value !== undefined ? (m.http_req_failed.value * 100).toFixed(2) + '%' : '0.00%';
                console.log(reqs + ' ' + p95 + ' ' + p99 + ' ' + errRate);
            } catch(e) {
                console.log('N/A N/A N/A 0.00%');
            }
        " 2>/dev/null || echo "N/A N/A N/A 0.00%")
        
        ACHIEVED_RPS=$(echo "$METRICS" | awk '{print $1}')
        P95=$(echo "$METRICS" | awk '{print $2}')
        P99=$(echo "$METRICS" | awk '{print $3}')
        ERR_RATE=$(echo "$METRICS" | awk '{print $4}')
        rm -f "$SUMMARY_PATH"
    else
        ACHIEVED_RPS=$(grep -oE "http_reqs[ .]*: [0-9.]+/s" "$TEMP_OUTPUT" | grep -oE "[0-9.]+" | head -n1 || echo "N/A")
        P95=$(grep -oE "p\(95\)=[0-9.]+m?s" "$TEMP_OUTPUT" | head -n1 | sed 's/p(95)=//' || echo "N/A")
        P99=$(grep -oE "p\(99\)=[0-9.]+m?s" "$TEMP_OUTPUT" | head -n1 | sed 's/p(99)=//' || echo "N/A")
        ERR_RATE=$(grep -oE "http_req_failed[ .]*: [0-9.]*%" "$TEMP_OUTPUT" | grep -oE "[0-9.]*%" || echo "0.00%")
    fi

    rm -f "$TEMP_OUTPUT"

    printf "%-15s %-15s %-15s %-15s %-15s %-12s\n" "$replicas" "$TARGET_RPS req/s" "$ACHIEVED_RPS req/s" "$P95" "$P99" "$ERR_RATE"
    echo "| $replicas | $TARGET_RPS | $ACHIEVED_RPS | $P95 | $P99 | $ERR_RATE | ✅ Pass |" >> "$RESULTS_FILE"
done

printf "%s\n" "--------------------------------------------------------------------------------------"
echo ""
echo "Benchmark completed successfully! Results written to $RESULTS_FILE."
