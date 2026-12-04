require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const { isEmailConfigured } = require("./utils/emailService");
const authRoutes = require("./routes/authRoutes");
const eventRoutes = require("./routes/eventRoutes");
const teamRoutes = require("./routes/teamRoutes");
const adminRoutes = require("./routes/adminRoutes");
const submissionRoutes = require("./routes/submissionRoutes");
const judgingRoutes = require("./routes/judgingRoutes");
const errorMiddleware = require("./middleware/errorMiddleware");

const app = express();

// Trust Vercel / reverse proxy headers for accurate IP rate limiting
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Basic security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  next();
});

// Helper to normalize origin strings by trimming and stripping trailing slashes
const normalizeOrigin = (url) => (url ? String(url).trim().replace(/\/+$/, "") : "");

// Allow single URL or comma-separated FRONTEND_URL values plus known Vercel & dev origins
const envOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((u) => u.trim())
  : [];

const rawAllowedOrigins = [
  ...envOrigins,
  "https://coding-contest-hackathon-frontend.vercel.app",
  "https://frontend-three-bice-96.vercel.app",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3000",
];

const allowedOrigins = Array.from(new Set(rawAllowedOrigins.map(normalizeOrigin).filter(Boolean)));
const allowedOriginPatterns = [
  /^https:\/\/coding-contest-hackathon-frontend(?:-[a-z0-9-]+)*\.vercel\.app$/i,
];

const isOriginAllowed = (origin) => {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (allowedOrigins.includes(normalized)) return true;
  return allowedOriginPatterns.some((pattern) => pattern.test(normalized));
};

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (isOriginAllowed(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Not allowed by CORS: ${normalizeOrigin(origin)}`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "100kb" }));

// Health check endpoints (always respond with diagnostic readiness without leaking secrets)
const handleHealthCheck = async (req, res) => {
  let dbConnected = false;
  try {
    await connectDB();
    dbConnected = true;
  } catch (err) {
    dbConnected = false;
  }

  const dbStatus = connectDB.getDatabaseStatus();
  let message = "Coding Contest and Hackathon Management System API is running";
  if (!dbConnected) {
    if (dbStatus.diagnosis === "AUTHENTICATION_FAILED") {
      message = "Database authentication failed. Please verify the MongoDB Atlas database username and password in MONGO_URI.";
    } else if (dbStatus.diagnosis === "TLS_HANDSHAKE_FAILED") {
      message = "Database TLS handshake failed. Please verify Node/OpenSSL TLS compatibility with MongoDB Atlas.";
    } else if (dbStatus.diagnosis === "DNS_RESOLUTION_FAILED") {
      message = "Database DNS/SRV resolution failed. Please verify the MongoDB Atlas cluster hostname.";
    } else {
      message = "Database connection unavailable. Please verify MongoDB Atlas connection.";
    }
  }

  const payload = {
    message,
    status: dbConnected ? "healthy" : "degraded",
    database: dbStatus,
    emailServiceConfigured: isEmailConfigured(),
    timestamp: new Date().toISOString(),
  };

  return res.status(dbConnected ? 200 : 503).json(payload);
};

// Liveness probe for PaaS boot checks (Render / load balancers); does not imply DB readiness
app.get("/api/live", (req, res) => {
  return res.status(200).json({
    status: "alive",
    service: "codearena-backend",
    timestamp: new Date().toISOString(),
  });
});

// Readiness & DB health check endpoints (always reflect true MongoDB connection state)
app.get("/", handleHealthCheck);
app.get("/api/health", handleHealthCheck);

// Serverless DB readiness middleware for all database-backed API routes
app.use("/api", async (req, res, next) => {
  try {
    await connectDB();
    return next();
  } catch (err) {
    const dbStatus = connectDB.getDatabaseStatus();
    console.error("[Middleware] Database unavailable:", dbStatus.diagnosis);
    return res.status(503).json({
      success: false,
      message: "Database connection unavailable. Please verify MongoDB Atlas connection.",
      code: "DB_UNAVAILABLE",
      diagnosis: dbStatus.diagnosis,
    });
  }
});

// Mount API routes
app.use("/api/auth", authRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/submissions", submissionRoutes);
app.use("/api/judging", judgingRoutes);

// Catch-all 404 for unknown API routes
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handler
app.use(errorMiddleware);

// Only listen directly when not running on Vercel Serverless or during tests
const PORT = process.env.PORT || 5000;
if (!process.env.VERCEL && require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
