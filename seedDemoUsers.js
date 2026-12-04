require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const connectDB = require("./config/db");
const User = require("./models/User");
const Event = require("./models/Event");

const demoUsers = [
  {
    name: "Alex Rivera",
    email: "student@example.com",
    password: "StudentTest2026!",
    role: "student"
  },
  {
    name: "Prof. Jenkins",
    email: "organizer@example.com",
    password: "OrganizerTest2026!",
    role: "organizer"
  },
  {
    name: "System Admin",
    email: "admin@example.com",
    password: "AdminTest2026!",
    role: "admin"
  }
];

const demoEvents = [
  {
    name: "National CodeSprint Hackathon 2026",
    maxTeamSize: 4
  },
  {
    name: "Algorithmic Mastery Cup",
    maxTeamSize: 2
  },
  {
    name: "Cloud & AI Collegiate Championship",
    maxTeamSize: 3
  }
];

async function seed() {
  try {
    await connectDB();

    const resetExistingPasswords = process.argv.includes("--reset-demo-passwords");

    console.log("--- Seeding Demo Users (Non-Destructive) ---");
    let organizerUser = null;

    for (const demo of demoUsers) {
      const email = demo.email.toLowerCase().trim();

      let user = await User.findOne({ email });
      if (user) {
        if (resetExistingPasswords) {
          user.name = demo.name;
          user.password = await bcrypt.hash(demo.password, 10);
          user.role = demo.role;
          await user.save();
          console.log(`Updated existing user credentials (--reset-demo-passwords): [${demo.role.toUpperCase()}] ${email}`);
        } else {
          console.log(`Preserved existing user: [${user.role.toUpperCase()}] ${email} (${user.name})`);
        }
      } else {
        const hashedPassword = await bcrypt.hash(demo.password, 10);
        user = await User.create({
          name: demo.name,
          email,
          password: hashedPassword,
          role: demo.role
        });
        console.log(`Created new user: [${demo.role.toUpperCase()}] ${email} (${demo.name})`);
      }

      if (user.role === "organizer" || demo.role === "organizer") {
        organizerUser = user;
      }
    }

    console.log("\n--- Checking Demo Events ---");
    if (organizerUser) {
      const existingEventsCount = await Event.countDocuments();
      if (existingEventsCount === 0) {
        console.log("No events found. Seeding initial demo events...");
        for (const evt of demoEvents) {
          await Event.create({
            name: evt.name,
            maxTeamSize: evt.maxTeamSize,
            organizer: organizerUser._id
          });
          console.log(`Created demo event: "${evt.name}" (Max Team Size: ${evt.maxTeamSize})`);
        }
      } else {
        console.log(`Existing events found: ${existingEventsCount}. Skipping event overwrite.`);
      }
    }

    console.log("\nSeeding complete! Demo credentials verified and ready.");
  } catch (error) {
    console.error("Seeding failed:", error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log("Database connection closed.");
    process.exit(0);
  }
}

seed();
