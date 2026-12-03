const errorMiddleware = (err, req, res, next) => {
  const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL;

  if (!isProd || process.env.NODE_ENV !== "test") {
    console.error("[API Error]", err.name, err.message);
  }

  // Handle CORS origin rejection cleanly
  if (err.message && err.message.startsWith("Not allowed by CORS")) {
    return res.status(403).json({
      success: false,
      message: "CORS policy blocked request from this origin.",
    });
  }

  // Handle malformed JSON payload
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload in request body.",
    });
  }

  // Handle Mongoose CastError (invalid ObjectId)
  if (err.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Invalid resource identifier format.",
    });
  }

  // Handle Mongoose ValidationError
  if (err.name === "ValidationError") {
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: messages[0] || "Input validation failed.",
    });
  }

  // Handle MongoDB Duplicate Key Error
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "A record with this unique value already exists.",
    });
  }

  // Handle JWT Errors
  if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
    return res.status(401).json({
      success: false,
      message: "Not authorized. Invalid or expired token.",
    });
  }

  const statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);

  return res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500 && isProd
        ? "An unexpected internal server error occurred."
        : err.message || "Internal Server Error",
  });
};

module.exports = errorMiddleware;
