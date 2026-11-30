const mongoose = require("mongoose");
const Event = require("../models/Event");

// CREATE EVENT — Organizer only
const createEvent = async (req, res) => {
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
      status
    } = req.body;

    if (!name || maxTeamSize === undefined) {
      return res.status(400).json({
        message: "Event name and maxTeamSize are required"
      });
    }

    const teamSize = Number(maxTeamSize);
    if (!Number.isInteger(teamSize) || teamSize < 1) {
      return res.status(400).json({
        message: "maxTeamSize must be a positive integer"
      });
    }

    // Format tracks array
    let tracksArray = ["AI / Machine Learning", "Web3 & Decentralized", "Cloud & DevOps", "Open Innovation"];
    if (Array.isArray(tracks) && tracks.length > 0) {
      tracksArray = tracks.map(t => String(t).trim()).filter(Boolean);
    } else if (typeof tracks === "string" && tracks.trim()) {
      tracksArray = tracks.split(",").map(t => t.trim()).filter(Boolean);
    }

    const event = await Event.create({
      name: name.trim(),
      maxTeamSize: teamSize,
      organizer: req.user._id,
      format: ["online", "offline", "hybrid"].includes(format) ? format : "online",
      registrationDeadline: registrationDeadline ? new Date(registrationDeadline) : undefined,
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
      prizePool: prizePool ? String(prizePool).trim() : "$5,000",
      tracks: tracksArray,
      themes: themes ? String(themes).trim() : undefined,
      status: ["upcoming", "open", "live", "completed"].includes(status) ? status : "open"
    });

    const populatedEvent = await Event.findById(event._id).populate("organizer", "name email role");

    res.status(201).json({
      message: "Event created successfully",
      event: populatedEvent
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to create event",
      error: error.message
    });
  }
};

// GET ALL EVENTS (With optional search and status/format filters)
const getEvents = async (req, res) => {
  try {
    const { status, format, search } = req.query;
    const filter = {};

    if (status && ["upcoming", "open", "live", "completed"].includes(status)) {
      filter.status = status;
    }

    if (format && ["online", "offline", "hybrid"].includes(format)) {
      filter.format = format;
    }

    if (search && search.trim()) {
      filter.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { tracks: { $regex: search.trim(), $options: "i" } }
      ];
    }

    const events = await Event.find(filter)
      .populate("organizer", "name email role")
      .sort({ createdAt: -1 });

    res.status(200).json({
      count: events.length,
      events
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch events",
      error: error.message
    });
  }
};

// GET SINGLE EVENT
const getEventById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    const event = await Event.findById(id)
      .populate("organizer", "name email role");

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    res.status(200).json({
      event
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch event",
      error: error.message
    });
  }
};

// UPDATE EVENT — Organizer only
const updateEvent = async (req, res) => {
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
      status
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    if (name !== undefined) {
      event.name = String(name).trim();
    }

    if (maxTeamSize !== undefined) {
      const teamSize = Number(maxTeamSize);
      if (!Number.isInteger(teamSize) || teamSize < 1) {
        return res.status(400).json({
          message: "maxTeamSize must be a positive integer"
        });
      }
      event.maxTeamSize = teamSize;
    }

    if (format !== undefined && ["online", "offline", "hybrid"].includes(format)) {
      event.format = format;
    }

    if (registrationDeadline !== undefined) {
      event.registrationDeadline = new Date(registrationDeadline);
    }

    if (startDate !== undefined) {
      event.startDate = new Date(startDate);
    }

    if (endDate !== undefined) {
      event.endDate = new Date(endDate);
    }

    if (prizePool !== undefined) {
      event.prizePool = String(prizePool).trim();
    }

    if (tracks !== undefined) {
      if (Array.isArray(tracks)) {
        event.tracks = tracks.map(t => String(t).trim()).filter(Boolean);
      } else if (typeof tracks === "string") {
        event.tracks = tracks.split(",").map(t => t.trim()).filter(Boolean);
      }
    }

    if (themes !== undefined) {
      event.themes = String(themes).trim();
    }

    if (status !== undefined && ["upcoming", "open", "live", "completed"].includes(status)) {
      event.status = status;
    }

    await event.save();
    const populatedEvent = await Event.findById(event._id).populate("organizer", "name email role");

    res.status(200).json({
      message: "Event updated successfully",
      event: populatedEvent
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to update event",
      error: error.message
    });
  }
};

// DELETE EVENT — Organizer only
const deleteEvent = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    const event = await Event.findByIdAndDelete(id);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    res.status(200).json({
      message: "Event deleted successfully"
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to delete event",
      error: error.message
    });
  }
};

module.exports = {
  createEvent,
  getEvents,
  getEventById,
  updateEvent,
  deleteEvent
};
