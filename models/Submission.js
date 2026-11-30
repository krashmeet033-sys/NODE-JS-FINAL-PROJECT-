const mongoose = require("mongoose");

const submissionSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true
    },

    description: {
      type: String,
      required: true,
      trim: true
    },

    githubUrl: {
      type: String,
      required: true,
      trim: true
    },

    demoUrl: {
      type: String,
      default: "",
      trim: true
    },

    track: {
      type: String,
      required: true,
      trim: true,
      default: "General / Open Innovation"
    },

    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true
    },

    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },

    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    status: {
      type: String,
      enum: ["submitted", "under_review", "evaluated"],
      default: "submitted"
    }
  },
  {
    timestamps: true
  }
);

submissionSchema.index(
  { team: 1, event: 1 },
  { unique: true }
);

module.exports = mongoose.model("Submission", submissionSchema);
