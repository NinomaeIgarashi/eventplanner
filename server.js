const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const authRoute = require("./routes/authRoute.js");
const eventRoute = require("./routes/eventRoute.js");

const app = express();
const port = process.env.PORT || 4000;

// Middlewares
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

// Request logger middleware: records every incoming HTTP request timestamp, method, and URL to server logs
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// Frontend Page Routes
// Serves the sign-in page as the web application's default landing route
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "signin.html"));
});

// Serves the sign-in page for both /signin and /login paths
app.get(["/signin", "/login"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "signin.html"));
});

// Serves the registration page for both /signup and /register paths
app.get(["/signup", "/register"], (req, res) => {
  res.sendFile(path.join(__dirname, "public", "signup.html"));
});

// Serves the main authenticated Event Operations Dashboard page
app.get("/dashboard", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "dashboard.html"));
});

// API Root Info Endpoint: returns API health status and base endpoint paths for diagnostics
app.get("/api", (req, res) => {
  res.send({
    message: "Event Planner REST API is running",
    endpoints: {
      auth: "/api/auth",
      events: "/api/events",
    },
  });
});

// Mount Auth & Event Routes
app.use("/api/auth", authRoute);
app.use("/api/events", eventRoute);
app.use("/event", eventRoute);
app.use("/events", eventRoute);

// MongoDB Atlas connection
const mongoUri =
  process.env.MONGODB_URI ||
  "mongodb+srv://admin:admin123@ua-db.dxpaiuq.mongodb.net/EVENT-PLANNER";

mongoose.connect(mongoUri);
const db = mongoose.connection;
// Logs database connection errors if MongoDB Atlas is unreachable
db.on("error", (err) => console.log("Cannot connect to MongoDB:", err.message));
// Confirms once the MongoDB connection is open and ready for application queries
db.once("open", () => console.log("You are now connected to MongoDB Compass (DB: EVENT-PLANNER)"));

// Start server only when executed directly (allows testing with supertest/import)
let server = null;
if (require.main === module) {
  // Starts the HTTP server and logs the listening port when launched directly
  server = app.listen(port, () => console.log(`Server is running at port ${port}.`));
}

module.exports = { app, server };
