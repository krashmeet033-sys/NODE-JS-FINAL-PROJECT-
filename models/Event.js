const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    maxTeamSize: {
      type: Number,
      required: true,
      min: 1
    },

    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    format: {
      type: String,
      enum: ["online", "offline", "hybrid"],
      default: "online"
    },

    registrationDeadline: {
      type: Date,
      default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    },

    startDate: {
      type: Date,
      default: () => new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
    },

    endDate: {
      type: Date,
      default: () => new Date(Date.now() + 16 * 24 * 60 * 60 * 1000)
    },

    prizePool: {
      type: String,
      default: "$5,000",
      trim: true
    },

    tracks: {
      type: [String],
      default: ["AI / Machine Learning", "Web3 & Decentralized", "Cloud & DevOps", "Open Innovation"]
    },

    themes: {
      type: String,
      default: "Architect scalable, innovative software solutions addressing real-world challenges.",
      trim: true
    },

    status: {
      type: String,
      enum: ["upcoming", "open", "live", "completed"],
      default: "open"
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Event", eventSchema);
