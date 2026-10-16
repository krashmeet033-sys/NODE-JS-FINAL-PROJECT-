
require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");

async function resetOrganizerPassword() {
  try {
    await mongoose.connect(process.env.MONGO_URI);

    const email = "organizer@example.com";
    const newPassword = "OrganizerTest2026!";

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const user = await User.findOneAndUpdate(
      { email, role: "organizer" },
      { password: hashedPassword },
      { new: true }
    );

    if (!user) {
      console.log("Organizer account not found. Password not changed.");
      return;
    }

    console.log("Organizer password reset successfully.");
    console.log("Email:", email);
    console.log("New password:", newPassword);
  } catch (error) {
    console.error("Password reset failed:", error.message);
  } finally {
    await mongoose.disconnect();
  }
}

resetOrganizerPassword();
