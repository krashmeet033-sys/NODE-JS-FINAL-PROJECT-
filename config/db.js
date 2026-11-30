const mongoose = require("mongoose");

let cachedPromise = null;

const connectDB = async () => {
  // If already connected, reuse existing connection
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // If already connecting, return existing promise to avoid parallel connections
  if (cachedPromise) {
    return cachedPromise;
  }

  const isProduction = process.env.NODE_ENV === "production" || !!process.env.VERCEL;
  const uri = process.env.MONGO_URI || (!isProduction ? "mongodb://127.0.0.1:27017/coding-contest-db" : null);

  if (!uri) {
    const errorMsg = "MONGO_URI environment variable is missing in production.";
    console.error(errorMsg);
    throw new Error(errorMsg);
  }

  const opts = {
    bufferCommands: false,
    serverSelectionTimeoutMS: 5000,
  };

  cachedPromise = mongoose
    .connect(uri, opts)
    .then((conn) => {
      console.log(
        "MongoDB connected successfully:",
        uri.includes("mongodb.net") ? "MongoDB Atlas" : "Local MongoDB"
      );
      return conn;
    })
    .catch(async (error) => {
      cachedPromise = null;
      console.error("MongoDB connection failed:", error.message);

      // Only attempt local fallback if explicitly in non-production local development
      if (!isProduction) {
        console.warn("Attempting local MongoDB fallback...");
        try {
          const fallbackConn = await mongoose.connect("mongodb://127.0.0.1:27017/coding-contest-db", {
            serverSelectionTimeoutMS: 3000,
          });
          console.log("MongoDB local fallback connected successfully");
          return fallbackConn;
        } catch (fallbackError) {
          console.error("All MongoDB connections failed:", fallbackError.message);
          throw fallbackError;
        }
      }

      throw error;
    });

  return cachedPromise;
};

module.exports = connectDB;
