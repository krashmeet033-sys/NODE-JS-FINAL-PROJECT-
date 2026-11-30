const express = require("express");
const {
  createSubmission,
  updateSubmission,
  getMySubmissions,
  getSubmissionsByEvent,
  getSubmissionById
} = require("../controllers/submissionController");
const { protect } = require("../middleware/authMiddleware");
const authorize = require("../middleware/roleMiddleware");

const router = express.Router();

router.use(protect);

router.post("/", authorize("student"), createSubmission);
router.put("/:id", authorize("student"), updateSubmission);
router.get("/my", authorize("student"), getMySubmissions);
router.get("/event/:eventId", getSubmissionsByEvent);
router.get("/:id", getSubmissionById);

module.exports = router;
