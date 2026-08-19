const Fastify = require("fastify");
const client = require("prom-client");
const Redis = require("ioredis");

const app = Fastify({
  logger: false,
  disableRequestLogging: true,
  keepAliveTimeout: 65000,
  maxParamLength: 100,
});

// --- Prometheus Metrics Setup ---
const register = new client.Registry();

client.collectDefaultMetrics({
  register,
  prefix: "api_",
});

const httpRequestsTotal = new client.Counter({
  name: "http_requests_total",
  help: "Total number of HTTP requests processed",
  labelNames: ["method", "route", "status"],
});

const httpRequestDurationSeconds = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "HTTP request latency duration in seconds",
  labelNames: ["method", "route", "status"],
  buckets: [0.0005, 0.001, 0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
});

register.registerMetric(httpRequestsTotal);
register.registerMetric(httpRequestDurationSeconds);

// Track request timing & increment metrics on response
app.addHook("onRequest", (request, reply, done) => {
  request.startTime = process.hrtime.bigint();
  done();
});

app.addHook("onResponse", (request, reply, done) => {
  const route = request.routeOptions?.url || request.raw.url || "unknown";
  const labels = {
    method: request.method,
    route,
    status: reply.statusCode,
  };

  httpRequestsTotal.inc(labels);

  if (request.startTime) {
    const elapsedNs = Number(process.hrtime.bigint() - request.startTime);
    const elapsedSec = elapsedNs / 1e9;
    httpRequestDurationSeconds.observe(labels, elapsedSec);
  }

  done();
});

// --- Redis Client Setup ---
const redisHost = process.env.REDIS_HOST || "redis";
const redisPort = Number(process.env.REDIS_PORT || 6379);
let redisClient = null;
let redisAvailable = false;

try {
  redisClient = new Redis({
    host: redisHost,
    port: redisPort,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: (times) => Math.min(times * 500, 5000),
    connectTimeout: 2000,
  });

  redisClient.connect()
    .then(() => {
      redisAvailable = true;
      console.log(`Connected to Redis at ${redisHost}:${redisPort}`);
    })
    .catch((err) => {
      console.warn(`Redis connection failed (${err.message}). Running in cache-free mode.`);
      redisAvailable = false;
    });

  redisClient.on("error", () => {
    redisAvailable = false;
  });

  redisClient.on("ready", () => {
    redisAvailable = true;
  });
} catch (err) {
  console.warn(`Redis initialization error: ${err.message}`);
}

// --- Routes ---

// Healthcheck (for HAProxy and Docker healthcheck)
app.get("/health", async () => {
  return {
    status: "ok",
    pid: process.pid,
    uptime: process.uptime(),
    redis: redisAvailable ? "connected" : "disabled",
  };
});

// Raw RPS benchmark endpoint (Zero dependency, maximum throughput)
app.get("/api/test", async () => {
  return {
    message: "Hello from API",
    pid: process.pid,
    timestamp: Date.now(),
  };
});

// Cache-backed product lookup benchmark (demonstrates caching layer)
app.get("/api/product/:id", async (request, reply) => {
  const { id } = request.params;
  const cacheKey = `product:${id}`;

  if (redisAvailable && redisClient) {
    try {
      const cached = await redisClient.get(cacheKey);
      if (cached) {
        return {
          source: "cache",
          data: JSON.parse(cached),
          servedBy: process.pid,
        };
      }
    } catch (err) {
      // Silently fall through to db simulation on redis error
    }
  }

  // Simulated Database Fetch
  const productData = {
    id,
    name: `High Performance Widget #${id}`,
    price: 99.99,
    inventory: 1500,
    queriedAt: new Date().toISOString(),
  };

  if (redisAvailable && redisClient) {
    try {
      // Cache for 60 seconds
      await redisClient.set(cacheKey, JSON.stringify(productData), "EX", 60);
    } catch (err) {
      // Ignore cache write error
    }
  }

  return {
    source: "db_simulated",
    data: productData,
    servedBy: process.pid,
  };
});

// Prometheus metrics endpoint
app.get("/metrics", async (request, reply) => {
  reply.header("Content-Type", register.contentType);
  return register.metrics();
});

// --- Server Lifecycle ---
const port = Number(process.env.PORT || 3000);
const host = "0.0.0.0";

app.listen({ port, host })
  .then(() => {
    console.log(`Fastify API worker [PID ${process.pid}] listening on http://${host}:${port}`);
  })
  .catch((err) => {
    console.error("Failed to start API:", err);
    process.exit(1);
  });
