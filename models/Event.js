const mongoose = require("mongoose");

// Sub-schema for RSVP Attendees
const rsvpSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Attendee name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Attendee email is required"],
      trim: true,
      lowercase: true,
    },
    rsvpStatus: {
      type: String,
      enum: ["Going", "Maybe", "Not Going"],
      default: "Going",
    },
    registeredAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

// Event Schema
const eventSchema = new mongoose.Schema(
  {
    eventName: {
      type: String,
      required: [true, "Event Name is required"],
      trim: true,
    },
    location: {
      type: String,
      required: [true, "Location is required"],
      trim: true,
    },
    startTime: {
      type: Date,
      required: [true, "Start Time is required"],
    },
    endTime: {
      type: Date,
      required: [true, "End Time is required"],
      validate: {
        /**
         * Custom schema validator ensuring an event's endTime is not earlier than
         * its startTime to keep scheduled event time ranges valid across the app.
         */
        validator: function (value) {
          // Skip comparison if startTime is absent on the current validation context
          if (!this.startTime) return true;
          return new Date(value) >= new Date(this.startTime);
        },
        message: "End time must be after or equal to start time",
      },
    },
    capacity: {
      type: Number,
      required: [true, "Capacity is required"],
      min: [1, "Capacity must be at least 1"],
    },
    status: {
      type: String,
      enum: {
        values: ["Draft", "Published", "Active", "Cancelled", "Completed", "Archived"],
        message: "{VALUE} is not a valid status",
      },
      default: "Draft",
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    rsvpStatus: {
      type: String,
      enum: ["Open", "Closed", "Full"],
      default: "Open",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    rsvpList: [rsvpSchema],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/**
 * Virtual getter (`currentRsvpCount`): counts attendees with `rsvpStatus === "Going"`
 * so the API and dashboard can track live occupancy without storing a redundant counter.
 */
eventSchema.virtual("currentRsvpCount").get(function () {
  if (!this.rsvpList) return 0;
  return this.rsvpList.filter((r) => r.rsvpStatus === "Going").length;
});

/**
 * Virtual getter (`remainingSpots`): computes available seats left before reaching
 * event capacity, used by the dashboard UI and RSVP availability displays.
 */
eventSchema.virtual("remainingSpots").get(function () {
  const going = this.rsvpList ? this.rsvpList.filter((r) => r.rsvpStatus === "Going").length : 0;
  return Math.max(0, this.capacity - going);
});

// Index-optimized date queries and status queries
eventSchema.index({ startTime: 1 });
eventSchema.index({ endTime: 1 });
eventSchema.index({ status: 1, startTime: 1 });
eventSchema.index({ eventName: "text", location: "text" });

// Model
module.exports = mongoose.model("Event", eventSchema);
