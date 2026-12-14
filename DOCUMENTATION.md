# Event Planner — Full Project Documentation

## 1. Overview
**Event Planner** (`event-planner` v1.0.0) is a full-stack Event Management web application and REST API built with **Express.js (`^5.2.1`)**, **Mongoose (`^9.11.1`)**, **MongoDB**, **bcryptjs (`^3.0.3`)**, and **jsonwebtoken (`^9.0.3`)**.

It combines the midterm Event Planner REST API (scheduling, CRUD, state machine transitions, auto-archiving, analytics, RSVP capacity tracking, and event duplication) with user authentication, encrypted password storage, JWT-based route protection, and a multi-page web frontend.

---

## 2. Project Structure

```text
event-planner/
├── controllers/
│   ├── authControllers.js     # Sign Up, Sign In, and Profile controller logic
│   └── eventControllers.js    # Event CRUD, state transitions, archive, analytics, RSVP, duplicate
├── middleware/
│   └── auth.js                # JWT generation (generateToken) & Bearer verification (verifyToken)
├── models/
│   ├── Event.js               # Event & RSVP sub-schema, virtuals, and MongoDB indexes
│   └── User.js                # User schema, bcryptjs pre-save hashing, comparePassword, JSON sanitization
├── public/
│   ├── css/
│   │   └── styles.css         # Shared styling for auth split layout, dashboard, cards, modals, toasts
│   ├── js/
│   │   ├── auth.js            # Client auth helpers, token storage, Sign In & Sign Up handlers
│   │   └── dashboard.js       # Dashboard UI logic, filters, modals, RSVP manager, JWT inspector
│   ├── dashboard.html         # Authenticated Event Operations Dashboard
│   ├── signin.html            # Sign In page
│   └── signup.html            # Sign Up page
├── routes/
│   ├── authRoute.js           # /api/auth routes
│   └── eventRoute.js          # /api/events routes (all protected by verifyToken)
├── Instructions.docx          # Original midterm setup specifications
├── package.json               # Project metadata, scripts, and dependencies
└── server.js                  # Express app setup, page routes, API mounts, MongoDB connection
```

---

## 3. Dependencies & Environment Configuration

### Installed Dependencies (`package.json`)
- `express` (`^5.2.1`) — HTTP server, routing, and static asset serving
- `mongoose` (`^9.11.1`) — MongoDB ODM, schemas, validation, and indexes
- `bcryptjs` (`^3.0.3`) — Salted password hashing (`genSalt(10)` + `hash`) and comparison
- `jsonwebtoken` (`^9.0.3`) — Signing and verifying JSON Web Tokens

### Environment Variables (with Built-In Defaults)
| Variable | Default in Code | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP server port |
| `MONGODB_URI` | `mongodb+srv://admin:admin123@ua-db.dxpaiuq.mongodb.net/EVENT-PLANNER` | MongoDB connection string |
| `JWT_SECRET` | `event-planner-jwt-secret-key-2026` | Secret key used to sign/verify JWTs |
| `JWT_EXPIRES_IN` | `7d` | JWT expiration duration |

### Running the Application
```powershell
npm install
npm start
```
For auto-reload during development (if `nodemon` is installed globally or via `npx`):
```powershell
npm run dev
```
The server listens on `http://localhost:4000` by default.

---

## 4. Database Models

### 4.1 User Model (`models/User.js`)
| Field | Type | Constraints / Behavior |
| --- | --- | --- |
| `name` | String | Required, trimmed, min 2 characters |
| `email` | String | Required, unique, trimmed, lowercase, email regex validated |
| `password` | String | Required, min 6 characters, `select: false` |
| `role` | String | Enum: `["user", "admin"]`, default `"user"` |
| `createdAt` / `updatedAt` | Date | Managed via `timestamps: true` |

- **Password Encryption**: A Mongoose `pre("save")` hook hashes modified passwords using `bcryptjs` (`bcrypt.genSalt(10)` and `bcrypt.hash`).
- **Password Verification**: `userSchema.methods.comparePassword(candidatePassword)` wraps `bcrypt.compare`.
- **JSON Safety**: `toJSON` transform deletes `password` before serialization.

### 4.2 Event Model (`models/Event.js`)
| Field | Type | Constraints / Behavior |
| --- | --- | --- |
| `eventName` | String | Required, trimmed |
| `location` | String | Required, trimmed |
| `startTime` | Date | Required |
| `endTime` | Date | Required; validated to be `>= startTime` |
| `capacity` | Number | Required, minimum `1` |
| `status` | String | Enum: `["Draft", "Published", "Active", "Cancelled", "Completed", "Archived"]`, default `"Draft"` |
| `description` | String | Trimmed, default `""` |
| `rsvpStatus` | String | Enum: `["Open", "Closed", "Full"]`, default `"Open"` |
| `createdBy` | ObjectId | Optional ref to `"User"`, default `null` |
| `rsvpList` | `[rsvpSchema]` | Embedded attendees (`name`, `email`, `rsvpStatus`: `"Going"` \| `"Maybe"` \| `"Not Going"`, `registeredAt`) |
| `createdAt` / `updatedAt` | Date | Managed via `timestamps: true` |

- **Virtual Properties** (included in JSON/Object output):
  - `currentRsvpCount`: Count of `rsvpList` entries with `rsvpStatus === "Going"`.
  - `remainingSpots`: `Math.max(0, capacity - going)`.
- **Indexes**:
  - `{ startTime: 1 }`
  - `{ endTime: 1 }`
  - `{ status: 1, startTime: 1 }`
  - `{ eventName: "text", location: "text" }`

---

## 5. Authentication & JWT Flow (`middleware/auth.js`)

1. **Sign Up / Sign In** issues a JWT signed with `generateToken(user)` containing payload `{ id, name, email, role }` and expiration `JWT_EXPIRES_IN` (`7d`).
2. **Protected Routes** run `verifyToken(req, res, next)`, which reads the token from:
   - `Authorization: Bearer <token>` header, or
   - `x-access-token` header.
3. Missing, malformed, invalid, or expired tokens return HTTP `401`.
4. Valid tokens attach the decoded user payload to `req.user`.

---

## 6. API Endpoints Reference

### 6.1 Root Info
- `GET /api` — Returns JSON service status and base endpoint paths (`/api/auth`, `/api/events`).

### 6.2 Authentication Endpoints (`/api/auth`)
| Method | Path (and Aliases) | Auth Required | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` (`/register`) | No | Registers user (`name`, `email`, `password`, optional `confirmPassword`), encrypts password with `bcryptjs`, returns `201` + `token` + `user`. Returns `409` if email exists. |
| `POST` | `/api/auth/signin` (`/login`) | No | Verifies `email` & `password` via `comparePassword`, returns `200` + `token` + `user` (or `401` on invalid credentials). |
| `GET` | `/api/auth/me` (`/profile`) | Yes (`Bearer` JWT) | Returns current authenticated user's profile (`200`). |

### 6.3 Event Planner Endpoints (`/api/events`)
> Mounted at `/api/events`, with legacy route mounts at `/event` and `/events`. **All endpoints require a valid JWT** (`router.use(verifyToken)`).

| Method | Path (and Legacy Aliases) | Description |
| --- | --- | --- |
| `POST` | `/api/events` (`/create`) | Create a new event (`eventName`, `location`, `startTime`, `endTime`, positive integer `capacity`, optional `status`, `description`, `rsvpStatus`). Sets `createdBy` from `req.user.id`. |
| `GET` | `/api/events` (`/list`) | List events with pagination (`page`, `limit`), sorting (`sortBy`, `sortOrder`/`order`), keyword search (`search`), filters (`status`, `location`, `upcoming=true`, `past=true`, `from`, `to`, `minCapacity`, `maxCapacity`). |
| `GET` | `/api/events/analytics` | Returns `totalEvents`, `upcomingEvents`, `pastEvents`, `statusCounts`, and `capacityMetrics` (`totalCapacity`, `averageCapacity`, `maxCapacity`, `minCapacity`). |
| `POST` | `/api/events/archive-past` (`/archive-event`) | Bulk-updates all non-`Archived` events with `endTime < now` to `"Archived"`. |
| `GET` | `/api/events/:id` (`/event/:id`) | Fetch a single event by ObjectId (`400` invalid ID, `404` not found). |
| `PUT` / `PATCH` | `/api/events/:id` (`/update-event/:id`) | Update event details, reschedule times (validates `end >= start`), capacity, or `rsvpStatus`. |
| `PATCH` | `/api/events/:id/status` (`/event-status/:id/status`) | Explicit state machine transition. |
| `POST` | `/api/events/:id/rsvp` | Register/update attendee RSVP (`name`, `email`, `rsvpStatus`). Blocks closed/cancelled/archived/completed events and enforces `capacity` when `rsvpStatus === "Going"`, updating event `rsvpStatus` to `"Full"` or `"Open"`. |
| `POST` | `/api/events/:id/duplicate` | Clones an existing event as `[Copy] <eventName>` in `"Draft"` status with an empty `rsvpList`. |
| `DELETE` | `/api/events/:id` (`/delete-event/:id`) | Permanently deletes an event **only if `status === "Draft"`** (returns `400` for any other status). |

### 6.4 Event Status State Machine
Allowed transitions in `PATCH /api/events/:id/status`:
- `Draft` &rarr; `Published`, `Cancelled`
- `Published` &rarr; `Active`, `Completed`, `Cancelled`
- `Active` &rarr; `Completed`, `Cancelled`
- `Completed` &rarr; *(Terminal State)*
- `Cancelled` &rarr; *(Terminal State)*
- `Archived` &rarr; *(Terminal State; also reachable from any non-Archived status when `endTime < NOW()` via `POST /api/events/archive-past`)*

---

## 7. Frontend Web Application (`public/`)

### Page Routes (`server.js`)
- `GET /`, `GET /signin`, `GET /login` &rarr; `public/signin.html`
- `GET /signup`, `GET /register` &rarr; `public/signup.html`
- `GET /dashboard` &rarr; `public/dashboard.html`

### Client Features
- **Sign In & Sign Up Pages (`signin.html`, `signup.html`, `js/auth.js`)**:
  - Split-screen layout, password show/hide toggles, client & server validation feedback, and automatic redirect to `/dashboard` when an active JWT is verified via `GET /api/auth/me`.
  - Stores the JWT in `localStorage` under `ep_jwt_token` and user metadata under `ep_user`.
- **Event Operations Dashboard (`dashboard.html`, `js/dashboard.js`)**:
  - **Analytics Cards & Status Strip**: Live counts for Total, Upcoming, Past, Total/Average Capacity, and clickable Status Breakdown chips that filter the event grid.
  - **Filtering, Sorting & Pagination**: Time filter tabs (`All Events`, `Upcoming Only`, `Past Events`), live keyword search, status dropdown, sort field/order selectors, and previous/next pagination (`9` events per page).
  - **Schedule & Edit Event Modal**: Create new events or edit/reschedule existing ones and toggle RSVP `Open`/`Closed`/`Full`.
  - **Event Details & RSVP Manager Modal**: View schedule details, remaining capacity, live attendee list, and submit `Going`/`Maybe`/`Not Going` RSVPs.
  - **One-Click Actions**: State transition buttons, event duplication, Auto-Archive Past Events button, and Draft deletion confirmation modal.
  - **Session & JWT Inspector Modal**: Click the user badge in the navbar to view user info, inspect the active Bearer JWT and decoded JSON payload, or copy the token to the clipboard.
