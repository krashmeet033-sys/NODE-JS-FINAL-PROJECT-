const mongoose = require("mongoose");
const Score = require("../models/Score");
const Submission = require("../models/Submission");
const Event = require("../models/Event");

const isValidScoreValue = (val) => {
  if (val === undefined || val === null || val === "" || typeof val === "boolean") {
    return false;
  }
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 && num <= 25;
};

// SCORE A SUBMISSION — Event Owner Organizer or Admin only
const scoreSubmission = async (req, res, next) => {
  try {
    const {
      submissionId,
      innovation,
      technicalImplementation,
      designAndUx,
      presentation,
      feedback,
    } = req.body || {};

    if (!submissionId) {
      return res.status(400).json({ message: "submissionId is required." });
    }

    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(submissionId);
    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    const event = await Event.findById(submission.event);
    if (!event) {
      return res.status(404).json({ message: "Parent event not found." });
    }

    if (req.user.role !== "admin" && event.organizer.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        message: "Access denied. Only the organizer of this event or an administrator can score submissions.",
      });
    }

    const criteria = [
      { name: "innovation", val: innovation },
      { name: "technicalImplementation", val: technicalImplementation },
      { name: "designAndUx", val: designAndUx },
      { name: "presentation", val: presentation },
    ];

    for (const c of criteria) {
      if (!isValidScoreValue(c.val)) {
        return res.status(400).json({
          message: `${c.name} score must be a valid number between 0 and 25.`,
        });
      }
    }

    const inno = Number(innovation);
    const tech = Number(technicalImplementation);
    const design = Number(designAndUx);
    const pres = Number(presentation);
    const totalScore = inno + tech + design + pres; // Exact sum 0–100

    const score = await Score.findOneAndUpdate(
      { submission: submission._id, judge: req.user._id },
      {
        submission: submission._id,
        event: submission.event,
        team: submission.team,
        judge: req.user._id,
        innovation: inno,
        technicalImplementation: tech,
        designAndUx: design,
        presentation: pres,
        totalScore,
        feedback: feedback ? String(feedback).trim() : "",
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    submission.status = "evaluated";
    await submission.save();

    const populatedScore = await Score.findById(score._id)
      .populate("submission", "title track githubUrl demoUrl")
      .populate("team", "name")
      .populate("judge", "name email");

    return res.status(200).json({
      message: "Submission evaluated and scored successfully!",
      score: populatedScore,
    });
  } catch (error) {
    return next(error);
  }
};

// GET EVENT LEADERBOARD — Public / Authenticated
const getEventLeaderboard = async (req, res, next) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID." });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: "Event not found." });
    }

    const scores = await Score.find({ event: eventId })
      .populate("submission", "title description githubUrl demoUrl track status")
      .populate("team", "name")
      .populate("judge", "name")
      .sort({ totalScore: -1 });

    const submissionScoreMap = {};
    for (const s of scores) {
      if (!s.submission) continue;
      const subId = s.submission._id.toString();
      if (!submissionScoreMap[subId]) {
        submissionScoreMap[subId] = {
          submissionId: s.submission._id,
          title: s.submission.title,
          description: s.submission.description,
          githubUrl: s.submission.githubUrl,
          demoUrl: s.submission.demoUrl,
          track: s.submission.track,
          team: s.team,
          scores: [],
          totalScoreSum: 0,
          innoSum: 0,
          techSum: 0,
          designSum: 0,
          presSum: 0,
        };
      }
      submissionScoreMap[subId].scores.push({
        judgeName: s.judge?.name || "Evaluator",
        innovation: s.innovation,
        technicalImplementation: s.technicalImplementation,
        designAndUx: s.designAndUx,
        presentation: s.presentation,
        totalScore: s.totalScore,
        feedback: s.feedback,
      });
      submissionScoreMap[subId].totalScoreSum += s.totalScore;
      submissionScoreMap[subId].innoSum += s.innovation;
      submissionScoreMap[subId].techSum += s.technicalImplementation;
      submissionScoreMap[subId].designSum += s.designAndUx;
      submissionScoreMap[subId].presSum += s.presentation;
    }

    const round1 = (n) => Math.round(n * 10) / 10;

    const leaderboard = Object.values(submissionScoreMap)
      .map((item) => {
        const count = item.scores.length;
        return {
          submissionId: item.submissionId,
          title: item.title,
          description: item.description,
          githubUrl: item.githubUrl,
          demoUrl: item.demoUrl,
          track: item.track,
          team: item.team,
          finalScore: round1(item.totalScoreSum / count),
          criteriaAverages: {
            innovation: round1(item.innoSum / count),
            technicalImplementation: round1(item.techSum / count),
            designAndUx: round1(item.designSum / count),
            presentation: round1(item.presSum / count),
          },
          evaluationsCount: count,
          scores: item.scores,
        };
      })
      .sort((a, b) => b.finalScore - a.finalScore)
      .map((entry, index) => ({
        rank: index + 1,
        ...entry,
      }));

    return res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        prizePool: event.prizePool,
        status: event.status,
      },
      count: leaderboard.length,
      leaderboard,
    });
  } catch (error) {
    return next(error);
  }
};

// GET SCORES FOR SINGLE SUBMISSION — Event Organizer Owner or Admin
const getSubmissionScores = async (req, res, next) => {
  try {
    const { submissionId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const submission = await Submission.findById(submissionId).populate("event", "organizer");
    if (!submission) {
      return res.status(404).json({ message: "Submission not found." });
    }

    if (
      req.user.role !== "admin" &&
      submission.event?.organizer?.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        message: "Access denied. Only the event organizer or an administrator can inspect raw judge scores.",
      });
    }

    const scores = await Score.find({ submission: submissionId })
      .populate("judge", "name email")
      .populate("team", "name");

    return res.status(200).json({
      count: scores.length,
      scores,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  scoreSubmission,
  getEventLeaderboard,
  getSubmissionScores,
};
