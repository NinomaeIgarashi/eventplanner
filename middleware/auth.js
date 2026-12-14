const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "event-planner-jwt-secret-key-2026";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

/**
 * Generates a signed JSON Web Token for an authenticated user.
 * Embeds the user's id, name, email, and role so the client can authenticate
 * subsequent requests to protected API endpoints without re-entering credentials.
 */
function generateToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/**
 * Express middleware that verifies the Bearer JWT in the Authorization (or x-access-token) header.
 * Protects private routes in the web application by decoding the token, attaching the
 * user claims to `req.user`, or returning HTTP 401 when missing, expired, or invalid.
 */
function verifyToken(req, res, next) {
  // Support both standard "Authorization: Bearer <token>" and "x-access-token" headers
  const authHeader = req.headers.authorization || req.headers["x-access-token"];

  if (!authHeader) {
    return res.status(401).send({
      code: 401,
      message: "Access denied. No authentication token provided.",
    });
  }

  // Strip the "Bearer " prefix if present to isolate the raw JWT string
  const token = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : authHeader.trim();

  if (!token) {
    return res.status(401).send({
      code: 401,
      message: "Access denied. Malformed authorization header.",
    });
  }

  try {
    // Verify signature and expiration, then expose decoded claims to downstream handlers
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (error) {
    // Differentiate expired tokens from tampered/malformed tokens for clearer client feedback
    return res.status(401).send({
      code: 401,
      message:
        error.name === "TokenExpiredError"
          ? "Session expired. Please sign in again."
          : "Invalid authentication token.",
    });
  }
}

module.exports = {
  JWT_SECRET,
  JWT_EXPIRES_IN,
  generateToken,
  verifyToken,
};
