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
  }
];

const demoEvents = [
  {
    title: "Algorithmic Titans 2026",
    description: "Compete against elite collegiate coders in multi-tier dynamic programming, graph algorithms, and advanced system design challenges. Cash pool and sponsor interviews await top finishers.",
    date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
    maxTeamSize: 4
  },
  {
    title: "NextGen AI & Cloud Hackathon",
    description: "Build cutting-edge full-stack AI applications integrating LLMs, real-time streaming, and cloud-native infrastructure over 48 hours of intense collaborative development.",
    date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days from now
    maxTeamSize: 3
  },
  {
    title: "CodeArena Cyber Clash",
    description: "Speed-coding tournament featuring binary exploitation, reverse engineering, web security, and high-performance algorithms under strict countdown timers.",
    date: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000), // 21 days from now
    maxTeamSize: 2
  }
];

async function seed() {
  try {
    await connectDB();

    console.log("--- Seeding Demo Users ---");
    let organizerUser = null;

    for (const demo of demoUsers) {
      const email = demo.email.toLowerCase().trim();
      const hashedPassword = await bcrypt.hash(demo.password, 10);

      let user = await User.findOne({ email });
      if (user) {
        user.name = demo.name;
        user.password = hashedPassword;
        user.role = demo.role;
        await user.save();
        console.log(`Updated existing user: [${demo.role.toUpperCase()}] ${email} (${demo.name})`);
      } else {
        user = await User.create({
          name: demo.name,
          email,
          password: hashedPassword,
          role: demo.role
        });
        console.log(`Created new user: [${demo.role.toUpperCase()}] ${email} (${demo.name})`);
      }

      if (demo.role === "organizer") {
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
            ...evt,
            createdBy: organizerUser._id
          });
          console.log(`Created demo event: "${evt.title}" (Max Team Size: ${evt.maxTeamSize})`);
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
