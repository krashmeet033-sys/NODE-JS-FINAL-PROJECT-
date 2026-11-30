const mongoose = require("mongoose");
const Submission = require("../models/Submission");
const Event = require("../models/Event");
const Team = require("../models/Team");
const Participant = require("../models/Participant");
const Score = require("../models/Score");

// CREATE SUBMISSION — Student only
const createSubmission = async (req, res) => {
  try {
    const { title, description, githubUrl, demoUrl, track, team, event } = req.body;

    if (!title || !description || !githubUrl || !team || !event) {
      return res.status(400).json({
        message: "Title, description, githubUrl, team ID, and event ID are required."
      });
    }

    if (!mongoose.Types.ObjectId.isValid(event) || !mongoose.Types.ObjectId.isValid(team)) {
      return res.status(400).json({
        message: "Invalid event or team ID."
      });
    }

    // Verify Event exists
    const existingEvent = await Event.findById(event);
    if (!existingEvent) {
      return res.status(404).json({ message: "Event not found." });
    }

    // Deadline check: If endDate or registrationDeadline is past
    const deadline = existingEvent.endDate || existingEvent.registrationDeadline;
    if (deadline && new Date() > new Date(deadline)) {
      return res.status(400).json({
        message: "Submission deadline has passed. Submissions are now closed for this hackathon."
      });
    }

    // Verify that the student is actually a registered member of this team in this event
    const participant = await Participant.findOne({
      event,
      team,
      student: req.user._id
    });

    if (!participant) {
      return res.status(403).json({
        message: "Access denied. You are not a registered participant in this squad."
      });
    }

    // Check if team already submitted
    const existingSubmission = await Submission.findOne({ event, team });
    if (existingSubmission) {
      return res.status(409).json({
        message: "Your squad has already submitted a project for this hackathon. You may update your existing submission before the deadline."
      });
    }

    // Basic URL validation
    const urlPattern = /^(https?:\/\/)/i;
    if (!urlPattern.test(githubUrl.trim())) {
      return res.status(400).json({
        message: "Invalid GitHub URL. Must begin with http:// or https://"
      });
    }

    const submission = await Submission.create({
      title: title.trim(),
      description: description.trim(),
      githubUrl: githubUrl.trim(),
      demoUrl: demoUrl ? demoUrl.trim() : "",
      track: track ? track.trim() : (existingEvent.tracks?.[0] || "General / Open Innovation"),
      team,
      event,
      submittedBy: req.user._id,
      status: "submitted"
    });

    const populated = await Submission.findById(submission._id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize endDate")
      .populate("submittedBy", "name email");

    res.status(201).json({
      message: "Project submitted successfully!",
      submission: populated
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Your squad has already submitted a project for this event."
      });
    }
    res.status(500).json({
      message: "Failed to create submission",
      error: error.message
    });
  }
};

// UPDATE SUBMISSION — Student team member only (before deadline)
const updateSubmission = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, githubUrl, demoUrl, track } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(id);
    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    // Check student membership
    const participant = await Participant.findOne({
      event: submission.event,
      team: submission.team,
      student: req.user._id
    });

    if (!participant) {
      return res.status(403).json({
        message: "Access denied. Only registered squad members can edit this submission."
      });
    }

    // Check deadline
    const event = await Event.findById(submission.event);
    const deadline = event?.endDate || event?.registrationDeadline;
    if (deadline && new Date() > new Date(deadline)) {
      return res.status(400).json({
        message: "Submission deadline has passed. Edits are no longer allowed."
      });
    }

    if (title) submission.title = title.trim();
    if (description) submission.description = description.trim();
    if (githubUrl) {
      if (!/^(https?:\/\/)/i.test(githubUrl.trim())) {
        return res.status(400).json({ message: "Invalid GitHub URL." });
      }
      submission.githubUrl = githubUrl.trim();
    }
    if (demoUrl !== undefined) submission.demoUrl = demoUrl.trim();
    if (track) submission.track = track.trim();

    await submission.save();

    const populated = await Submission.findById(submission._id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize endDate")
      .populate("submittedBy", "name email");

    res.status(200).json({
      message: "Submission updated successfully",
      submission: populated
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to update submission",
      error: error.message
    });
  }
};

// GET MY SUBMISSIONS — Student only
const getMySubmissions = async (req, res) => {
  try {
    const enrollments = await Participant.find({ student: req.user._id });
    const teamIds = enrollments.map(e => e.team);

    const submissions = await Submission.find({
      $or: [
        { team: { $in: teamIds } },
        { submittedBy: req.user._id }
      ]
    })
      .populate("team", "name")
      .populate("event", "name maxTeamSize status format endDate")
      .populate("submittedBy", "name email")
      .sort({ createdAt: -1 });

    // Include score info if evaluated
    const populatedWithScores = await Promise.all(
      submissions.map(async (sub) => {
        const score = await Score.findOne({ submission: sub._id })
          .populate("judge", "name");
        return {
          ...sub.toObject(),
          score: score || null
        };
      })
    );

    res.status(200).json({
      count: populatedWithScores.length,
      submissions: populatedWithScores
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch student submissions",
      error: error.message
    });
  }
};

// GET SUBMISSIONS BY EVENT — Organizer / Admin (or Student's team submission)
const getSubmissionsByEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID." });
    }

    let filter = { event: eventId };

    // If student, filter to their team's submission only
    if (req.user.role === "student") {
      const enrollments = await Participant.find({
        event: eventId,
        student: req.user._id
      });
      const teamIds = enrollments.map(e => e.team);
      filter.team = { $in: teamIds };
    }

    const submissions = await Submission.find(filter)
      .populate("team", "name")
      .populate("event", "name maxTeamSize")
      .populate("submittedBy", "name email")
      .sort({ createdAt: -1 });

    const submissionsWithScores = await Promise.all(
      submissions.map(async (sub) => {
        const score = await Score.findOne({ submission: sub._id })
          .populate("judge", "name email");
        return {
          ...sub.toObject(),
          score: score || null
        };
      })
    );

    res.status(200).json({
      count: submissionsWithScores.length,
      submissions: submissionsWithScores
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch event submissions",
      error: error.message
    });
  }
};

// GET SINGLE SUBMISSION
const getSubmissionById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize tracks format endDate")
      .populate("submittedBy", "name email");

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    const score = await Score.findOne({ submission: submission._id })
      .populate("judge", "name email");

    res.status(200).json({
      submission: {
        ...submission.toObject(),
        score: score || null
      }
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch submission",
      error: error.message
    });
  }
};

module.exports = {
  createSubmission,
  updateSubmission,
  getMySubmissions,
  getSubmissionsByEvent,
  getSubmissionById
};
