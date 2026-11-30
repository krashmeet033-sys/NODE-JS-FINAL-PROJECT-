const express = require("express");

const {
  createTeam,
  joinTeam,
  getTeamsByEvent,
  getAvailableTeamsByEvent
} = require("../controllers/teamController");

const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

// Student creates a team
router.post("/", protect, createTeam);

// Student views available teams for an event (safe summary)
router.get("/event/:eventId/available", protect, getAvailableTeamsByEvent);

// Student joins a team
router.post("/:id/join", protect, joinTeam);

// Organizer views all teams and members for an event
router.get(
  "/event/:eventId",
  protect,
  authorize("organizer"),
  getTeamsByEvent
);

module.exports = router;