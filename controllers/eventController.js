const mongoose = require("mongoose");
const Event = require("../models/Event");
const Team = require("../models/Team");
const Participant = require("../models/Participant");
const Submission = require("../models/Submission");
const Score = require("../models/Score");

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseValidDate = (val, label) => {
  if (val === undefined || val === null || val === "") return { date: undefined };
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) {
    return { error: `Invalid date format for ${label}.` };
  }
  return { date: parsed };
};

// GET PLATFORM STATS — Public live metrics
const getPlatformStats = async (req, res, next) => {
  try {
    const [
      totalEvents,
      openEvents,
      liveEvents,
      totalTeams,
      totalParticipants,
      totalSubmissions,
      totalEvaluations,
    ] = await Promise.all([
      Event.countDocuments(),
      Event.countDocuments({ status: "open" }),
      Event.countDocuments({ status: "live" }),
      Team.countDocuments(),
      Participant.countDocuments(),
      Submission.countDocuments(),
      Score.countDocuments(),
    ]);

    return res.status(200).json({
      stats: {
        totalEvents,
        openEvents,
        liveEvents,
        activeEvents: openEvents + liveEvents,
        totalTeams,
        totalParticipants,
        totalSubmissions,
        totalEvaluations,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// CREATE EVENT — Organizer or Admin
const createEvent = async (req, res, next) => {
  try {
    const {
      name,
      maxTeamSize,
      format,
      registrationDeadline,
      startDate,
      endDate,
      prizePool,
      tracks,
      themes,
      status,
    } = req.body || {};

    if (typeof name !== "string" || !name.trim() || maxTeamSize === undefined) {
      return res.status(400).json({
        message: "Event name and maxTeamSize are required.",
      });
    }

    const teamSize = Number(maxTeamSize);
    if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 20) {
      return res.status(400).json({
        message: "maxTeamSize must be an integer between 1 and 20.",
      });
    }

    const regParsed = parseValidDate(registrationDeadline, "registrationDeadline");
    if (regParsed.error) return res.status(400).json({ message: regParsed.error });

    const startParsed = parseValidDate(startDate, "startDate");
    if (startParsed.error) return res.status(400).json({ message: startParsed.error });

    const endParsed = parseValidDate(endDate, "endDate");
    if (endParsed.error) return res.status(400).json({ message: endParsed.error });

    if (startParsed.date && endParsed.date && startParsed.date > endParsed.date) {
      return res.status(400).json({
        message: "Hackathon startDate cannot be after endDate.",
      });
    }

    if (regParsed.date && endParsed.date && regParsed.date > endParsed.date) {
      return res.status(400).json({
        message: "Registration deadline cannot be after final submission endDate.",
      });
    }

    let tracksArray = [
      "AI / Machine Learning",
      "Web3 & Decentralized",
      "Cloud & DevOps",
      "Open Innovation",
    ];
    if (Array.isArray(tracks) && tracks.length > 0) {
      tracksArray = tracks.map((t) => String(t).trim()).filter(Boolean);
    } else if (typeof tracks === "string" && tracks.trim()) {
      tracksArray = tracks.split(",").map((t) => t.trim()).filter(Boolean);
    }

    const event = await Event.create({
      name: name.trim(),
      maxTeamSize: teamSize,
      organizer: req.user._id,
      format: ["online", "offline", "hybrid"].includes(format) ? format : "online",
      registrationDeadline: regParsed.date,
      startDate: startParsed.date,
      endDate: endParsed.date,
      prizePool: prizePool ? String(prizePool).trim() : "$5,000",
      tracks: tracksArray,
      themes: themes ? String(themes).trim() : undefined,
      status: ["upcoming", "open", "live", "completed"].includes(status) ? status : "open",
    });

    const populatedEvent = await Event.findById(event._id).populate("organizer", "name email role");

    return res.status(201).json({
      message: "Event created successfully",
      event: populatedEvent,
    });
  } catch (error) {
    return next(error);
  }
};

// GET ALL EVENTS (With optional search and status/format filters)
const getEvents = async (req, res, next) => {
  try {
    const { status, format, search, organizer } = req.query;
    const filter = {};

    if (status && ["upcoming", "open", "live", "completed"].includes(status)) {
      filter.status = status;
    }

    if (format && ["online", "offline", "hybrid"].includes(format)) {
      filter.format = format;
    }

    if (organizer && mongoose.Types.ObjectId.isValid(organizer)) {
      filter.organizer = organizer;
    }

    if (search && String(search).trim()) {
      const safeRegex = escapeRegex(String(search).trim());
      filter.$or = [
        { name: { $regex: safeRegex, $options: "i" } },
        { tracks: { $regex: safeRegex, $options: "i" } },
        { themes: { $regex: safeRegex, $options: "i" } },
      ];
    }

    const events = await Event.find(filter)
      .populate("organizer", "name email role")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      count: events.length,
      events,
    });
  } catch (error) {
    return next(error);
  }
};

// GET ORGANIZER'S OWN EVENTS
const getMyEvents = async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? {} : { organizer: req.user._id };
    const events = await Event.find(filter)
      .populate("organizer", "name email role")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      count: events.length,
      events,
    });
  } catch (error) {
    return next(error);
  }
};

// GET SINGLE EVENT
const getEventById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await Event.findById(id).populate("organizer", "name email role");

    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    return res.status(200).json({ event });
  } catch (error) {
    return next(error);
  }
};

// UPDATE EVENT — Event Owner Organizer or Admin
const updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      name,
      maxTeamSize,
      format,
      registrationDeadline,
      startDate,
      endDate,
      prizePool,
      tracks,
      themes,
      status,
    } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const isOwner = event.organizer.toString() === req.user._id.toString();
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({
        message: "Access denied. Only the event creator or an administrator can modify this event.",
      });
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ message: "Event name cannot be empty." });
      }
      event.name = name.trim();
    }

    if (maxTeamSize !== undefined) {
      const teamSize = Number(maxTeamSize);
      if (!Number.isInteger(teamSize) || teamSize < 1 || teamSize > 20) {
        return res.status(400).json({
          message: "maxTeamSize must be an integer between 1 and 20.",
        });
      }
      // Prevent shrinking maxTeamSize below existing largest squad
      const teamCounts = await Participant.aggregate([
        { $match: { event: event._id } },
        { $group: { _id: "$team", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 1 },
      ]);
      const largestSquad = teamCounts[0]?.count || 0;
      if (teamSize < largestSquad) {
        return res.status(400).json({
          message: `Cannot reduce maxTeamSize to ${teamSize} because a registered squad already has ${largestSquad} members.`,
        });
      }
      event.maxTeamSize = teamSize;
    }

    if (format !== undefined) {
      if (!["online", "offline", "hybrid"].includes(format)) {
        return res.status(400).json({ message: "Invalid format. Must be online, offline, or hybrid." });
      }
      event.format = format;
    }

    const regParsed = parseValidDate(registrationDeadline, "registrationDeadline");
    if (regParsed.error) return res.status(400).json({ message: regParsed.error });
    if (regParsed.date) event.registrationDeadline = regParsed.date;

    const startParsed = parseValidDate(startDate, "startDate");
    if (startParsed.error) return res.status(400).json({ message: startParsed.error });
    if (startParsed.date) event.startDate = startParsed.date;

    const endParsed = parseValidDate(endDate, "endDate");
    if (endParsed.error) return res.status(400).json({ message: endParsed.error });
    if (endParsed.date) event.endDate = endParsed.date;

    if (event.startDate && event.endDate && event.startDate > event.endDate) {
      return res.status(400).json({ message: "startDate cannot be after endDate." });
    }

    if (prizePool !== undefined) {
      event.prizePool = String(prizePool).trim();
    }

    if (tracks !== undefined) {
      if (Array.isArray(tracks)) {
        event.tracks = tracks.map((t) => String(t).trim()).filter(Boolean);
      } else if (typeof tracks === "string") {
        event.tracks = tracks.split(",").map((t) => t.trim()).filter(Boolean);
      }
    }

    if (themes !== undefined) {
      event.themes = String(themes).trim();
    }

    if (status !== undefined) {
      if (!["upcoming", "open", "live", "completed"].includes(status)) {
        return res.status(400).json({ message: "Invalid event status." });
      }
      event.status = status;
    }

    await event.save();
    const populatedEvent = await Event.findById(event._id).populate("organizer", "name email role");

    return res.status(200).json({
      message: "Event updated successfully",
      event: populatedEvent,
    });
  } catch (error) {
    return next(error);
  }
};

// DELETE EVENT — Event Owner Organizer or Admin (with cascade cleanup)
const deleteEvent = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await Event.findById(id);
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const isOwner = event.organizer.toString() === req.user._id.toString();
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({
        message: "Access denied. Only the event creator or an administrator can delete this event.",
      });
    }

    await Promise.all([
      Score.deleteMany({ event: event._id }),
      Submission.deleteMany({ event: event._id }),
      Participant.deleteMany({ event: event._id }),
      Team.deleteMany({ event: event._id }),
    ]);

    await Event.findByIdAndDelete(event._id);

    return res.status(200).json({
      message: "Event and associated registrations deleted successfully",
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getPlatformStats,
  createEvent,
  getEvents,
  getMyEvents,
  getEventById,
  updateEvent,
  deleteEvent,
};
