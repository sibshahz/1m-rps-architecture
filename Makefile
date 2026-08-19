.PHONY: up down ps logs build smoke load ramp cache-test scale bench restart clean

# Default number of API replicas
REPLICAS ?= 3
TARGET_RPS ?= 5000
DURATION ?= 30s

all: up

# Build and start all services with 3 API replicas
up:
	docker compose up -d --build --scale api=$(REPLICAS)
	@echo "\n🚀 1M RPS Architecture Lab is UP!"
	@echo "👉 HAProxy Ingress API:  http://localhost:8080/api/test"
	@echo "👉 Grafana Dashboard:     http://localhost:3000"
	@echo "👉 HAProxy Stats:         http://localhost:8404/stats"
	@echo "👉 Prometheus Server:     http://localhost:9090"

# Stop all running containers
down:
	docker compose down

# View status of running containers
ps:
	docker compose ps

# View container logs
logs:
	docker compose logs -f

# Run a 10-second smoke test
smoke:
	docker compose --profile loadtest run --rm k6 run /scripts/smoke.js

# Run a constant arrival-rate load test (Customize with TARGET_RPS=10000 DURATION=30s)
load:
	docker compose --profile loadtest run --rm \
		-e TARGET_RPS=$(TARGET_RPS) \
		-e DURATION=$(DURATION) \
		k6 run /scripts/constant.js

# Run a staged ramping stress test (1K -> 5K -> 10K -> 25K -> 50K -> 100K -> 250K -> 500K -> 1M)
ramp:
	docker compose --profile loadtest run --rm k6 run /scripts/ramp.js

# Run the Redis cache hit vs miss benchmark
cache-test:
	docker compose --profile loadtest run --rm k6 run /scripts/cache_benchmark.js

# Scale API instances dynamically (e.g. make scale REPLICAS=5)
scale:
	docker compose up -d --scale api=$(REPLICAS)
	@echo "Scaled API to $(REPLICAS) replicas. HAProxy will automatically discover new workers."

# Run full automated horizontal scaling benchmark matrix
bench:
	./benchmark.sh

# Restart all services
restart:
	docker compose restart

# Stop and wipe docker volumes
clean:
	docker compose down -v
