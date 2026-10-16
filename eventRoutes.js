const express = require("express");

const {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent
} = require("../controllers/eventController");

const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

// Organizer only
router.post("/", protect, authorize("organizer"), createEvent);

// Public event viewing
router.get("/", getEvents);

router.get("/:id", getEventById);

// Organizer only
router.put("/:id", protect, authorize("organizer"), updateEvent);

router.delete("/:id", protect, authorize("organizer"), deleteEvent);

module.exports = router;