const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const { isEmailConfigured, sendPasswordResetEmail } = require("../utils/emailService");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

const resolveFrontendBaseUrl = (req) => {
  const configured = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(",")[0].trim().replace(/\/+$/, "")
    : "";
  if (configured) return configured;

  const origin = req.headers.origin ? String(req.headers.origin).trim().replace(/\/+$/, "") : "";
  if (origin && (origin.includes("coding-contest-hackathon-frontend.vercel.app") || origin.includes("localhost"))) {
    return origin;
  }

  return "https://coding-contest-hackathon-frontend.vercel.app";
};

// PUBLIC REGISTRATION — Student Role ONLY
const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};

    if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        message: "Full name, email address, and password are required.",
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      return res.status(400).json({
        message: "Full name must be at least 2 characters long.",
      });
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({
        message: "Please provide a valid email address.",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters long.",
      });
    }

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email address already exists. Please sign in or reset your password.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // SECURITY ENFORCEMENT: Public registration always assigns "student" role.
    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      password: hashedPassword,
      role: "student",
    });

    const token = generateToken(user);

    return res.status(201).json({
      message: "Account registered successfully",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// USER LOGIN — Accurate credentials check without enumerating accounts
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      return res.status(400).json({
        message: "Email address and password are required.",
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    const isPasswordCorrect = user ? await bcrypt.compare(password, user.password) : false;

    if (!user || !isPasswordCorrect) {
      return res.status(401).json({
        message: "Invalid email address or password. Please verify your credentials or request a password reset.",
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// FORGOT PASSWORD — Generates short-lived single-use hashed token and emails reset link
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body || {};

    if (typeof email !== "string" || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      return res.status(400).json({
        message: "Please provide a valid email address.",
      });
    }

    // Never reveal whether an email exists; verify email provider readiness first
    const canSendEmail = isEmailConfigured() || process.env.NODE_ENV === "test";
    if (!canSendEmail) {
      return res.status(503).json({
        message:
          "Password reset email delivery is not configured on the server (SMTP_HOST, SMTP_USER, SMTP_PASS required). Please contact a platform administrator.",
        emailServiceConfigured: false,
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    const genericSuccessMessage =
      "If an account with that email address exists, a password reset link has been sent (valid for 15 minutes).";

    if (!user) {
      return res.status(200).json({
        message: genericSuccessMessage,
        emailServiceConfigured: true,
      });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

    user.resetPasswordToken = tokenHash;
    user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await user.save();

    const frontendBase = resolveFrontendBaseUrl(req);
    const resetUrl = `${frontendBase}/reset-password?token=${rawToken}`;

    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
        expiresMinutes: 15,
      });
    } catch (emailErr) {
      // Clear token if dispatch failed so stale tokens aren't left behind
      user.resetPasswordToken = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();
      console.error("[Auth] Failed to send password reset email:", emailErr.message);

      if (emailErr.code === "EMAIL_NOT_CONFIGURED") {
        return res.status(503).json({
          message:
            "Password reset email delivery is not configured on the server. Please configure SMTP settings or contact an administrator.",
          emailServiceConfigured: false,
        });
      }

      return res.status(502).json({
        message: "Unable to dispatch password reset email right now. Please try again later.",
      });
    }

    return res.status(200).json({
      message: genericSuccessMessage,
      emailServiceConfigured: true,
    });
  } catch (error) {
    return next(error);
  }
};

// SECURE PASSWORD RESET — Verifies hashed single-use token & expiry
const resetPassword = async (req, res, next) => {
  try {
    const token = req.params.token || req.body?.token;
    const newPassword = req.body?.newPassword || req.body?.password;

    if (typeof token !== "string" || !token.trim()) {
      return res.status(400).json({
        message:
          "A valid password reset token is required. Direct email-only password resets are disabled for security.",
      });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long.",
      });
    }

    const tokenHash = crypto.createHash("sha256").update(token.trim()).digest("hex");

    const user = await User.findOne({
      resetPasswordToken: tokenHash,
      resetPasswordExpires: { $gt: new Date() },
    }).select("+resetPasswordToken +resetPasswordExpires");

    if (!user) {
      return res.status(400).json({
        message: "Password reset link or token is invalid or has expired. Please request a new reset link.",
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    return res.status(200).json({
      message: "Password updated successfully. You may now sign in with your new password.",
    });
  } catch (error) {
    return next(error);
  }
};

// AUTHENTICATED PASSWORD CHANGE — Requires current password
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Current password and new password are required.",
      });
    }

    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long.",
      });
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: "User account not found." });
    }

    const matches = await bcrypt.compare(currentPassword, user.password);
    if (!matches) {
      return res.status(401).json({
        message: "Current password is incorrect.",
      });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    return res.status(200).json({
      message: "Your password has been updated successfully.",
    });
  } catch (error) {
    return next(error);
  }
};

// CURRENT SESSION VERIFICATION
const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }
    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  changePassword,
  getMe,
};
