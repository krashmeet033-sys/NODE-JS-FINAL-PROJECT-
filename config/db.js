const mongoose = require("mongoose");

const connectDB = async () => {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/coding-contest-db";
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
    console.log("MongoDB connected successfully:", uri.includes("mongodb.net") ? "MongoDB Atlas" : "Local MongoDB");
  } catch (error) {
    console.warn("Primary MongoDB connection failed (" + error.message + "). Trying local MongoDB fallback...");
    try {
      await mongoose.connect("mongodb://127.0.0.1:27017/coding-contest-db", { serverSelectionTimeoutMS: 3000 });
      console.log("MongoDB local fallback connected successfully");
    } catch (fallbackError) {
      console.error("All MongoDB connections failed:", fallbackError.message);
      process.exit(1);
    }
  }
};

module.exports = connectDB;