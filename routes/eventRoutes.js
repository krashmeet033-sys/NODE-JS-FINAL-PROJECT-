const express = require("express");

const {
  getPlatformStats,
  createEvent,
  getEvents,
  getMyEvents,
  getEventById,
  updateEvent,
  deleteEvent,
} = require("../controllers/eventController");

const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

// Public platform aggregate stats
router.get("/stats", getPlatformStats);

// Organizer's own events (or all for admin)
router.get("/my", protect, authorize("organizer", "admin"), getMyEvents);

// Organizer / Admin only create
router.post("/", protect, authorize("organizer", "admin"), createEvent);

// Public event viewing
router.get("/", getEvents);
router.get("/:id", getEventById);

// Organizer owner / Admin only modify/delete
router.put("/:id", protect, authorize("organizer", "admin"), updateEvent);
router.delete("/:id", protect, authorize("organizer", "admin"), deleteEvent);

module.exports = router;
