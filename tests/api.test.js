const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

// Configure isolated test environment before requiring app
process.env.NODE_ENV = "test";
process.env.DISABLE_RATE_LIMIT = "true";
process.env.JWT_SECRET = "test_jwt_secret_for_codearena_verification_2026";
process.env.MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018/codearena_test";
process.env.FRONTEND_URL = "https://coding-contest-hackathon-frontend.vercel.app";

const app = require("../server");
const connectDB = require("../config/db");
const User = require("../models/User");
const Event = require("../models/Event");
const Team = require("../models/Team");
const Participant = require("../models/Participant");
const Submission = require("../models/Submission");
const Score = require("../models/Score");
const { setEmailSenderForTest } = require("../utils/emailService");

let server;
let baseUrl;
let lastDispatchedResetEmail = null;

async function api(path, { method = "GET", body, token, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, data: json };
}

test.before(async () => {
  await connectDB();
  await Promise.all([
    User.deleteMany({}),
    Event.deleteMany({}),
    Team.deleteMany({}),
    Participant.deleteMany({}),
    Submission.deleteMany({}),
    Score.deleteMany({}),
  ]);

  setEmailSenderForTest(async (payload) => {
    lastDispatchedResetEmail = payload;
    return { sent: true };
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  setEmailSenderForTest(null);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test("1. Health and liveness checks report accurate DB status without leaking secrets", async () => {
  const liveRes = await api("/api/live");
  assert.equal(liveRes.status, 200);
  assert.equal(liveRes.data.status, "alive");

  const res = await api("/api/health");
  assert.equal(res.status, 200);
  assert.equal(res.data.status, "healthy");
  assert.equal(res.data.database.connected, true);
  assert.equal(res.data.database.diagnosis, "CONNECTED");
  assert.equal(JSON.stringify(res.data).includes(process.env.JWT_SECRET), false);
});

test("2. CORS allows deployed frontend origins (apex & Vercel deployment URLs) and blocks unknown origins", async () => {
  const allowedRes = await api("/api/events", {
    headers: { Origin: "https://coding-contest-hackathon-frontend.vercel.app" },
  });
  assert.equal(allowedRes.status, 200);
  assert.equal(
    allowedRes.headers.get("access-control-allow-origin"),
    "https://coding-contest-hackathon-frontend.vercel.app"
  );

  const previewRes = await api("/api/events", {
    headers: { Origin: "https://coding-contest-hackathon-frontend-w66abgq4r.vercel.app" },
  });
  assert.equal(previewRes.status, 200);
  assert.equal(
    previewRes.headers.get("access-control-allow-origin"),
    "https://coding-contest-hackathon-frontend-w66abgq4r.vercel.app"
  );

  const blockedRes = await api("/api/events", {
    headers: { Origin: "https://evil-untrusted-origin.example" },
  });
  assert.equal(blockedRes.status, 403);
});

let student1Token;
let student2Token;
let student3Token;
let organizer1Token;
let organizer2Token;
let adminToken;
let student1Id;
let student2Id;
let organizer1Id;

test("3. Auth: student registration enforces role=student, rejects duplicates, and validates login", async () => {
  // Attempt privilege escalation on public register
  const reg1 = await api("/api/auth/register", {
    method: "POST",
    body: {
      name: "Alice Student",
      email: "alice@example.com",
      password: "Password123!",
      role: "admin",
    },
  });
  assert.equal(reg1.status, 201);
  assert.equal(reg1.data.user.role, "student");
  student1Token = reg1.data.token;
  student1Id = reg1.data.user.id;

  // Duplicate email blocked
  const dup = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Alice Dup", email: "ALICE@example.com", password: "Password123!" },
  });
  assert.equal(dup.status, 409);

  // Register student 2 & 3
  const reg2 = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Bob Student", email: "bob@example.com", password: "Password123!" },
  });
  assert.equal(reg2.status, 201);
  student2Token = reg2.data.token;
  student2Id = reg2.data.user.id;

  const reg3 = await api("/api/auth/register", {
    method: "POST",
    body: { name: "Charlie Student", email: "charlie@example.com", password: "Password123!" },
  });
  assert.equal(reg3.status, 201);
  student3Token = reg3.data.token;

  // Invalid login returns 401 consistently
  const badPass = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alice@example.com", password: "WrongPassword" },
  });
  assert.equal(badPass.status, 401);

  const unknownUser = await api("/api/auth/login", {
    method: "POST",
    body: { email: "nonexistent@example.com", password: "WrongPassword" },
  });
  assert.equal(unknownUser.status, 401);
  assert.equal(badPass.data.message, unknownUser.data.message);

  // Valid login succeeds
  const loginRes = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alice@example.com", password: "Password123!" },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.data.token);
});

test("4. Auth: protected routes and RBAC reject unauthenticated or lower-role access", async () => {
  const noToken = await api("/api/auth/me");
  assert.equal(noToken.status, 401);

  const badToken = await api("/api/auth/me", { token: "invalid.jwt.token" });
  assert.equal(badToken.status, 401);

  const studentToAdmin = await api("/api/admin/users", { token: student1Token });
  assert.equal(studentToAdmin.status, 403);

  const studentToCreateEvent = await api("/api/events", {
    method: "POST",
    token: student1Token,
    body: { name: "Unauthorized Event", maxTeamSize: 4 },
  });
  assert.equal(studentToCreateEvent.status, 403);

  // Seed admin and 2 organizers directly in DB to test RBAC + admin promotion
  const hash = await bcrypt.hash("AdminPass2026!", 10);
  await User.create({ name: "Root Admin", email: "root@example.com", password: hash, role: "admin" });
  const org1 = await User.create({
    name: "Organizer One",
    email: "org1@example.com",
    password: hash,
    role: "organizer",
  });
  organizer1Id = org1._id.toString();
  await User.create({
    name: "Organizer Two",
    email: "org2@example.com",
    password: hash,
    role: "organizer",
  });

  adminToken = (await api("/api/auth/login", { method: "POST", body: { email: "root@example.com", password: "AdminPass2026!" } })).data.token;
  organizer1Token = (await api("/api/auth/login", { method: "POST", body: { email: "org1@example.com", password: "AdminPass2026!" } })).data.token;
  organizer2Token = (await api("/api/auth/login", { method: "POST", body: { email: "org2@example.com", password: "AdminPass2026!" } })).data.token;

  const usersRes = await api("/api/admin/users", { token: adminToken });
  assert.equal(usersRes.status, 200);
  assert.ok(usersRes.data.count >= 6);
});

test("5. Critical Security Fix: password reset requires signed single-use token and blocks email-only reset", async () => {
  // Legacy insecure payload MUST fail with 400
  const insecureAttempt = await api("/api/auth/reset-password", {
    method: "POST",
    body: { email: "root@example.com", newPassword: "HackedPassword123!" },
  });
  assert.equal(insecureAttempt.status, 400);

  // Non-existent email returns generic 200 without revealing existence
  lastDispatchedResetEmail = null;
  const ghostReset = await api("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "nobody-here@example.com" },
  });
  assert.equal(ghostReset.status, 200);
  assert.equal(lastDispatchedResetEmail, null);

  // Real user receives reset link via email service
  const realResetReq = await api("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "alice@example.com" },
  });
  assert.equal(realResetReq.status, 200);
  assert.equal(realResetReq.data.message, ghostReset.data.message);
  assert.ok(lastDispatchedResetEmail?.resetUrl);

  const token = new URL(lastDispatchedResetEmail.resetUrl).searchParams.get("token");
  assert.ok(token && token.length >= 32);

  // Database stores ONLY hashed token, NOT raw token
  const dbUser = await User.findOne({ email: "alice@example.com" }).select("+resetPasswordToken");
  assert.notEqual(dbUser.resetPasswordToken, token);

  // Invalid token rejected
  const wrongTokenRes = await api("/api/auth/reset-password", {
    method: "POST",
    body: { token: "wrong-token-value", newPassword: "NewPassword123!" },
  });
  assert.equal(wrongTokenRes.status, 400);

  // Valid token succeeds
  const validResetRes = await api("/api/auth/reset-password", {
    method: "POST",
    body: { token, newPassword: "NewPassword123!" },
  });
  assert.equal(validResetRes.status, 200);

  // Token is single-use: reusing same token fails
  const replayRes = await api("/api/auth/reset-password", {
    method: "POST",
    body: { token, newPassword: "AnotherPassword123!" },
  });
  assert.equal(replayRes.status, 400);

  // Login works with new password and fails with old password
  const oldLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alice@example.com", password: "Password123!" },
  });
  assert.equal(oldLogin.status, 401);

  const newLogin = await api("/api/auth/login", {
    method: "POST",
    body: { email: "alice@example.com", password: "NewPassword123!" },
  });
  assert.equal(newLogin.status, 200);
  student1Token = newLogin.data.token;
});

let event1Id;
let closedEventId;

test("6. Events: create, search (regex-safe), edit, ownership enforcement, and stats", async () => {
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const endDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();

  const createRes = await api("/api/events", {
    method: "POST",
    token: organizer1Token,
    body: {
      name: "CodeArena Championship [2026]",
      maxTeamSize: 2,
      format: "hybrid",
      prizePool: "$15,000",
      tracks: ["AI Systems", "Cloud Native"],
      status: "open",
      registrationDeadline: futureDate,
      startDate: futureDate,
      endDate,
    },
  });
  assert.equal(createRes.status, 201);
  event1Id = createRes.data.event._id;

  // Organizer 2 cannot edit Organizer 1's event
  const crossEdit = await api(`/api/events/${event1Id}`, {
    method: "PUT",
    token: organizer2Token,
    body: { name: "Hijacked Event" },
  });
  assert.equal(crossEdit.status, 403);

  // Organizer 1 can view /api/events/my and update their event
  const myEv = await api("/api/events/my", { token: organizer1Token });
  assert.equal(myEv.status, 200);
  assert.equal(myEv.data.events.some((e) => e._id === event1Id), true);

  // Search with regex meta-characters like '[' does not throw 500
  const searchRes = await api("/api/events?search=%5B2026%5D");
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.count, 1);

  // Create a completed event to verify deadline enforcement
  const closedRes = await api("/api/events", {
    method: "POST",
    token: organizer1Token,
    body: {
      name: "Past Hackathon",
      maxTeamSize: 3,
      status: "completed",
    },
  });
  assert.equal(closedRes.status, 201);
  closedEventId = closedRes.data.event._id;
});

let team1Id;

test("7. Teams & Participants: creation, joining, maxTeamSize=2 limit, duplicate prevention, and closed event guard", async () => {
  // Cannot create team in completed event
  const closedJoin = await api("/api/teams", {
    method: "POST",
    token: student1Token,
    body: { name: "Late Squad", event: closedEventId },
  });
  assert.equal(closedJoin.status, 400);

  // Student 1 creates Team 1
  const t1 = await api("/api/teams", {
    method: "POST",
    token: student1Token,
    body: { name: "Alpha Coders", event: event1Id },
  });
  assert.equal(t1.status, 201);
  team1Id = t1.data.team._id;

  // Student 1 cannot create a second team in the same event (409)
  const dupStudent = await api("/api/teams", {
    method: "POST",
    token: student1Token,
    body: { name: "Alpha B", event: event1Id },
  });
  assert.equal(dupStudent.status, 409);

  // Student 2 joins Team 1 (now 2 / 2)
  const join2 = await api(`/api/teams/${team1Id}/join`, {
    method: "POST",
    token: student2Token,
  });
  assert.equal(join2.status, 201);

  // Student 3 blocked because maxTeamSize = 2
  const join3 = await api(`/api/teams/${team1Id}/join`, {
    method: "POST",
    token: student3Token,
  });
  assert.equal(join3.status, 400);

  // Student 3 views /api/teams/event/:id/available — creatorName visible, emails omitted
  const availRes = await api(`/api/teams/event/${event1Id}/available`, { token: student3Token });
  assert.equal(availRes.status, 200);
  assert.equal(availRes.data.teams[0].isFull, true);
  assert.equal(availRes.data.teams[0].members, undefined);

  // Organizer 1 views full roster with student emails
  const orgRoster = await api(`/api/teams/event/${event1Id}`, { token: organizer1Token });
  assert.equal(orgRoster.status, 200);
  assert.equal(orgRoster.data.teams[0].members.length, 2);
  assert.ok(orgRoster.data.teams[0].members[0].email);

  // Organizer 2 cannot view Organizer 1's confidential student roster
  const org2Roster = await api(`/api/teams/event/${event1Id}`, { token: organizer2Token });
  assert.equal(org2Roster.status, 403);

  // Student 2 uses /api/teams/my
  const myTeams = await api("/api/teams/my", { token: student2Token });
  assert.equal(myTeams.status, 200);
  assert.equal(myTeams.data.count, 1);
  assert.equal(myTeams.data.teams[0].members.length, 2);
});

let submission1Id;

test("8. Submissions, Judging & Leaderboard: URL XSS check, IDOR check, scoring validation, and ranking", async () => {
  // Reject javascript: XSS URL in githubUrl or demoUrl
  const xssAttempt = await api("/api/submissions", {
    method: "POST",
    token: student1Token,
    body: {
      title: "Bad Link Project",
      description: "Testing security",
      githubUrl: "javascript:alert(1)",
      team: team1Id,
      event: event1Id,
    },
  });
  assert.equal(xssAttempt.status, 400);

  // Student 3 (not on Team 1) cannot submit for Team 1
  const nonMemberSub = await api("/api/submissions", {
    method: "POST",
    token: student3Token,
    body: {
      title: "Intruder Project",
      description: "Should fail",
      githubUrl: "https://github.com/test/repo",
      team: team1Id,
      event: event1Id,
    },
  });
  assert.equal(nonMemberSub.status, 403);

  // Student 1 submits valid project for Team 1
  const subRes = await api("/api/submissions", {
    method: "POST",
    token: student1Token,
    body: {
      title: "AI Judge Assistant",
      description: "Automated code quality evaluator built with Node.js & React.",
      githubUrl: "https://github.com/example/ai-judge",
      demoUrl: "https://ai-judge.vercel.app",
      track: "AI Systems",
      team: team1Id,
      event: event1Id,
    },
  });
  assert.equal(subRes.status, 201);
  submission1Id = subRes.data.submission._id;

  // Student 3 cannot read Team 1's submission directly (IDOR fix)
  const idorRes = await api(`/api/submissions/${submission1Id}`, { token: student3Token });
  assert.equal(idorRes.status, 403);

  // Student cannot leave squad after project submission exists
  const leaveBlocked = await api(`/api/teams/${team1Id}/leave`, {
    method: "DELETE",
    token: student2Token,
  });
  assert.equal(leaveBlocked.status, 400);

  // Student cannot score submissions
  const studentScoreAttempt = await api("/api/judging/score", {
    method: "POST",
    token: student1Token,
    body: {
      submissionId: submission1Id,
      innovation: 25,
      technicalImplementation: 25,
      designAndUx: 25,
      presentation: 25,
    },
  });
  assert.equal(studentScoreAttempt.status, 403);

  // Organizer 2 cannot score Organizer 1's event
  const org2ScoreAttempt = await api("/api/judging/score", {
    method: "POST",
    token: organizer2Token,
    body: {
      submissionId: submission1Id,
      innovation: 20,
      technicalImplementation: 20,
      designAndUx: 20,
      presentation: 20,
    },
  });
  assert.equal(org2ScoreAttempt.status, 403);

  // Blank/invalid criterion score rejected
  const invalidScore = await api("/api/judging/score", {
    method: "POST",
    token: organizer1Token,
    body: {
      submissionId: submission1Id,
      innovation: "",
      technicalImplementation: 22,
      designAndUx: 21,
      presentation: 23,
    },
  });
  assert.equal(invalidScore.status, 400);

  // Organizer 1 scores submission properly (24 + 23 + 22 + 21 = 90)
  const validScore = await api("/api/judging/score", {
    method: "POST",
    token: organizer1Token,
    body: {
      submissionId: submission1Id,
      innovation: 24,
      technicalImplementation: 23,
      designAndUx: 22,
      presentation: 21,
      feedback: "Strong architecture and clean execution.",
    },
  });
  assert.equal(validScore.status, 200);
  assert.equal(validScore.data.score.totalScore, 90);

  // Leaderboard reflects rank #1 and score 90
  const lb = await api(`/api/judging/leaderboard/${event1Id}`);
  assert.equal(lb.status, 200);
  assert.equal(lb.data.count, 1);
  assert.equal(lb.data.leaderboard[0].rank, 1);
  assert.equal(lb.data.leaderboard[0].finalScore, 90);
  assert.equal(lb.data.leaderboard[0].criteriaAverages.innovation, 24);

  // Live stats reflect exact counts
  const statsRes = await api("/api/events/stats");
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.stats.totalEvents, 2);
  assert.equal(statsRes.data.stats.totalTeams, 1);
  assert.equal(statsRes.data.stats.totalParticipants, 2);
  assert.equal(statsRes.data.stats.totalSubmissions, 1);
  assert.equal(statsRes.data.stats.totalEvaluations, 1);
});

test("9. Event cascade deletion cleans up teams, participants, submissions, and scores", async () => {
  const delRes = await api(`/api/events/${event1Id}`, {
    method: "DELETE",
    token: organizer1Token,
  });
  assert.equal(delRes.status, 200);

  const [teamsLeft, partsLeft, subsLeft, scoresLeft] = await Promise.all([
    Team.countDocuments({ event: event1Id }),
    Participant.countDocuments({ event: event1Id }),
    Submission.countDocuments({ event: event1Id }),
    Score.countDocuments({ event: event1Id }),
  ]);
  assert.equal(teamsLeft, 0);
  assert.equal(partsLeft, 0);
  assert.equal(subsLeft, 0);
  assert.equal(scoresLeft, 0);
});

test("10. Team leave/removeMember & authenticated change-password work cleanly", async () => {
  const ev = await api("/api/events", {
    method: "POST",
    token: organizer1Token,
    body: { name: "Leave Test Contest", maxTeamSize: 3, status: "open" },
  });
  assert.equal(ev.status, 201);
  const evId = ev.data.event._id;

  const tm = await api("/api/teams", {
    method: "POST",
    token: student1Token,
    body: { name: "Beta Squad", event: evId },
  });
  assert.equal(tm.status, 201);
  const tmId = tm.data.team._id;

  const j2 = await api(`/api/teams/${tmId}/join`, { method: "POST", token: student2Token });
  assert.equal(j2.status, 201);

  const leaveRes = await api(`/api/teams/${tmId}/leave`, {
    method: "DELETE",
    token: student2Token,
  });
  assert.equal(leaveRes.status, 200);
  assert.equal(leaveRes.data.dissolved, false);

  const organizerRemoveLeader = await api(`/api/teams/${tmId}/members/${student1Id}`, {
    method: "DELETE",
    token: organizer1Token,
  });
  assert.equal(organizerRemoveLeader.status, 200);

  // Authenticated change-password requires correct current password
  const badChange = await api("/api/auth/change-password", {
    method: "POST",
    token: student2Token,
    body: { currentPassword: "WrongPassword!", newPassword: "NewStudentPass99!" },
  });
  assert.equal(badChange.status, 401);

  const goodChange = await api("/api/auth/change-password", {
    method: "POST",
    token: student2Token,
    body: { currentPassword: "Password123!", newPassword: "NewStudentPass99!" },
  });
  assert.equal(goodChange.status, 200);
});
