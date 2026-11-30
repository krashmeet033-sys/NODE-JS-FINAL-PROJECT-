require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const eventRoutes = require("./routes/eventRoutes");
const teamRoutes = require("./routes/teamRoutes");
const adminRoutes = require("./routes/adminRoutes");
const submissionRoutes = require("./routes/submissionRoutes");
const judgingRoutes = require("./routes/judgingRoutes");
const errorMiddleware = require("./middleware/errorMiddleware");

const app = express();

// Helper to normalize origin strings by trimming and stripping trailing slashes
const normalizeOrigin = (url) => (url ? String(url).trim().replace(/\/+$/, "") : "");

// CORS configuration: Allow configured FRONTEND_URL, production deployed domain, and local dev
const rawAllowedOrigins = [
  process.env.FRONTEND_URL,
  "https://coding-contest-hackathon-frontend.vercel.app",
  "https://frontend-three-bice-96.vercel.app",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3000"
];

const allowedOrigins = rawAllowedOrigins.map(normalizeOrigin).filter(Boolean);

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server health checks)
      if (!origin) return callback(null, true);
      const normalizedReqOrigin = normalizeOrigin(origin);
      if (allowedOrigins.includes(normalizedReqOrigin)) {
        callback(null, true);
      } else {
        callback(new Error(`Not allowed by CORS: ${origin}`));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  })
);

app.use(express.json());

// Serverless DB connection middleware: ensures MongoDB connection is ready before route handling
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("Database connection middleware error:", err.message);
    return res.status(503).json({
      message: "Database connection unavailable. Please verify MongoDB Atlas connection."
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

// Health check route
app.get("/", (req, res) => {
  res.status(200).json({
    message: "Coding Contest and Hackathon Management System API is running",
    status: "healthy",
    timestamp: new Date().toISOString()
  });
});

// Error-handling middleware must come after the routes
app.use(errorMiddleware);

// Only listen directly when not running in a serverless environment (e.g. local dev, Render, VPS)
const PORT = process.env.PORT || 5000;
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

// Export Express app for Vercel Serverless Function runtime
module.exports = app;
