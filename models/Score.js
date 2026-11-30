const mongoose = require("mongoose");

const scoreSchema = new mongoose.Schema(
  {
    submission: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Submission",
      required: true
    },

    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true
    },

    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Team",
      required: true
    },

    judge: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    innovation: {
      type: Number,
      required: true,
      min: 0,
      max: 25
    },

    technicalImplementation: {
      type: Number,
      required: true,
      min: 0,
      max: 25
    },

    designAndUx: {
      type: Number,
      required: true,
      min: 0,
      max: 25
    },

    presentation: {
      type: Number,
      required: true,
      min: 0,
      max: 25
    },

    totalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },

    feedback: {
      type: String,
      default: "",
      trim: true
    }
  },
  {
    timestamps: true
  }
);

scoreSchema.index(
  { submission: 1, judge: 1 },
  { unique: true }
);

module.exports = mongoose.model("Score", scoreSchema);
