const mongoose = require("mongoose");
const Event = require("../models/Event");

// CREATE EVENT — Organizer only
const createEvent = async (req, res) => {
  try {
    const { name, maxTeamSize } = req.body;

    if (!name || maxTeamSize === undefined) {
      return res.status(400).json({
        message: "Event name and maxTeamSize are required"
      });
    }

    if (!Number.isInteger(maxTeamSize) || maxTeamSize < 1) {
      return res.status(400).json({
        message: "maxTeamSize must be a positive integer"
      });
    }

    const event = await Event.create({
      name,
      maxTeamSize,
      organizer: req.user._id
    });

    res.status(201).json({
      message: "Event created successfully",
      event
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to create event",
      error: error.message
    });
  }
};

// GET ALL EVENTS
const getEvents = async (req, res) => {
  try {
    const events = await Event.find()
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
    const { name, maxTeamSize } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    if (!name && maxTeamSize === undefined) {
      return res.status(400).json({
        message: "Provide name or maxTeamSize to update"
      });
    }

    if (
      maxTeamSize !== undefined &&
      (!Number.isInteger(maxTeamSize) || maxTeamSize < 1)
    ) {
      return res.status(400).json({
        message: "maxTeamSize must be a positive integer"
      });
    }

    const event = await Event.findById(id);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    if (name !== undefined) {
      event.name = name;
    }

    if (maxTeamSize !== undefined) {
      event.maxTeamSize = maxTeamSize;
    }

    await event.save();

    res.status(200).json({
      message: "Event updated successfully",
      event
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