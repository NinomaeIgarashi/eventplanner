const mongoose = require("mongoose");
const Event = require("../models/Event.js");

/**
 * Validates whether a string is a properly formatted MongoDB ObjectId before running
 * database queries, allowing controllers to return clean HTTP 400 errors on bad IDs.
 */
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

/**
 * 1. Create Event (POST /api/events)
 * Validates incoming event fields (name, location, start/end times, capacity, status)
 * and persists a new event document in MongoDB linked to the authenticated creator,
 * powering the "+ Schedule Event" workflow in the dashboard.
 */
module.exports.createEvent = async (reqBody, userId = null) => {
  try {
    const { eventName, location, startTime, endTime, capacity, status, description, rsvpStatus } = reqBody;

    // Required fields check
    if (!eventName || !location || !startTime || !endTime || capacity === undefined) {
      return {
        code: 400,
        message: "Missing required fields: eventName, location, startTime, endTime, and capacity are mandatory.",
      };
    }

    // Parse and validate start/end timestamps
    const start = new Date(startTime);
    const end = new Date(endTime);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return {
        code: 400,
        message: "Invalid date format for startTime or endTime.",
      };
    }

    if (end < start) {
      return {
        code: 400,
        message: "Validation Error: End time must be after or equal to start time.",
      };
    }

    // Ensure capacity is a strictly positive whole number
    const numCapacity = Number(capacity);
    if (isNaN(numCapacity) || numCapacity <= 0 || !Number.isInteger(numCapacity)) {
      return {
        code: 400,
        message: "Validation Error: Capacity must be a positive integer greater than 0.",
      };
    }

    // Default status to 'Draft' if not provided
    const validStatuses = ["Draft", "Published", "Active", "Cancelled", "Completed", "Archived"];
    const eventStatus = status || "Draft";

    if (!validStatuses.includes(eventStatus)) {
      return {
        code: 400,
        message: `Invalid status. Allowed values: ${validStatuses.join(", ")}`,
      };
    }

    const newEvent = new Event({
      eventName: eventName.trim(),
      location: location.trim(),
      startTime: start,
      endTime: end,
      capacity: numCapacity,
      status: eventStatus,
      description: description || "",
      rsvpStatus: rsvpStatus || "Open",
      createdBy: userId || null,
      rsvpList: [],
    });

    const savedEvent = await newEvent.save();

    return {
      code: 201,
      message: `SUCCESS: Event '${savedEvent.eventName}' scheduled successfully!`,
      data: savedEvent,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 2. Read All Events (GET /api/events)
 * Queries and returns a paginated, sorted list of events for the dashboard catalog.
 * Supports keyword search, status/location filtering, upcoming/past time windows,
 * date/capacity ranges, and index-optimized sorting by date or capacity.
 */
module.exports.getAllEvents = async (queryParams = {}) => {
  try {
    const filter = {};

    // Filter by status
    if (queryParams.status) {
      filter.status = queryParams.status;
    }

    // Filter by location
    if (queryParams.location) {
      filter.location = { $regex: queryParams.location, $options: "i" };
    }

    // Keyword search across eventName and location
    if (queryParams.search) {
      filter.$or = [
        { eventName: { $regex: queryParams.search, $options: "i" } },
        { location: { $regex: queryParams.search, $options: "i" } },
      ];
    }

    // Upcoming only filter
    if (queryParams.upcoming === "true" || queryParams.upcoming === true) {
      filter.startTime = { $gte: new Date() };
    }

    // Past events filter
    if (queryParams.past === "true" || queryParams.past === true) {
      filter.endTime = { $lt: new Date() };
    }

    // Date range filter
    if (queryParams.from || queryParams.to) {
      filter.startTime = filter.startTime || {};
      if (queryParams.from) filter.startTime.$gte = new Date(queryParams.from);
      if (queryParams.to) filter.startTime.$lte = new Date(queryParams.to);
    }

    // Capacity range filter
    if (queryParams.minCapacity || queryParams.maxCapacity) {
      filter.capacity = {};
      if (queryParams.minCapacity) filter.capacity.$gte = Number(queryParams.minCapacity);
      if (queryParams.maxCapacity) filter.capacity.$lte = Number(queryParams.maxCapacity);
    }

    // Sorting: default to upcoming date (index-optimized)
    const sortBy = queryParams.sortBy || "startTime";
    const sortOrder = queryParams.sortOrder === "desc" || queryParams.order === "desc" ? -1 : 1;
    const sort = { [sortBy]: sortOrder };

    // Pagination
    const page = Math.max(1, parseInt(queryParams.page) || 1);
    const limit = Math.max(1, parseInt(queryParams.limit) || 50);
    const skip = (page - 1) * limit;

    // Fetch total matching count alongside the sorted, paginated slice
    const totalCount = await Event.countDocuments(filter);
    const events = await Event.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit);

    return {
      code: 200,
      message: "SUCCESS: Events retrieved successfully",
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      data: events,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

// Alias for backwards compatibility
module.exports.listAllEvents = module.exports.getAllEvents;

/**
 * 3. Read Single Event (GET /api/events/:id)
 * Retrieves a single event document (including its RSVP attendee list and virtual
 * capacity metrics) to populate the "Details & RSVP" modal in the dashboard.
 */
module.exports.getSpecificEvent = async (eventId) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    const event = await Event.findById(eventId);

    if (!event) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
        data: null,
      };
    }

    return {
      code: 200,
      message: "SUCCESS: Event found",
      data: event,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

// Alias
module.exports.getEventById = module.exports.getSpecificEvent;

/**
 * 4. Update Event (PUT/PATCH /api/events/:id)
 * Validates rescheduled start/end times and capacity updates, then applies partial or
 * full modifications to an existing event when users edit event details in the app.
 */
module.exports.updateEvent = async (eventId, updateData) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    const existingEvent = await Event.findById(eventId);
    if (!existingEvent) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
      };
    }

    // Validate rescheduled times by merging incoming dates with existing values
    const newStart = updateData.startTime ? new Date(updateData.startTime) : existingEvent.startTime;
    const newEnd = updateData.endTime ? new Date(updateData.endTime) : existingEvent.endTime;

    if (newEnd < newStart) {
      return {
        code: 400,
        message: "Validation Error: End time cannot be before start time.",
      };
    }

    if (updateData.capacity !== undefined) {
      const cap = Number(updateData.capacity);
      if (isNaN(cap) || cap <= 0 || !Number.isInteger(cap)) {
        return {
          code: 400,
          message: "Validation Error: Capacity must be a positive integer greater than 0.",
        };
      }
    }

    // Apply partial/full updates and return the updated document with schema validators enforced
    const updatedEvent = await Event.findByIdAndUpdate(
      eventId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    return {
      code: 200,
      message: `SUCCESS: Event '${updatedEvent.eventName}' updated successfully.`,
      data: updatedEvent,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 5. Delete Event (DELETE /api/events/:id)
 * Permanently removes an event from MongoDB, enforcing the business rule that only
 * unpublished events in "Draft" status can be hard-deleted from the web application.
 */
module.exports.deleteEvent = async (eventId) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
      };
    }

    // Only Draft events can be hard-deleted!
    if (event.status !== "Draft") {
      return {
        code: 400,
        message: `ERROR: Forbidden operation. Only events with 'Draft' status can be hard-deleted. Current status is '${event.status}'. Published or active events cannot be deleted.`,
      };
    }

    const deletedEvent = await Event.findByIdAndDelete(eventId);

    return {
      code: 200,
      message: `SUCCESS: Draft event '${deletedEvent.eventName}' was permanently deleted.`,
      data: deletedEvent,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 6. Auto-Archive Past Events (POST /api/events/archive-past)
 * Finds all non-archived events whose `endTime` is earlier than the current time
 * and bulk-updates their status to "Archived", keeping the dashboard catalog current.
 */
module.exports.archivePastEvents = async () => {
  try {
    const now = new Date();

    const filter = {
      endTime: { $lt: now },
      status: { $ne: "Archived" },
    };

    // Snapshot matching events first so the response lists which records were archived
    const pastEvents = await Event.find(filter).select("_id eventName endTime status");
    const result = await Event.updateMany(filter, { $set: { status: "Archived" } });

    return {
      code: 200,
      message: `SUCCESS: Auto-archived ${result.modifiedCount} past event(s).`,
      timestamp: now.toISOString(),
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      archivedEvents: pastEvents.map((e) => ({
        id: e._id,
        eventName: e.eventName,
        endTime: e.endTime,
        previousStatus: e.status,
      })),
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

// Alias
module.exports.archiveEvent = module.exports.archivePastEvents;

/**
 * 7. State Transition (PATCH /api/events/:id/status)
 * Enforces the event lifecycle state machine (e.g., Draft -> Published -> Active ->
 * Completed/Cancelled) so invalid transitions are rejected before saving to MongoDB.
 */
module.exports.updateEventStatus = async (eventId, newStatus) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    if (!newStatus) {
      return {
        code: 400,
        message: "ERROR: New status must be provided.",
      };
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
      };
    }

    const currentStatus = event.status;

    // Explicit state machine transitions:
    // Draft -> Published, Cancelled
    // Published -> Active, Completed, Cancelled
    // Active -> Completed, Cancelled
    // Completed -> Terminal
    // Cancelled -> Terminal
    // Archived -> Terminal
    const validTransitions = {
      Draft: ["Published", "Cancelled"],
      Published: ["Active", "Completed", "Cancelled"],
      Active: ["Completed", "Cancelled"],
      Completed: [],
      Cancelled: [],
      Archived: [],
    };

    // Check whether the requested status is permitted from the event's current state
    const allowed = validTransitions[currentStatus] || [];

    if (!allowed.includes(newStatus)) {
      return {
        code: 400,
        message: `ERROR: Invalid state transition. Cannot transition from '${currentStatus}' to '${newStatus}'. Allowed transitions from '${currentStatus}': [${allowed.join(", ") || "None (Terminal State)"}].`,
      };
    }

    // Persist the validated state transition
    event.status = newStatus;
    const updatedEvent = await event.save();

    return {
      code: 200,
      message: `SUCCESS: Event status transitioned from '${currentStatus}' to '${newStatus}'.`,
      data: updatedEvent,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 8. Bonus Feature 1: Analytics Dashboard (GET /api/events/analytics)
 * Aggregates live event metrics (total, upcoming, past counts, status breakdown, and
 * total/average/min/max capacity) to populate the dashboard summary cards and strip.
 */
module.exports.getEventAnalytics = async () => {
  try {
    const totalEvents = await Event.countDocuments();
    const now = new Date();

    // Run status grouping, upcoming/past counts, and capacity aggregations in parallel
    const [statusBreakdown, upcomingCount, pastCount, capacityStats] = await Promise.all([
      Event.aggregate([
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
          },
        },
      ]),
      Event.countDocuments({ startTime: { $gte: now } }),
      Event.countDocuments({ endTime: { $lt: now } }),
      Event.aggregate([
        {
          $group: {
            _id: null,
            totalCapacity: { $sum: "$capacity" },
            avgCapacity: { $avg: "$capacity" },
            maxCapacity: { $max: "$capacity" },
            minCapacity: { $min: "$capacity" },
          },
        },
      ]),
    ]);

    // Seed all known statuses at 0 so the UI always receives a complete breakdown map
    const statusCounts = {
      Draft: 0,
      Published: 0,
      Active: 0,
      Cancelled: 0,
      Completed: 0,
      Archived: 0,
    };

    statusBreakdown.forEach((item) => {
      if (item._id) statusCounts[item._id] = item.count;
    });

    const cap = capacityStats[0] || {
      totalCapacity: 0,
      avgCapacity: 0,
      maxCapacity: 0,
      minCapacity: 0,
    };

    return {
      code: 200,
      message: "SUCCESS: Analytics retrieved successfully.",
      data: {
        totalEvents,
        upcomingEvents: upcomingCount,
        pastEvents: pastCount,
        statusCounts,
        capacityMetrics: {
          totalCapacity: cap.totalCapacity,
          averageCapacity: Math.round((cap.avgCapacity || 0) * 100) / 100,
          maxCapacity: cap.maxCapacity || 0,
          minCapacity: cap.minCapacity || 0,
        },
        generatedAt: now.toISOString(),
      },
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 9. Bonus Feature 2: RSVP Registration (POST /api/events/:id/rsvp)
 * Registers a new attendee RSVP or updates an existing one by email, enforcing event
 * status rules, open/closed RSVP state, and capacity limits, and updating `rsvpStatus`
 * to "Full" or "Open" accordingly.
 */
module.exports.addRsvp = async (eventId, rsvpBody) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    const { name, email, rsvpStatus = "Going" } = rsvpBody;

    if (!name || !email) {
      return {
        code: 400,
        message: "Validation Error: Attendee name and email are required for RSVP.",
      };
    }

    const event = await Event.findById(eventId);
    if (!event) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
      };
    }

    // Block RSVPs for terminal/inactive event statuses or closed registration
    if (["Cancelled", "Archived", "Completed"].includes(event.status)) {
      return {
        code: 400,
        message: `ERROR: Cannot RSVP to an event with status '${event.status}'.`,
      };
    }

    if (event.rsvpStatus === "Closed") {
      return {
        code: 400,
        message: "ERROR: RSVP registrations are closed for this event.",
      };
    }

    // Check capacity if attendee is Going
    const currentGoing = event.rsvpList.filter((r) => r.rsvpStatus === "Going").length;

    if (rsvpStatus === "Going" && currentGoing >= event.capacity) {
      event.rsvpStatus = "Full";
      await event.save();
      return {
        code: 400,
        message: `ERROR: Event '${event.eventName}' has reached its maximum capacity of ${event.capacity} attendees.`,
      };
    }

    // Check if user already RSVP'd (update existing entry by email, or append a new one)
    const existingIndex = event.rsvpList.findIndex(
      (r) => r.email.toLowerCase() === email.toLowerCase()
    );

    if (existingIndex > -1) {
      event.rsvpList[existingIndex].rsvpStatus = rsvpStatus;
      event.rsvpList[existingIndex].name = name;
      event.rsvpList[existingIndex].registeredAt = new Date();
    } else {
      event.rsvpList.push({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        rsvpStatus,
        registeredAt: new Date(),
      });
    }

    // Recompute occupancy after the upsert and toggle event rsvpStatus between Full and Open
    const updatedGoing = event.rsvpList.filter((r) => r.rsvpStatus === "Going").length;
    if (updatedGoing >= event.capacity) {
      event.rsvpStatus = "Full";
    } else {
      event.rsvpStatus = "Open";
    }

    await event.save();

    return {
      code: 201,
      message: `SUCCESS: RSVP registered for '${name}' (${email}). Status: ${rsvpStatus}.`,
      spotsRemaining: Math.max(0, event.capacity - updatedGoing),
      data: event,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * 10. Bonus Feature 3: Duplicate Event (POST /api/events/:id/duplicate)
 * Clones an existing event's metadata into a new "Draft" event prefixed with `[Copy]`
 * and an empty RSVP list so planners can quickly reuse prior event configurations.
 */
module.exports.duplicateEvent = async (eventId) => {
  try {
    // Validate ObjectId format before querying to avoid Mongoose CastErrors
    if (!isValidId(eventId)) {
      return {
        code: 400,
        message: "ERROR: Invalid event ID format.",
      };
    }

    const existingEvent = await Event.findById(eventId);
    if (!existingEvent) {
      return {
        code: 404,
        message: `ERROR: No event found with ID '${eventId}'.`,
      };
    }

    // Clone core schedule and capacity fields into a fresh Draft with an empty RSVP list
    const clonedEvent = new Event({
      eventName: `[Copy] ${existingEvent.eventName}`,
      location: existingEvent.location,
      startTime: existingEvent.startTime,
      endTime: existingEvent.endTime,
      capacity: existingEvent.capacity,
      status: "Draft",
      description: existingEvent.description,
      rsvpStatus: "Open",
      rsvpList: [],
    });

    const savedEvent = await clonedEvent.save();

    return {
      code: 201,
      message: `SUCCESS: Event duplicated as a new Draft '${savedEvent.eventName}'.`,
      data: savedEvent,
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};
