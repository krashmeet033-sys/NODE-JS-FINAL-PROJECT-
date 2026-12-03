const mongoose = require("mongoose");
const Team = require("../models/Team");
const Event = require("../models/Event");
const Participant = require("../models/Participant");
const Submission = require("../models/Submission");

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const checkRegistrationWindow = (event) => {
  if (event.status === "completed") {
    return "Registration is closed because this competition has already completed.";
  }
  if (event.registrationDeadline && new Date() > new Date(event.registrationDeadline)) {
    return "Registration deadline for this competition has passed.";
  }
  return null;
};

// CREATE TEAM — Student only
const createTeam = async (req, res, next) => {
  try {
    const { name, event } = req.body || {};

    if (typeof name !== "string" || !name.trim() || !event) {
      return res.status(400).json({
        message: "Team name and event are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(event)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const existingEvent = await Event.findById(event);
    if (!existingEvent) {
      return res.status(404).json({ message: "Event not found" });
    }

    const regClosedMsg = checkRegistrationWindow(existingEvent);
    if (regClosedMsg) {
      return res.status(400).json({ message: regClosedMsg });
    }

    // Prevent student from joining multiple teams in the same event
    const existingParticipant = await Participant.findOne({
      event: existingEvent._id,
      student: req.user._id,
    });

    if (existingParticipant) {
      return res.status(409).json({
        message: "You already belong to a team in this event",
      });
    }

    const trimmedName = name.trim();

    // Case-insensitive duplicate team name check within the same event
    const existingTeam = await Team.findOne({
      name: { $regex: `^${escapeRegex(trimmedName)}$`, $options: "i" },
      event: existingEvent._id,
    });

    if (existingTeam) {
      return res.status(409).json({
        message: "A team with this name already exists in this event",
      });
    }

    const team = await Team.create({
      name: trimmedName,
      event: existingEvent._id,
      createdBy: req.user._id,
    });

    try {
      await Participant.create({
        event: existingEvent._id,
        team: team._id,
        student: req.user._id,
      });
    } catch (participantError) {
      await Team.findByIdAndDelete(team._id);
      throw participantError;
    }

    const populatedTeam = await Team.findById(team._id)
      .populate("event", "name maxTeamSize")
      .populate("createdBy", "name email role");

    return res.status(201).json({
      message: "Team created successfully",
      team: populatedTeam,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You already belong to a team in this event",
      });
    }
    return next(error);
  }
};

// JOIN TEAM — Student only
const joinTeam = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid team ID" });
    }

    const team = await Team.findById(id);
    if (!team) {
      return res.status(404).json({ message: "Team not found" });
    }

    const event = await Event.findById(team.event);
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const regClosedMsg = checkRegistrationWindow(event);
    if (regClosedMsg) {
      return res.status(400).json({ message: regClosedMsg });
    }

    const existingParticipant = await Participant.findOne({
      event: event._id,
      student: req.user._id,
    });

    if (existingParticipant) {
      return res.status(409).json({
        message: "You already belong to a team in this event",
      });
    }

    const currentMemberCount = await Participant.countDocuments({ team: team._id });
    if (currentMemberCount >= event.maxTeamSize) {
      return res.status(400).json({
        message: "Team has reached the maximum member limit",
      });
    }

    const participant = await Participant.create({
      event: event._id,
      team: team._id,
      student: req.user._id,
    });

    // Concurrency safeguard: verify total members did not exceed limit
    const updatedMemberCount = await Participant.countDocuments({ team: team._id });
    if (updatedMemberCount > event.maxTeamSize) {
      await Participant.findByIdAndDelete(participant._id);
      return res.status(400).json({
        message: "Team has reached the maximum member limit",
      });
    }

    const populatedParticipant = await Participant.findById(participant._id).populate(
      "student",
      "name email role"
    );

    return res.status(201).json({
      message: "Student joined team successfully",
      participant: populatedParticipant,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "You already belong to a team in this event",
      });
    }
    return next(error);
  }
};

// STUDENT — GET MY TEAMS & SQUAD INFO
const getMyTeams = async (req, res, next) => {
  try {
    const memberships = await Participant.find({ student: req.user._id })
      .populate({
        path: "team",
        populate: { path: "createdBy", select: "name" },
      })
      .populate("event", "name maxTeamSize format status registrationDeadline startDate endDate prizePool tracks")
      .sort({ createdAt: -1 });

    const teamsWithDetails = await Promise.all(
      memberships
        .filter((m) => m.team && m.event)
        .map(async (m) => {
          const members = await Participant.find({ team: m.team._id }).populate("student", "name role");
          const submission = await Submission.findOne({ team: m.team._id, event: m.event._id }).select(
            "title status track githubUrl"
          );

          return {
            _id: m.team._id,
            id: m.team._id,
            name: m.team.name,
            isLeader: m.team.createdBy?._id?.toString() === req.user._id.toString(),
            leaderName: m.team.createdBy?.name || "Squad Leader",
            event: m.event,
            memberCount: members.length,
            maxTeamSize: m.event.maxTeamSize,
            members: members
              .filter((pm) => pm.student)
              .map((pm) => ({
                id: pm.student._id,
                name: pm.student.name,
                role: pm.student.role,
              })),
            hasSubmission: Boolean(submission),
            submission: submission || null,
            joinedAt: m.createdAt,
          };
        })
    );

    return res.status(200).json({
      count: teamsWithDetails.length,
      teams: teamsWithDetails,
    });
  } catch (error) {
    return next(error);
  }
};

// STUDENT — LEAVE TEAM (before project submission)
const leaveTeam = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid team ID" });
    }

    const team = await Team.findById(id);
    if (!team) {
      return res.status(404).json({ message: "Team not found" });
    }

    const membership = await Participant.findOne({
      team: team._id,
      student: req.user._id,
    });

    if (!membership) {
      return res.status(404).json({ message: "You are not a member of this team." });
    }

    const existingSub = await Submission.findOne({ team: team._id, event: team.event });
    if (existingSub) {
      return res.status(400).json({
        message: "Cannot leave a squad after a project submission has been recorded.",
      });
    }

    await Participant.findByIdAndDelete(membership._id);

    const remainingMembers = await Participant.find({ team: team._id }).sort({ createdAt: 1 });
    if (remainingMembers.length === 0) {
      await Team.findByIdAndDelete(team._id);
      return res.status(200).json({
        message: "You left the squad. Since no members remained, the squad was dissolved.",
        dissolved: true,
      });
    }

    if (team.createdBy.toString() === req.user._id.toString()) {
      team.createdBy = remainingMembers[0].student;
      await team.save();
    }

    return res.status(200).json({
      message: "You have left the squad successfully.",
      dissolved: false,
    });
  } catch (error) {
    return next(error);
  }
};

// TEAM CREATOR / ORGANIZER / ADMIN — REMOVE TEAM MEMBER
const removeTeamMember = async (req, res, next) => {
  try {
    const { id, studentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id) || !mongoose.Types.ObjectId.isValid(studentId)) {
      return res.status(400).json({ message: "Invalid team or student ID." });
    }

    const team = await Team.findById(id);
    if (!team) {
      return res.status(404).json({ message: "Team not found." });
    }

    const event = await Event.findById(team.event);
    if (!event) {
      return res.status(404).json({ message: "Event not found." });
    }

    const isAdmin = req.user.role === "admin";
    const isEventOrganizer =
      req.user.role === "organizer" && event.organizer.toString() === req.user._id.toString();
    const isTeamLeader = team.createdBy.toString() === req.user._id.toString();
    const isSelf = req.user._id.toString() === studentId;

    if (!isAdmin && !isEventOrganizer && !isTeamLeader && !isSelf) {
      return res.status(403).json({
        message: "Access denied. Only the event organizer, squad leader, or admin can remove members.",
      });
    }

    const existingSub = await Submission.findOne({ team: team._id, event: team.event });
    if (existingSub) {
      return res.status(400).json({
        message: "Cannot modify squad roster after a project submission has been created.",
      });
    }

    const membership = await Participant.findOneAndDelete({
      team: team._id,
      student: studentId,
    });

    if (!membership) {
      return res.status(404).json({ message: "Student is not a member of this squad." });
    }

    const remainingMembers = await Participant.find({ team: team._id }).sort({ createdAt: 1 });
    if (remainingMembers.length === 0) {
      await Team.findByIdAndDelete(team._id);
    } else if (team.createdBy.toString() === studentId) {
      team.createdBy = remainingMembers[0].student;
      await team.save();
    }

    return res.status(200).json({
      message: "Squad member removed successfully.",
    });
  } catch (error) {
    return next(error);
  }
};

// ORGANIZER / ADMIN — VIEW TEAMS AND MEMBERS FOR AN EVENT
const getTeamsByEvent = async (req, res, next) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const isOwner = event.organizer.toString() === req.user._id.toString();
    if (req.user.role !== "admin" && !isOwner) {
      return res.status(403).json({
        message: "Access denied. Only the event organizer or an administrator can inspect full participant rosters.",
      });
    }

    const teams = await Team.find({ event: eventId })
      .populate("createdBy", "name email role")
      .sort({ createdAt: -1 });

    const teamsWithMembers = await Promise.all(
      teams.map(async (team) => {
        const participants = await Participant.find({
          team: team._id,
        }).populate("student", "name email role");

        return {
          ...team.toObject(),
          members: participants.filter((p) => p.student).map((participant) => participant.student),
        };
      })
    );

    return res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        maxTeamSize: event.maxTeamSize,
      },
      count: teamsWithMembers.length,
      teams: teamsWithMembers,
    });
  } catch (error) {
    return next(error);
  }
};

// AUTHENTICATED USER — VIEW AVAILABLE TEAMS FOR AN EVENT (SAFE SUMMARY)
const getAvailableTeamsByEvent = async (req, res, next) => {
  try {
    const { eventId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(eventId)) {
      return res.status(400).json({ message: "Invalid event ID" });
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({ message: "Event not found" });
    }

    const teams = await Team.find({ event: eventId })
      .populate("createdBy", "name")
      .sort({ createdAt: -1 });

    const safeTeams = await Promise.all(
      teams.map(async (team) => {
        const memberCount = await Participant.countDocuments({
          team: team._id,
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
          createdAt: team.createdAt,
        };
      })
    );

    let userTeamId = null;
    if (req.user) {
      const userParticipant = await Participant.findOne({
        event: eventId,
        student: req.user._id,
      });
      if (userParticipant) {
        userTeamId = userParticipant.team;
      }
    }

    return res.status(200).json({
      event: {
        id: event._id,
        name: event.name,
        maxTeamSize: event.maxTeamSize,
        registrationDeadline: event.registrationDeadline,
        status: event.status,
      },
      count: safeTeams.length,
      userTeamId,
      teams: safeTeams,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createTeam,
  joinTeam,
  getMyTeams,
  leaveTeam,
  removeTeamMember,
  getTeamsByEvent,
  getAvailableTeamsByEvent,
};
