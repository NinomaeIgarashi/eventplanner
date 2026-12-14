const express = require("express");
const router = express.Router();
const eventControllers = require("../controllers/eventControllers.js");
const { verifyToken } = require("../middleware/auth.js");

// Require valid JWT for all Event Planner endpoints
router.use(verifyToken);

// -------------------------------------------------------------
// RESTful Endpoints per Instructions.docx (/api/events)
// -------------------------------------------------------------

/**
 * 1. Create (POST /api/events)
 * Route handler that forwards event creation payloads and the authenticated user ID
 * to `createEvent` to schedule a new event in the application.
 */
router.post("/", (req, res) => {
  eventControllers.createEvent(req.body, req.user && req.user.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /create route: handles event creation requests on the legacy path
router.post("/create", (req, res) => {
  eventControllers.createEvent(req.body, req.user && req.user.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 2. Analytics Dashboard (GET /api/events/analytics) - Bonus Feature (+15 pts)
 * Route handler that returns aggregated event and capacity statistics for the dashboard.
 * Must be defined before /:id to prevent route shadowing.
 */
router.get("/analytics", (req, res) => {
  eventControllers.getEventAnalytics().then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 3. Auto-Archive Past Events (POST /api/events/archive-past)
 * Route handler that triggers bulk archiving of all ended events (`endTime < NOW()`).
 * Must be defined before /:id to prevent route shadowing.
 */
router.post("/archive-past", (req, res) => {
  eventControllers.archivePastEvents().then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /archive-event route: triggers bulk archiving of past events
router.post("/archive-event", (req, res) => {
  eventControllers.archivePastEvents().then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 4. Read All Events (GET /api/events)
 * Route handler that passes search, filter, sort, and pagination query parameters
 * to `getAllEvents` and returns the matching event catalog.
 */
router.get("/", (req, res) => {
  eventControllers.getAllEvents(req.query).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /list route: returns filtered/paginated events on the legacy path
router.get("/list", (req, res) => {
  eventControllers.getAllEvents(req.query).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 5. Read Single Event (GET /api/events/:id)
 * Route handler that fetches a single event and its RSVP details by event ID.
 */
router.get("/:id", (req, res) => {
  eventControllers.getSpecificEvent(req.params.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /event/:id route: fetches a single event by ID on the legacy path
router.get("/event/:id", (req, res) => {
  eventControllers.getSpecificEvent(req.params.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 6. Update Event (PUT /api/events/:id & PATCH /api/events/:id)
 * Route handlers that update event details, schedules, capacity, or RSVP status.
 */
router.put("/:id", (req, res) => {
  eventControllers.updateEvent(req.params.id, req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Partial update handler (PATCH /api/events/:id): delegates field updates to `updateEvent`
router.patch("/:id", (req, res) => {
  eventControllers.updateEvent(req.params.id, req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /update-event/:id route: delegates event updates on the legacy path
router.put("/update-event/:id", (req, res) => {
  eventControllers.updateEvent(req.params.id, req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 7. State Transition (PATCH /api/events/:id/status)
 * Route handler that advances an event's lifecycle status via the state machine.
 */
router.patch("/:id/status", (req, res) => {
  eventControllers.updateEventStatus(req.params.id, req.body.status).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /event-status/:id/status route: transitions event status on the legacy path
router.patch("/event-status/:id/status", (req, res) => {
  eventControllers.updateEventStatus(req.params.id, req.body.status).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 8. RSVP Registration (POST /api/events/:id/rsvp) - Bonus Feature (+15 pts)
 * Route handler that records or updates an attendee RSVP while enforcing event capacity.
 */
router.post("/:id/rsvp", (req, res) => {
  eventControllers.addRsvp(req.params.id, req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 9. Duplicate Event (POST /api/events/:id/duplicate) - Bonus Feature (+15 pts)
 * Route handler that clones an existing event as a new Draft for rapid scheduling.
 */
router.post("/:id/duplicate", (req, res) => {
  eventControllers.duplicateEvent(req.params.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

/**
 * 10. Delete Event (DELETE /api/events/:id)
 * Route handler that permanently deletes a Draft event by ID.
 */
router.delete("/:id", (req, res) => {
  eventControllers.deleteEvent(req.params.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Alias for legacy /delete-event/:id route: permanently deletes a Draft event on the legacy path
router.delete("/delete-event/:id", (req, res) => {
  eventControllers.deleteEvent(req.params.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

module.exports = router;
