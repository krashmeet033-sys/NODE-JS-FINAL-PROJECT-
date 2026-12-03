const dns = require("dns").promises;
const net = require("net");
const tls = require("tls");
const mongoose = require("mongoose");

const CACHE_KEY = "__codearenaMongooseCache";
if (!global[CACHE_KEY]) {
  global[CACHE_KEY] = {
    conn: null,
    promise: null,
    lastError: null,
    lastDiagnosis: null,
    lastErrorDetails: null,
    lastAttemptAt: null,
  };
}

const cache = global[CACHE_KEY];

const sanitizeMessage = (msg) => {
  if (!msg) return "";
  return String(msg).replace(/(mongodb(?:\+srv)?:\/\/)([^@\s]+@)/gi, "$1***:***@");
};

const extractSafeUriMetadata = (uri) => {
  if (!uri) {
    return { present: false };
  }
  try {
    const match = uri.match(/^(mongodb(?:\+srv)?):\/\/([^:@]+):([^@]+)@([^/?]+)(?:\/([^?]*))?(.*)$/);
    if (!match) {
      return {
        present: true,
        validFormat: uri.startsWith("mongodb://") || uri.startsWith("mongodb+srv://"),
      };
    }
    const [, protocol, , password, host, dbName, queryString] = match;
    return {
      present: true,
      validFormat: true,
      protocol,
      host,
      databaseName: dbName || "(default)",
      hasQueryOptions: Boolean(queryString),
      passwordHasUnencodedReservedChars: /[@:/?#\[\]]/.test(password),
    };
  } catch {
    return { present: true, validFormat: false };
  }
};

const extractServerErrors = (error) => {
  const servers = [];
  if (error?.reason?.servers && typeof error.reason.servers.entries === "function") {
    for (const [host, desc] of error.reason.servers.entries()) {
      const sErr = desc?.error;
      servers.push({
        host,
        serverType: desc?.type || "Unknown",
        errorName: sErr?.name || null,
        errorCode: sErr?.code || null,
        errorMessage: sErr ? sanitizeMessage(sErr.message) : null,
      });
    }
  }
  return servers;
};

const classifyMongoError = (error, serverErrors = []) => {
  const msg = String(error?.message || "");
  const combinedServerMsgs = serverErrors.map((s) => `${s.errorCode || ""} ${s.errorMessage || ""}`).join(" | ");
  const fullText = `${msg} ${combinedServerMsgs}`;

  if (fullText.includes("MONGO_URI environment variable is missing") || fullText.includes("Invalid scheme")) {
    return "MISSING_OR_INVALID_MONGO_URI";
  }
  if (
    fullText.includes("Authentication failed") ||
    fullText.includes("bad auth") ||
    error?.code === 8000 ||
    error?.codeName === "AuthenticationFailed"
  ) {
    return "AUTHENTICATION_FAILED";
  }
  if (fullText.includes("ENOTFOUND") || fullText.includes("querySrv") || fullText.includes("EAI_AGAIN")) {
    return "DNS_RESOLUTION_FAILED";
  }
  if (
    fullText.includes("SSL alert number 80") ||
    fullText.includes("tlsv1 alert internal error")
  ) {
    return "TLS_INTERNAL_ALERT_80_OR_IP_BLOCK";
  }
  if (
    fullText.includes("SSL") ||
    fullText.includes("TLS") ||
    fullText.includes("certificate") ||
    fullText.includes("ERR_SSL")
  ) {
    return "TLS_HANDSHAKE_FAILED";
  }
  if (fullText.includes("ECONNREFUSED") || fullText.includes("ECONNRESET")) {
    return "TCP_CONNECTION_FAILED";
  }
  if (fullText.includes("ETIMEDOUT") || fullText.includes("timed out")) {
    return "CONNECTION_TIMEOUT";
  }
  if (error?.name === "MongooseServerSelectionError" || error?.name === "MongoServerSelectionError") {
    return "SERVER_SELECTION_FAILED";
  }
  return "CONNECTION_ERROR";
};

// Lightweight step-by-step network probe (DNS SRV -> TCP -> TLS) used ONLY when DB connection fails
const runNetworkStageProbe = async (uri) => {
  const meta = extractSafeUriMetadata(uri);
  if (!meta.present || !meta.host) {
    return { stage: "URI_PARSE", ok: false, error: "MONGO_URI missing or unparseable" };
  }

  const probe = {
    protocol: meta.protocol,
    host: meta.host,
    databaseName: meta.databaseName,
    passwordHasUnencodedReservedChars: meta.passwordHasUnencodedReservedChars,
    dns: null,
    tcp: null,
    tls: null,
  };

  let targetHost = meta.host.split(",")[0].split(":")[0];
  let targetPort = Number(meta.host.split(",")[0].split(":")[1]) || 27017;

  try {
    if (meta.protocol === "mongodb+srv") {
      const records = await dns.resolveSrv(`_mongodb._tcp.${meta.host}`);
      probe.dns = { ok: true, srvCount: records.length, firstTarget: records[0]?.name };
      if (records[0]) {
        targetHost = records[0].name;
        targetPort = records[0].port || 27017;
      }
    } else {
      const lookup = await dns.lookup(targetHost);
      probe.dns = { ok: true, family: lookup.family };
    }
  } catch (dnsErr) {
    probe.dns = { ok: false, code: dnsErr.code, message: sanitizeMessage(dnsErr.message) };
    return probe;
  }

  // Raw TCP check
  probe.tcp = await new Promise((resolve) => {
    const sock = net.createConnection({ host: targetHost, port: targetPort, timeout: 3000 }, () => {
      const remoteInfo = { ok: true, remoteFamily: sock.remoteFamily };
      sock.destroy();
      resolve(remoteInfo);
    });
    sock.on("error", (err) => resolve({ ok: false, code: err.code, message: sanitizeMessage(err.message) }));
    sock.on("timeout", () => {
      sock.destroy();
      resolve({ ok: false, code: "ETIMEDOUT", message: "TCP connect timed out after 3000ms" });
    });
  });

  if (!probe.tcp.ok) {
    return probe;
  }

  // Raw TLS check across multiple TLS profiles to distinguish OpenSSL TLS parameter issues vs IP blocking
  const runTlsVariant = (extraOpts = {}) =>
    new Promise((resolve) => {
      const sock = tls.connect(
        { host: targetHost, port: targetPort, servername: targetHost, timeout: 3000, ...extraOpts },
        () => {
          const info = {
            ok: true,
            protocol: sock.getProtocol(),
            cipher: sock.getCipher()?.name || null,
            authorized: sock.authorized,
          };
          sock.end();
          resolve(info);
        }
      );
      sock.on("error", (err) => resolve({ ok: false, code: err.code, message: sanitizeMessage(err.message) }));
      sock.on("timeout", () => {
        sock.destroy();
        resolve({ ok: false, code: "ETIMEDOUT", message: "TLS handshake timed out after 3000ms" });
      });
    });

  const [tlsDefault, tls12Only, tlsClassicCurve, tlsControlCloud] = await Promise.all([
    runTlsVariant(),
    runTlsVariant({ minVersion: "TLSv1.2", maxVersion: "TLSv1.2" }),
    runTlsVariant({ ecdhCurve: "X25519:prime256v1:secp384r1" }),
    new Promise((resolve) => {
      const sock = tls.connect(
        { host: "cloud.mongodb.com", port: 443, servername: "cloud.mongodb.com", timeout: 3000 },
        () => {
          const info = { ok: true, protocol: sock.getProtocol(), cipher: sock.getCipher()?.name || null };
          sock.end();
          resolve(info);
        }
      );
      sock.on("error", (err) => resolve({ ok: false, code: err.code, message: sanitizeMessage(err.message) }));
      sock.on("timeout", () => {
        sock.destroy();
        resolve({ ok: false, code: "ETIMEDOUT" });
      });
    }),
  ]);

  let opensslConfSnippet = null;
  try {
    const fs = require("fs");
    if (process.env.OPENSSL_CONF && fs.existsSync(process.env.OPENSSL_CONF)) {
      opensslConfSnippet = fs.readFileSync(process.env.OPENSSL_CONF, "utf8").slice(0, 600);
    }
  } catch {
    opensslConfSnippet = null;
  }

  probe.tls = tlsDefault;
  probe.tlsVariants = {
    default: tlsDefault,
    tls12Only,
    classicCurve: tlsClassicCurve,
    controlCloudMongodb443: tlsControlCloud,
    opensslConfSnippet,
  };

  return probe;
};

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === "production" || !!process.env.VERCEL;
  const isTest = process.env.NODE_ENV === "test";

  if (mongoose.connection.readyState === 1) {
    cache.lastError = null;
    cache.lastDiagnosis = "CONNECTED";
    cache.lastErrorDetails = null;
    return mongoose.connection;
  }

  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    cache.conn = null;
  }

  if (cache.promise) {
    return cache.promise;
  }

  const uri =
    process.env.MONGO_URI ||
    (!isProduction && !isTest ? "mongodb://127.0.0.1:27017/coding-contest-db" : null);

  if (!uri) {
    const err = new Error("MONGO_URI environment variable is missing.");
    cache.lastError = err.message;
    cache.lastDiagnosis = "MISSING_OR_INVALID_MONGO_URI";
    cache.lastErrorDetails = { errorName: "ConfigError", errorMessage: err.message };
    cache.lastAttemptAt = new Date().toISOString();
    console.error("[DB] Missing MONGO_URI environment variable.");
    throw err;
  }

  const safeMeta = extractSafeUriMetadata(uri);
  const safeTarget = `${safeMeta.protocol || "mongodb"}://${safeMeta.host || "configured"}`;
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
      cache.lastErrorDetails = null;
      if (!isTest) {
        console.log(`[DB] Connected (${safeTarget}/${safeMeta.databaseName || ""})`);
      }
      return conn;
    })
    .catch(async (error) => {
      cache.promise = null;
      cache.conn = null;
      const serverErrors = extractServerErrors(error);
      const diagnosis = classifyMongoError(error, serverErrors);
      const safeMessage = sanitizeMessage(error.message);

      let networkProbe = null;
      if (!isTest) {
        try {
          networkProbe = await runNetworkStageProbe(uri);
        } catch {
          networkProbe = null;
        }
      }

      cache.lastError = safeMessage;
      cache.lastDiagnosis = diagnosis;
      cache.lastErrorDetails = {
        errorName: error.name,
        errorCode: error.code || null,
        errorCodeName: error.codeName || null,
        errorMessage: safeMessage,
        topologyType: error.reason?.type || null,
        causeMessage: error.cause ? sanitizeMessage(error.cause.message || String(error.cause)) : null,
        serverErrors,
        uriMetadata: safeMeta,
        networkProbe,
      };

      console.error(
        `[DB] Connection failed (${diagnosis}) for ${safeTarget}:`,
        JSON.stringify(cache.lastErrorDetails)
      );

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
          cache.lastErrorDetails = null;
          console.log("[DB] Local MongoDB fallback connected successfully.");
          return fallbackConn;
        } catch (fallbackError) {
          console.error("[DB] Local MongoDB fallback failed:", sanitizeMessage(fallbackError.message));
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
    runtime: {
      nodeVersion: process.version,
      opensslVersion: process.versions.openssl,
      vercelRegion: process.env.VERCEL_REGION || null,
      opensslConf: process.env.OPENSSL_CONF || null,
      tlsMinVersion: tls.DEFAULT_MIN_VERSION,
      tlsMaxVersion: tls.DEFAULT_MAX_VERSION,
    },
    ...(readyState !== 1 && cache.lastErrorDetails ? { diagnostics: cache.lastErrorDetails } : {}),
  };
};

connectDB.getDatabaseStatus = getDatabaseStatus;

module.exports = connectDB;
