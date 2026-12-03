const mongoose = require("mongoose");
const User = require("../models/User");

// GET ALL USERS (Admin Only)
const getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find({})
      .select("-password -resetPasswordToken -resetPasswordExpires")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      count: users.length,
      users,
    });
  } catch (error) {
    return next(error);
  }
};

// UPDATE USER ROLE (Admin Only)
const updateUserRole = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { role } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid user ID." });
    }

    if (!["student", "organizer", "admin"].includes(role)) {
      return res.status(400).json({
        message: "Invalid role. Role must be 'student', 'organizer', or 'admin'.",
      });
    }

    const user = await User.findById(id).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    if (user._id.toString() === req.user._id.toString() && role !== "admin") {
      return res.status(400).json({
        message: "Administrators cannot revoke their own admin privileges.",
      });
    }

    user.role = role;
    await user.save();

    return res.status(200).json({
      message: `User role updated successfully to ${role}.`,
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

module.exports = {
  getAllUsers,
  updateUserRole,
};
