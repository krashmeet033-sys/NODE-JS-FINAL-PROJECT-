# Coding Contest and Hackathon Management System

A backend REST API for managing coding contests and hackathons, built using **Node.js, Express.js, MongoDB, and Mongoose**. The system supports user authentication, role-based authorization, event management, team creation, and participant registration.

## Project Information

| Detail | Description |
|---|---|
| Case Study Number | 161 |
| Project Title | Coding Contest and Hackathon Management System |
| Student Name | Rashmeet Kaur Nanade |
| Course | B.Tech Computer Science Engineering |
| Backend Runtime | Node.js |
| Framework | Express.js |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | JSON Web Tokens (JWT) |
| API Testing | Thunder Client |

## Table of Contents

- [Overview](#overview)
- [Problem Statement](#problem-statement)
- [Objectives](#objectives)
- [Features](#features)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [System Design](#system-design)
- [Database Models](#database-models)
- [Installation and Setup](#installation-and-setup)
- [Environment Variables](#environment-variables)
- [Running the Application](#running-the-application)
- [API Endpoints](#api-endpoints)
- [Authentication and Authorization](#authentication-and-authorization)
- [Team Registration Rules](#team-registration-rules)
- [API Testing](#api-testing)
- [Error Handling](#error-handling)
- [Future Enhancements](#future-enhancements)
- [Conclusion](#conclusion)

## Overview

The Coding Contest and Hackathon Management System is a backend application designed to organize coding competitions and hackathons. It provides REST API endpoints through which students can authenticate, view events, create teams, and join teams, while organizers can manage events and view team registrations.

The application uses MongoDB Atlas to store application data and Mongoose to define schemas and manage database operations. JWT-based authentication and role-based authorization protect endpoints that require a logged-in user or organizer privileges.

## Problem Statement

Managing coding contests and hackathons involves maintaining event information, registering participants, organizing teams, and enforcing participation rules.

A centralized backend system helps manage this information consistently and reduces problems such as exceeding team-size limits or allowing a student to register for multiple teams in the same event.

This project implements a REST API to support these operations with database-backed validation and access control.

## Objectives

- Develop a RESTful backend using Node.js and Express.js.
- Store users, events, teams, and participants in MongoDB.
- Implement user registration and login.
- Secure authentication using password hashing and JWT.
- Implement role-based access for students and organizers.
- Provide event creation, retrieval, updating, and deletion functionality.
- Support team creation and joining.
- Enforce the maximum team size for an event.
- Prevent a student from joining multiple teams in the same event.
- Test API requests and responses using Thunder Client.

## Features

### 1. User Authentication

- User registration and login.
- Password hashing using bcryptjs.
- JWT generation after successful login.
- Authentication middleware for protected endpoints.

### 2. Role-Based Authorization

The system supports two user roles:

- **Student:** Can access permitted student operations, such as joining a team.
- **Organizer:** Can perform authorized event-management operations and view registered teams and members.

The backend checks user permissions before allowing restricted operations.

### 3. Event Management

- Create events with a name and maximum team size.
- Retrieve available events.
- Update event details.
- Delete events, subject to the implemented authorization rules.

### 4. Team Management

- Create a team for an event.
- Register participants through the team registration process.
- Join an existing team.
- Enforce team-size restrictions.
- Prevent duplicate team participation within the same event.
- Allow organizers to view team registrations and their members.

### 5. Database Integration

MongoDB Atlas stores the application data. Mongoose models define the document structure and relationships between users, events, teams, and participants.

## Technology Stack

| Technology | Purpose |
|---|---|
| Node.js | JavaScript runtime |
| Express.js | REST API and routing |
| MongoDB Atlas | Cloud database |
| Mongoose | Database schemas and queries |
| bcryptjs | Password hashing |
| JSON Web Token | Authentication |
| dotenv | Environment variable configuration |
| CORS | Cross-origin request support, where configured |
| Thunder Client | API testing |
| Nodemon | Automatic server restart during development |

## Project Structure

```text
Coding-Contest-Hackathon-Management-System/
│
├── backend/
│   ├── config/
│   │   └── db.js
│   │
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── eventController.js
│   │   └── teamController.js
│   │
│   ├── middleware/
│   │   ├── authMiddleware.js
│   │   ├── roleMiddleware.js
│   │   └── errorMiddleware.js
│   │
│   ├── models/
│   │   ├── User.js
│   │   ├── Event.js
│   │   ├── Team.js
│   │   └── Participant.js
│   │
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── eventRoutes.js
│   │   └── teamRoutes.js
│   │
│   ├── utils/
│   │   └── generateToken.js
│   │
│   ├── .env
│   ├── .gitignore
│   ├── package.json
│   └── server.js
│
└── README.md
```

*The structure above represents the backend organization. Keep the README aligned with the files actually present in your final project.*

## System Design

The application follows a layered architecture.

1. **Client:** Thunder Client sends HTTP requests to the backend.
2. **Routes:** Express routes direct requests to the appropriate controllers.
3. **Middleware:** Authentication and authorization middleware validate access where required.
4. **Controllers:** Controllers implement authentication, event management, and team operations.
5. **Models:** Mongoose models define the data structure and database operations.
6. **Database:** MongoDB Atlas stores the application records.

### Request Flow

```text
Thunder Client
      |
      v
Express.js Server
      |
      v
Routes and Middleware
      |
      v
Controllers
      |
      v
Mongoose Models
      |
      v
MongoDB Atlas
      |
      v
JSON Response
```

## Database Models

The application uses the following main models.

### User

Stores account information and the user's role.

Typical fields include:

- `name`
- `email`
- `password`
- `role`

The role distinguishes students from organizers. Passwords should be stored as hashes rather than plaintext.

### Event

Stores information about a coding contest or hackathon.

Typical fields include:

- `name`
- `maxTeamSize`
- `organizer`

The organizer field references the user responsible for the event.

### Team

Stores team information and references the associated event and creator.

Typical fields include:

- `name`
- `event`
- `createdBy`

### Participant

Connects a student to a team and an event.

Typical fields include:

- `event`
- `team`
- `student`

These references support participant registration and validation of team membership. The final schema definitions in the project determine the exact fields and constraints.

## Installation and Setup

### Prerequisites

Install the following:

- Node.js and npm
- MongoDB Atlas account
- Visual Studio Code or another code editor
- Thunder Client or Postman

### Step 1: Open the project

Open the `Coding-Contest-Hackathon-Management-System` folder in Visual Studio Code.

### Step 2: Open the backend directory

In the VS Code terminal, run:

```bash
cd "$HOME/Desktop/FINAL PROJECT NODE JS/Coding-Contest-Hackathon-Management-System/backend"
```

If your project is saved in a different location, change the path accordingly.

### Step 3: Install dependencies

```bash
npm install
```

### Step 4: Configure environment variables

Create a `.env` file inside the `backend` directory.

Add the following variables with your own values:

```env
PORT=5000
MONGO_URI=your_mongodb_atlas_connection_string
JWT_SECRET=your_private_jwt_secret
```

Replace the example values with your actual configuration. Do not commit the `.env` file to GitHub.

### Step 5: Configure MongoDB Atlas

1. Create or open your MongoDB Atlas cluster.
2. Create a database user.
3. Configure network access to allow your development machine to connect.
4. Copy the database connection string.
5. Add the connection string to `MONGO_URI` in your `.env` file.
6. Confirm that your database connection works.

Never publish your database password or complete connection string.

## Running the Application

Start the development server from the `backend` directory:

```bash
npm run dev
```

Alternatively, run the application using:

```bash
npm start
```

When startup succeeds, the terminal should show messages similar to:

```text
Server running on port 5000
MongoDB Atlas connected successfully
```

The local API base URL is:

```text
http://localhost:5000
```

Open the base URL in a browser to check the API's root response:

```text
http://localhost:5000/
```

Expected response:

```json
{
  "message": "Coding Contest and Hackathon Management System API is running"
}
```

## API Endpoints

The following table summarizes the intended API routes based on the project structure. Confirm the exact paths and HTTP methods in the final route files before submitting.

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| POST | `/api/auth/register` | Register a user | Public |
| POST | `/api/auth/login` | Log in a user | Public |
| GET | `/api/events` | Retrieve events | Public, if configured |
| POST | `/api/events` | Create an event | Organizer |
| PUT | `/api/events/:id` | Update an event | Organizer, subject to authorization |
| DELETE | `/api/events/:id` | Delete an event | Organizer, subject to authorization |
| POST | `/api/teams` | Create a team | Authenticated user, subject to route rules |
| POST | `/api/teams/:id/join` | Join an existing team | Authenticated student |
| GET | `/api/teams/event/:eventId` | View teams and members for an event | Organizer, if configured at this path |

**Note:** The precise route definitions in `routes/eventRoutes.js` and `routes/teamRoutes.js` are authoritative. Check those files before treating every endpoint in this table as confirmed.

### Example: User Registration

**Request**

```http
POST /api/auth/register
Content-Type: application/json
```

Example request body:

```json
{
  "name": "Example Student",
  "email": "student@example.com",
  "password": "ChooseYourOwnPassword123"
}
```

Use a test account and a password that is not used for any personal account.

### Example: User Login

**Request**

```http
POST /api/auth/login
Content-Type: application/json
```

Example request body:

```json
{
  "email": "student@example.com",
  "password": "ChooseYourOwnPassword123"
}
```

A successful response should provide authentication information and user details. Store the returned JWT securely and do not publish it in screenshots or documentation.

### Example: Create an Event

**Request**

```http
POST /api/events
Content-Type: application/json
Authorization: Bearer YOUR_JWT_TOKEN
```

Example request body:

```json
{
  "name": "CodeSprint Hackathon 2026",
  "maxTeamSize": 3
}
```

Use a valid organizer token. A student token should not be permitted to create an organizer-only event.

### Example: Retrieve Events

**Request**

```http
GET /api/events
```

Use Thunder Client to inspect the returned JSON and confirm that created events appear in the response.

### Example: Create a Team

Use the team-creation request format expected by the actual team controller. For example, if the controller accepts `name` and `event`, the request body would be:

```json
{
  "name": "Team Innovators",
  "event": "YOUR_EVENT_ID"
}
```

Replace `YOUR_EVENT_ID` with a real event ID returned by the API. The accepted fields must match the implementation in your project.

### Example: Join a Team

If the join route is configured as `/api/teams/:id/join`, send an authenticated request to:

```http
POST /api/teams/YOUR_TEAM_ID/join
Authorization: Bearer YOUR_JWT_TOKEN
```

Replace `YOUR_TEAM_ID` with a valid team ID. Follow the request format expected by the implemented controller.

## Authentication and Authorization

Authentication verifies the identity of the logged-in user. Authorization determines which actions that user is permitted to perform.

This project uses:

- **bcryptjs** to hash passwords and compare login credentials.
- **JWT** to issue authentication tokens.
- **Authentication middleware** to validate protected requests.
- **Role middleware** to restrict organizer-only operations.

For a protected request, include the token in the HTTP Authorization header:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

A missing or invalid token should prevent access to protected endpoints. An authenticated student attempting an organizer-only action should receive an authorization error.

Never include actual tokens or passwords in this README.

## Team Registration Rules

The backend is responsible for enforcing team participation rules.

### Maximum team size

A team must not exceed the `maxTeamSize` specified for its event. When the limit has been reached, an additional participant should be rejected.

### One team per event

A student must not join more than one team for the same event. Participation checks use the event and student references to determine whether the student is already registered.

### Authorization

Only users permitted by the route and controller rules can create teams, join teams, or view organizer-only registration information.

These rules should be verified through API testing before marking each corresponding test as passed.

## API Testing

Thunder Client is used to send requests to the local API and inspect HTTP status codes and JSON responses.

Recommended test cases include:

| Test Case | Expected Behavior |
|---|---|
| User registration with valid data | User is registered |
| Login with valid credentials | Authentication succeeds |
| Login with invalid credentials | Request is rejected |
| Access protected route without a token | Request is rejected |
| Student attempts organizer-only event creation | Request is forbidden |
| Organizer creates an event | Event is created |
| Retrieve events | Event data is returned |
| Create a team with valid details | Team is created |
| Join a team with available capacity | Participant is registered |
| Join a full team | Request is rejected |
| Join a second team in the same event | Request is rejected |
| Organizer views registered teams | Authorized team information is returned |

The table describes the expected behavior of the tests. Mark a test as passed in your final report only after confirming the actual response.

### Evidence and Screenshots

For the final submission, add a small set of clear screenshots showing:

1. Backend server and MongoDB Atlas connection.
2. Successful user registration or login.
3. Organizer-only authorization check.
4. Successful event creation.
5. Event retrieval.
6. Team creation and successful joining, if tested.
7. A team-size or duplicate-participation rejection, if tested.
8. Organizer viewing registered teams and members, if tested.

Use actual screenshots from Thunder Client and the terminal. Hide credentials, passwords, and JWT tokens before adding them to your report.

## Error Handling

The application uses Express middleware to return JSON error responses. Common errors include:

- Missing required request fields.
- Invalid or duplicate user credentials.
- Missing, invalid, or expired authentication tokens.
- Insufficient permissions for an operation.
- Requests for records that do not exist.
- Team-size restrictions.
- Duplicate participation in the same event.
- Database or server errors.

The exact HTTP status code and message depend on the corresponding route, controller, and error-handling implementation.

## Security Considerations

- Store passwords as secure hashes, not plaintext.
- Keep the MongoDB connection string in environment variables.
- Use a private JWT secret.
- Never commit `.env` or other secret files.
- Validate authentication and role permissions on the server.
- Validate team membership and capacity before registering participants.
- Avoid exposing credentials or tokens in screenshots, logs, and documentation.

## Future Enhancements

Possible future improvements include:

- A React-based user interface.
- Event search, filtering, and sorting.
- Organizer dashboards and registration reports.
- Automated API tests.
- Pagination for event and team listings.
- Improved validation and structured logging.
- Deployment with secure environment-variable configuration.

These are potential enhancements, not claims that they are already implemented.

## Conclusion

The Coding Contest and Hackathon Management System demonstrates the development of a backend REST API using Node.js, Express.js, MongoDB Atlas, and Mongoose. It brings together user authentication, role-based access control, event management, and team participation workflows.

The project also demonstrates how server-side validation can enforce team-size limits and prevent duplicate participation within an event. Thunder Client provides a practical way to test the endpoints, inspect responses, and verify access-control behavior.

The final project results should be documented using actual API responses and screenshots, ensuring that the submitted report accurately reflects the implemented and tested functionality.

---

**Project:** Coding Contest and Hackathon Management System  
**Case Study:** 161  
**Student:** Rashmeet Kaur Nanade
