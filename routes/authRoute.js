const express = require("express");
const router = express.Router();
const authControllers = require("../controllers/authControllers.js");
const { verifyToken } = require("../middleware/auth.js");

// Sign Up (POST /api/auth/signup and /api/auth/register): creates a new user account and returns a JWT
router.post(["/signup", "/register"], (req, res) => {
  authControllers.signUp(req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Sign In (POST /api/auth/signin and /api/auth/login): verifies credentials and returns a JWT session
router.post(["/signin", "/login"], (req, res) => {
  authControllers.signIn(req.body).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

// Authenticated User Profile (GET /api/auth/me and /api/auth/profile): validates JWT and returns current user info
router.get(["/me", "/profile"], verifyToken, (req, res) => {
  authControllers.getProfile(req.user.id).then((result) => {
    res.status(result.code || 200).send(result);
  });
});

module.exports = router;
