const express = require("express");
const {
  scoreSubmission,
  getEventLeaderboard,
  getSubmissionScores
} = require("../controllers/judgingController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

// Publicly viewable leaderboard for any event
router.get("/leaderboard/:eventId", getEventLeaderboard);

// Organizer / Admin score actions
router.post("/score", protect, authorize("organizer", "admin"), scoreSubmission);
router.get("/submission/:submissionId", protect, authorize("organizer", "admin"), getSubmissionScores);

module.exports = router;
