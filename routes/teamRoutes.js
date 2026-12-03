const express = require("express");

const {
  createTeam,
  joinTeam,
  getMyTeams,
  leaveTeam,
  removeTeamMember,
  getTeamsByEvent,
  getAvailableTeamsByEvent,
} = require("../controllers/teamController");

const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

// Student views their own enrolled teams & teammates
router.get("/my", protect, authorize("student"), getMyTeams);

// Student creates a team (student only)
router.post("/", protect, authorize("student"), createTeam);

// Authenticated users view available teams for an event (safe summary)
router.get("/event/:eventId/available", protect, getAvailableTeamsByEvent);

// Student joins a team (student only)
router.post("/:id/join", protect, authorize("student"), joinTeam);

// Student leaves a team (before submission)
router.delete("/:id/leave", protect, authorize("student"), leaveTeam);

// Remove team member (organizer owner, admin, or squad leader)
router.delete("/:id/members/:studentId", protect, removeTeamMember);

// Organizer owner or Admin views all teams and members for an event
router.get(
  "/event/:eventId",
  protect,
  authorize("organizer", "admin"),
  getTeamsByEvent
);

module.exports = router;
