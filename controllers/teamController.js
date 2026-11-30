
const mongoose = require("mongoose");
const Team = require("../models/Team");
const Event = require("../models/Event");
const Participant = require("../models/Participant");

// CREATE TEAM
const createTeam = async (req, res) => {
  try {
    const { name, event } = req.body;

    // Validate required fields
    if (
      typeof name !== "string" ||
      !name.trim() ||
      !event
    ) {
      return res.status(400).json({
        message: "Team name and event are required"
      });
    }

    // Validate Event ID
    if (!mongoose.Types.ObjectId.isValid(event)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    // Check whether event exists
    const existingEvent = await Event.findById(event);

    if (!existingEvent) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    // Prevent a student from joining multiple teams
    // in the same event
    const existingParticipant = await Participant.findOne({
      event: existingEvent._id,
      student: req.user._id
    });

    if (existingParticipant) {
      return res.status(409).json({
        message:
          "You already belong to a team in this event"
      });
    }

    // Check whether the team name already exists
    const existingTeam = await Team.findOne({
      name: name.trim(),
      event: existingEvent._id
    });

    if (existingTeam) {
      return res.status(409).json({
        message:
          "A team with this name already exists in this event"
      });
    }

    // Create the team
    const team = await Team.create({
      name: name.trim(),
      event: existingEvent._id,
      createdBy: req.user._id
    });

    // Add the creator as the first participant.
    // If this fails, remove the newly created team.
    try {
      await Participant.create({
        event: existingEvent._id,
        team: team._id,
        student: req.user._id
      });
    } catch (participantError) {
      await Team.findByIdAndDelete(team._id);
      throw participantError;
    }

    // Return the populated team details
    const populatedTeam = await Team.findById(team._id)
      .populate("event", "name maxTeamSize")
      .populate("createdBy", "name email role");

    return res.status(201).json({
      message: "Team created successfully",
      team: populatedTeam
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "You already belong to a team in this event"
      });
    }

    console.error("Create team error:", error.message);

    return res.status(500).json({
      message: "Failed to create team",
      error: error.message
    });
  }
};


// JOIN TEAM
const joinTeam = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate Team ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid team ID"
      });
    }

    // Find team
    const team = await Team.findById(id);

    if (!team) {
      return res.status(404).json({
        message: "Team not found"
      });
    }

    // Find event
    const event = await Event.findById(team.event);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    // Check whether student already belongs to a team
    // in this event
    const existingParticipant = await Participant.findOne({
      event: event._id,
      student: req.user._id
    });

    if (existingParticipant) {
      return res.status(409).json({
        message:
          "You already belong to a team in this event"
      });
    }

    // Count current team members
    const memberCount = await Participant.countDocuments({
      team: team._id
    });

    // Enforce maximum team size
    if (memberCount >= event.maxTeamSize) {
      return res.status(400).json({
        message:
          "Team has reached the maximum member limit"
      });
    }

    // Add student to team
    const participant = await Participant.create({
      event: event._id,
      team: team._id,
      student: req.user._id
    });

    // Return participant details
    const populatedParticipant = await Participant.findById(
      participant._id
    ).populate("student", "name email role");

    return res.status(201).json({
      message: "Student joined team successfully",
      participant: populatedParticipant
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "You already belong to a team in this event"
      });
    }

    console.error("Join team error:", error.message);

    return res.status(500).json({
      message: "Failed to join team",
      error: error.message
    });
  }
};


// ORGANIZER — VIEW TEAMS AND MEMBERS FOR AN EVENT
const getTeamsByEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

    // Validate Event ID
    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    // Check whether event exists
    const event = await Event.findById(eventId);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    // Find all teams for this event
    const teams = await Team.find({ event: eventId })
      .populate("createdBy", "name email role")
      .sort({ createdAt: -1 });

    // Get participants for every team
    const teamsWithMembers = await Promise.all(
      teams.map(async (team) => {
        const participants = await Participant.find({
          team: team._id
        }).populate("student", "name email role");

        return {
          ...team.toObject(),
          members: participants.map(
            (participant) => participant.student
          )
        };
      })
    );

    return res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        maxTeamSize: event.maxTeamSize
      },
      count: teamsWithMembers.length,
      teams: teamsWithMembers
    });
  } catch (error) {
    console.error("Get teams error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch teams",
      error: error.message
    });
  }
};


// STUDENT / AUTHENTICATED USER — VIEW AVAILABLE TEAMS FOR AN EVENT (SAFE SUMMARY)
const getAvailableTeamsByEvent = async (req, res) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({
        message: "Invalid event ID"
      });
    }

    const event = await Event.findById(eventId);

    if (!event) {
      return res.status(404).json({
        message: "Event not found"
      });
    }

    const teams = await Team.find({ event: eventId })
      .populate("createdBy", "name")
      .sort({ createdAt: -1 });

    const safeTeams = await Promise.all(
      teams.map(async (team) => {
        const memberCount = await Participant.countDocuments({
          team: team._id
        });

        const availableCapacity = Math.max(0, event.maxTeamSize - memberCount);

        return {
          id: team._id,
          _id: team._id,
          name: team.name,
          creatorName: team.createdBy ? team.createdBy.name : "Unknown",
          memberCount,
          maxTeamSize: event.maxTeamSize,
          availableCapacity,
          isFull: memberCount >= event.maxTeamSize,
          createdAt: team.createdAt
        };
      })
    );

    let userTeamId = null;
    if (req.user) {
      const userParticipant = await Participant.findOne({
        event: eventId,
        student: req.user._id
      });
      if (userParticipant) {
        userTeamId = userParticipant.team;
      }
    }

    return res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        maxTeamSize: event.maxTeamSize
      },
      count: safeTeams.length,
      userTeamId,
      teams: safeTeams
    });
  } catch (error) {
    console.error("Get available teams error:", error.message);

    return res.status(500).json({
      message: "Failed to fetch available teams",
      error: error.message
    });
  }
};

module.exports = {
  createTeam,
  joinTeam,
  getTeamsByEvent,
  getAvailableTeamsByEvent
};