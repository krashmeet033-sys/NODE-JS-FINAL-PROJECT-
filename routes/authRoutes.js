const express = require("express");
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  changePassword,
  getMe,
} = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { authLimiter, resetLimiter } = require("../middleware/rateLimitMiddleware");

const router = express.Router();

router.post("/register", authLimiter, register);
router.post("/login", authLimiter, login);
router.post("/forgot-password", resetLimiter, forgotPassword);
router.post("/reset-password", resetLimiter, resetPassword);
router.post("/reset-password/:token", resetLimiter, resetPassword);
router.post("/change-password", protect, changePassword);
router.get("/me", protect, getMe);

module.exports = router;
