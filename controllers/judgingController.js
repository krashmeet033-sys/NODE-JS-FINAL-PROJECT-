const mongoose = require("mongoose");
const Score = require("../models/Score");
const Submission = require("../models/Submission");
const Event = require("../models/Event");

// SCORE A SUBMISSION — Organizer or Admin only
const scoreSubmission = async (req, res) => {
  try {
    const {
      submissionId,
      innovation,
      technicalImplementation,
      designAndUx,
      presentation,
      feedback
    } = req.body;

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

    // Validate 4 criteria (each 0 to 25)
    const criteria = [
      { name: "innovation", val: innovation },
      { name: "technicalImplementation", val: technicalImplementation },
      { name: "designAndUx", val: designAndUx },
      { name: "presentation", val: presentation }
    ];

    for (const c of criteria) {
      const num = Number(c.val);
      if (isNaN(num) || num < 0 || num > 25) {
        return res.status(400).json({
          message: `${c.name} score must be a number between 0 and 25.`
        });
      }
    }

    const inno = Number(innovation);
    const tech = Number(technicalImplementation);
    const design = Number(designAndUx);
    const pres = Number(presentation);
    const totalScore = inno + tech + design + pres; // Exact sum 0–100

    // Upsert judge score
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
        feedback: feedback ? String(feedback).trim() : ""
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Update submission status to evaluated
    submission.status = "evaluated";
    await submission.save();

    const populatedScore = await Score.findById(score._id)
      .populate("submission", "title track githubUrl demoUrl")
      .populate("team", "name")
      .populate("judge", "name email");

    res.status(200).json({
      message: "Submission evaluated and scored successfully!",
      score: populatedScore
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to score submission",
      error: error.message
    });
  }
};

// GET EVENT LEADERBOARD — Public / Authenticated
const getEventLeaderboard = async (req, res) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID." });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: "Event not found." });
    }

    // Retrieve all scores for this event
    const scores = await Score.find({ event: eventId })
      .populate("submission", "title description githubUrl demoUrl track status")
      .populate("team", "name")
      .populate("judge", "name")
      .sort({ totalScore: -1 });

    // Group scores by submission if multiple evaluations occur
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
          totalScoreSum: 0
        };
      }
      submissionScoreMap[subId].scores.push({
        judgeName: s.judge?.name || "Evaluator",
        innovation: s.innovation,
        technicalImplementation: s.technicalImplementation,
        designAndUx: s.designAndUx,
        presentation: s.presentation,
        totalScore: s.totalScore,
        feedback: s.feedback
      });
      submissionScoreMap[subId].totalScoreSum += s.totalScore;
    }

    // Convert to sorted ranked leaderboard array
    const leaderboard = Object.values(submissionScoreMap)
      .map((item) => {
        const avgScore = Math.round((item.totalScoreSum / item.scores.length) * 10) / 10;
        return {
          submissionId: item.submissionId,
          title: item.title,
          description: item.description,
          githubUrl: item.githubUrl,
          demoUrl: item.demoUrl,
          track: item.track,
          team: item.team,
          finalScore: avgScore,
          evaluationsCount: item.scores.length,
          scores: item.scores
        };
      })
      .sort((a, b) => b.finalScore - a.finalScore)
      .map((entry, index) => ({
        rank: index + 1,
        ...entry
      }));

    res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        prizePool: event.prizePool,
        status: event.status
      },
      count: leaderboard.length,
      leaderboard
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to generate event leaderboard",
      error: error.message
    });
  }
};

// GET SCORES FOR SINGLE SUBMISSION — Organizer or Admin
const getSubmissionScores = async (req, res) => {
  try {
    const { submissionId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(submissionId)) {
      return res.status(400).json({ message: "Invalid submission ID." });
    }

    const scores = await Score.find({ submission: submissionId })
      .populate("judge", "name email")
      .populate("team", "name");

    res.status(200).json({
      count: scores.length,
      scores
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch submission scores",
      error: error.message
    });
  }
};

module.exports = {
  scoreSubmission,
  getEventLeaderboard,
  getSubmissionScores
};
