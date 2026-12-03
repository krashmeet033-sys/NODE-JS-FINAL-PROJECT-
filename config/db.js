const mongoose = require("mongoose");

const CACHE_KEY = "__codearenaMongooseCache";
if (!global[CACHE_KEY]) {
  global[CACHE_KEY] = {
    conn: null,
    promise: null,
    lastError: null,
    lastDiagnosis: null,
    lastAttemptAt: null,
  };
}

const cache = global[CACHE_KEY];

const classifyMongoError = (error) => {
  const msg = String(error?.message || "");
  if (msg.includes("MONGO_URI environment variable is missing")) {
    return "MISSING_MONGO_URI";
  }
  if (
    msg.includes("whitelist") ||
    msg.includes("tlsv1 alert internal error") ||
    msg.includes("SSL alert number 80") ||
    error?.name === "MongooseServerSelectionError"
  ) {
    return "IP_NOT_WHITELISTED_OR_CLUSTER_UNREACHABLE";
  }
  if (msg.includes("Authentication failed") || msg.includes("bad auth") || error?.code === 8000) {
    return "AUTHENTICATION_FAILED";
  }
  if (msg.includes("ENOTFOUND") || msg.includes("querySrv")) {
    return "DNS_RESOLUTION_FAILED";
  }
  return "CONNECTION_ERROR";
};

const extractSafeTarget = (uri) => {
  if (!uri) return null;
  try {
    const match = uri.match(/^(mongodb(?:\+srv)?):\/\/(?:[^@]+@)?([^/?]+)/);
    return match ? `${match[1]}://${match[2]}` : "configured-uri";
  } catch {
    return "configured-uri";
  }
};

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === "production" || !!process.env.VERCEL;
  const isTest = process.env.NODE_ENV === "test";

  // Reuse healthy active connection
  if (mongoose.connection.readyState === 1) {
    cache.lastError = null;
    cache.lastDiagnosis = "CONNECTED";
    return mongoose.connection;
  }

  // Clear stale cache if connection dropped or disconnected
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    cache.conn = null;
  }

  // Wait on in-flight connection promise to avoid duplicate parallel dials
  if (cache.promise) {
    return cache.promise;
  }

  const uri =
    process.env.MONGO_URI ||
    (!isProduction && !isTest ? "mongodb://127.0.0.1:27017/coding-contest-db" : null);

  if (!uri) {
    const err = new Error("MONGO_URI environment variable is missing.");
    cache.lastError = err.message;
    cache.lastDiagnosis = "MISSING_MONGO_URI";
    cache.lastAttemptAt = new Date().toISOString();
    console.error("[DB] Missing MONGO_URI environment variable.");
    throw err;
  }

  const isAtlas = uri.includes("mongodb.net") || uri.startsWith("mongodb+srv://");
  const safeTarget = extractSafeTarget(uri);
  cache.lastAttemptAt = new Date().toISOString();

  const opts = {
    bufferCommands: false,
    serverSelectionTimeoutMS: isTest ? 4000 : 8000,
    connectTimeoutMS: 8000,
    socketTimeoutMS: 20000,
    maxPoolSize: 10,
    minPoolSize: 0,
  };

  cache.promise = mongoose
    .connect(uri, opts)
    .then((conn) => {
      cache.conn = conn;
      cache.lastError = null;
      cache.lastDiagnosis = "CONNECTED";
      if (!isTest) {
        console.log(`[DB] Connected to ${isAtlas ? "MongoDB Atlas" : "MongoDB"} (${safeTarget})`);
      }
      return conn;
    })
    .catch(async (error) => {
      cache.promise = null;
      cache.conn = null;
      const diagnosis = classifyMongoError(error);
      cache.lastError = error.message;
      cache.lastDiagnosis = diagnosis;

      console.error(`[DB] Connection failed (${diagnosis}) for ${safeTarget}: ${error.message}`);

      // Local development fallback ONLY when not in production/Vercel/test and explicitly local
      if (!isProduction && !isTest && !process.env.DISABLE_LOCAL_FALLBACK) {
        console.warn("[DB] Attempting local development MongoDB fallback (127.0.0.1:27017)...");
        try {
          const fallbackConn = await mongoose.connect("mongodb://127.0.0.1:27017/coding-contest-db", {
            bufferCommands: false,
            serverSelectionTimeoutMS: 3000,
          });
          cache.conn = fallbackConn;
          cache.lastError = null;
          cache.lastDiagnosis = "CONNECTED_LOCAL_FALLBACK";
          console.log("[DB] Local MongoDB fallback connected successfully.");
          return fallbackConn;
        } catch (fallbackError) {
          console.error("[DB] Local MongoDB fallback failed:", fallbackError.message);
          throw error;
        }
      }

      throw error;
    });

  return cache.promise;
};

const getDatabaseStatus = () => {
  const readyState = mongoose.connection.readyState;
  const stateLabels = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  return {
    connected: readyState === 1,
    state: stateLabels[readyState] || "unknown",
    hasMongoUri: Boolean(process.env.MONGO_URI),
    diagnosis: readyState === 1 ? "CONNECTED" : cache.lastDiagnosis || "NOT_INITIALIZED",
    lastAttemptAt: cache.lastAttemptAt,
  };
};

connectDB.getDatabaseStatus = getDatabaseStatus;

module.exports = connectDB;
