const mongoose = require("mongoose");
const Submission = require("../models/Submission");
const Event = require("../models/Event");
const Participant = require("../models/Participant");
const Score = require("../models/Score");

const isSafeHttpUrl = (val) => {
  if (typeof val !== "string") return false;
  try {
    const parsed = new URL(val.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const summarizeScores = (scores) => {
  if (!scores || scores.length === 0) return null;
  const count = scores.length;
  const sum = (key) => scores.reduce((acc, s) => acc + Number(s[key] || 0), 0);
  return {
    evaluationsCount: count,
    innovation: Math.round((sum("innovation") / count) * 10) / 10,
    technicalImplementation: Math.round((sum("technicalImplementation") / count) * 10) / 10,
    designAndUx: Math.round((sum("designAndUx") / count) * 10) / 10,
    presentation: Math.round((sum("presentation") / count) * 10) / 10,
    totalScore: Math.round((sum("totalScore") / count) * 10) / 10,
    feedback: scores[0]?.feedback || "",
    judge: scores[0]?.judge || null,
  };
};

// CREATE SUBMISSION — Student only
const createSubmission = async (req, res, next) => {
  try {
    const { title, description, githubUrl, demoUrl, track, team, event } = req.body || {};

    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim() ||
      typeof githubUrl !== "string" ||
      !githubUrl.trim() ||
      !team ||
      !event
    ) {
      return res.status(400).json({
        message: "Title, description, githubUrl, team ID, and event ID are required.",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(event) || !mongoose.Types.ObjectId.isValid(team)) {
      return res.status(400).json({ message: "Invalid event or team ID." });
    }

    const existingEvent = await Event.findById(event);
    if (!existingEvent) {
      return res.status(404).json({ message: "Event not found." });
    }

    if (existingEvent.status === "completed") {
      return res.status(400).json({
        message: "This hackathon has already completed. Submissions are closed.",
      });
    }

    const deadline = existingEvent.endDate || existingEvent.registrationDeadline;
    if (deadline && new Date() > new Date(deadline)) {
      return res.status(400).json({
        message: "Submission deadline has passed. Submissions are now closed for this hackathon.",
      });
    }

    const participant = await Participant.findOne({
      event,
      team,
      student: req.user._id,
    });

    if (!participant) {
      return res.status(403).json({
        message: "Access denied. You are not a registered participant in this squad.",
      });
    }

    const existingSubmission = await Submission.findOne({ event, team });
    if (existingSubmission) {
      return res.status(409).json({
        message:
          "Your squad has already submitted a project for this hackathon. You may update your existing submission before the deadline.",
      });
    }

    if (!isSafeHttpUrl(githubUrl)) {
      return res.status(400).json({
        message: "Invalid GitHub URL. Must be a valid http:// or https:// URL.",
      });
    }

    const trimmedDemo = typeof demoUrl === "string" ? demoUrl.trim() : "";
    if (trimmedDemo && !isSafeHttpUrl(trimmedDemo)) {
      return res.status(400).json({
        message: "Invalid Demo URL. Must be a valid http:// or https:// URL.",
      });
    }

    const submission = await Submission.create({
      title: title.trim(),
      description: description.trim(),
      githubUrl: githubUrl.trim(),
      demoUrl: trimmedDemo,
      track:
        typeof track === "string" && track.trim()
          ? track.trim()
          : existingEvent.tracks?.[0] || "General / Open Innovation",
      team,
      event,
      submittedBy: req.user._id,
      status: "submitted",
    });

    const populated = await Submission.findById(submission._id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize endDate")
      .populate("submittedBy", "name email");

    return res.status(201).json({
      message: "Project submitted successfully!",
      submission: populated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Your squad has already submitted a project for this event.",
      });
    }
    return next(error);
  }
};

// UPDATE SUBMISSION — Student team member only (before deadline)
const updateSubmission = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, description, githubUrl, demoUrl, track } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(id);
    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    const participant = await Participant.findOne({
      event: submission.event,
      team: submission.team,
      student: req.user._id,
    });

    if (!participant) {
      return res.status(403).json({
        message: "Access denied. Only registered squad members can edit this submission.",
      });
    }

    const event = await Event.findById(submission.event);
    if (event?.status === "completed") {
      return res.status(400).json({
        message: "Cannot edit submission after the event has completed.",
      });
    }

    const deadline = event?.endDate || event?.registrationDeadline;
    if (deadline && new Date() > new Date(deadline)) {
      return res.status(400).json({
        message: "Submission deadline has passed. Edits are no longer allowed.",
      });
    }

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ message: "Project title cannot be empty." });
      }
      submission.title = title.trim();
    }

    if (description !== undefined) {
      if (typeof description !== "string" || !description.trim()) {
        return res.status(400).json({ message: "Project description cannot be empty." });
      }
      submission.description = description.trim();
    }

    if (githubUrl !== undefined) {
      if (!isSafeHttpUrl(githubUrl)) {
        return res.status(400).json({
          message: "Invalid GitHub URL. Must be a valid http:// or https:// URL.",
        });
      }
      submission.githubUrl = githubUrl.trim();
    }

    if (demoUrl !== undefined) {
      const trimmedDemo = typeof demoUrl === "string" ? demoUrl.trim() : "";
      if (trimmedDemo && !isSafeHttpUrl(trimmedDemo)) {
        return res.status(400).json({
          message: "Invalid Demo URL. Must be a valid http:// or https:// URL.",
        });
      }
      submission.demoUrl = trimmedDemo;
    }

    if (typeof track === "string" && track.trim()) {
      submission.track = track.trim();
    }

    await submission.save();

    const populated = await Submission.findById(submission._id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize endDate")
      .populate("submittedBy", "name email");

    return res.status(200).json({
      message: "Submission updated successfully",
      submission: populated,
    });
  } catch (error) {
    return next(error);
  }
};

// GET MY SUBMISSIONS — Student only
const getMySubmissions = async (req, res, next) => {
  try {
    const enrollments = await Participant.find({ student: req.user._id });
    const teamIds = enrollments.map((e) => e.team);

    const submissions = await Submission.find({
      $or: [{ team: { $in: teamIds } }, { submittedBy: req.user._id }],
    })
      .populate("team", "name")
      .populate("event", "name maxTeamSize status format endDate")
      .populate("submittedBy", "name email")
      .sort({ createdAt: -1 });

    const populatedWithScores = await Promise.all(
      submissions.map(async (sub) => {
        const scores = await Score.find({ submission: sub._id })
          .populate("judge", "name")
          .sort({ updatedAt: -1 });
        return {
          ...sub.toObject(),
          score: summarizeScores(scores),
        };
      })
    );

    return res.status(200).json({
      count: populatedWithScores.length,
      submissions: populatedWithScores,
    });
  } catch (error) {
    return next(error);
  }
};

// GET SUBMISSIONS BY EVENT — Organizer owner / Admin (or Student's own team submission)
const getSubmissionsByEvent = async (req, res, next) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID." });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: "Event not found." });
    }

    const filter = { event: eventId };

    if (req.user.role === "student") {
      const enrollments = await Participant.find({
        event: eventId,
        student: req.user._id,
      });
      const teamIds = enrollments.map((e) => e.team);
      filter.team = { $in: teamIds };
    } else if (req.user.role === "organizer") {
      if (event.organizer.toString() !== req.user._id.toString()) {
        return res.status(403).json({
          message: "Access denied. Only the organizer of this event can review all submissions.",
        });
      }
    }

    const submissions = await Submission.find(filter)
      .populate("team", "name")
      .populate("event", "name maxTeamSize")
      .populate("submittedBy", "name email")
      .sort({ createdAt: -1 });

    const submissionsWithScores = await Promise.all(
      submissions.map(async (sub) => {
        const scores = await Score.find({ submission: sub._id })
          .populate("judge", "name email")
          .sort({ updatedAt: -1 });
        return {
          ...sub.toObject(),
          score: summarizeScores(scores),
        };
      })
    );

    return res.status(200).json({
      count: submissionsWithScores.length,
      submissions: submissionsWithScores,
    });
  } catch (error) {
    return next(error);
  }
};

// GET SINGLE SUBMISSION — Squad Member, Event Organizer, or Admin only
const getSubmissionById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(id)
      .populate("team", "name")
      .populate("event", "name maxTeamSize tracks format endDate organizer")
      .populate("submittedBy", "name email");

    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    const isAdmin = req.user.role === "admin";
    const isOrganizerOwner =
      req.user.role === "organizer" &&
      submission.event?.organizer?.toString() === req.user._id.toString();

    let isSquadMember = false;
    if (!isAdmin && !isOrganizerOwner) {
      const membership = await Participant.findOne({
        event: submission.event._id,
        team: submission.team._id,
        student: req.user._id,
      });
      isSquadMember = Boolean(membership);
    }

    if (!isAdmin && !isOrganizerOwner && !isSquadMember) {
      return res.status(403).json({
        message: "Access denied. You do not have permission to view this submission.",
      });
    }

    const scores = await Score.find({ submission: submission._id })
      .populate("judge", "name")
      .sort({ updatedAt: -1 });

    return res.status(200).json({
      submission: {
        ...submission.toObject(),
        score: summarizeScores(scores),
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createSubmission,
  updateSubmission,
  getMySubmissions,
  getSubmissionsByEvent,
  getSubmissionById,
};
