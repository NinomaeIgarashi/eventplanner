const User = require("../models/User.js");
const { generateToken } = require("../middleware/auth.js");

/**
 * Sign Up (POST /api/auth/signup)
 * Registers a new user account in the web application: validates required fields,
 * password length, and confirmation match, prevents duplicate email registrations,
 * saves the bcrypt-hashed user, and returns a signed JWT plus sanitized user data
 * so the frontend can immediately start an authenticated session.
 */
module.exports.signUp = async (reqBody) => {
  try {
    const { name, email, password, confirmPassword } = reqBody;

    // Step 1: Validate required registration fields and password rules
    if (!name || !email || !password) {
      return {
        code: 400,
        message: "Validation Error: Name, email, and password are required.",
      };
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return {
        code: 400,
        message: "Validation Error: Passwords do not match.",
      };
    }

    if (String(password).length < 6) {
      return {
        code: 400,
        message: "Validation Error: Password must be at least 6 characters long.",
      };
    }

    // Step 2: Normalize email and reject duplicate accounts
    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return {
        code: 409,
        message: "ERROR: An account with this email already exists.",
      };
    }

    // Step 3: Create and save user (User pre-save hook hashes the password automatically)
    const newUser = new User({
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
    });

    const savedUser = await newUser.save();
    // Step 4: Issue a signed JWT so the client is immediately authenticated
    const token = generateToken(savedUser);

    return {
      code: 201,
      message: `SUCCESS: Account created for '${savedUser.name}'.`,
      token,
      user: savedUser.toJSON(),
    };
  } catch (error) {
    // Surface Mongoose schema validation errors as HTTP 400 rather than 500
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      return {
        code: 400,
        message: `Validation Error: ${messages.join(" ")}`,
      };
    }
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * Sign In (POST /api/auth/signin)
 * Authenticates an existing user for the web application: verifies email and password
 * against the stored bcrypt hash and issues a signed JWT along with the user profile
 * so the frontend can access protected dashboard and event endpoints.
 */
module.exports.signIn = async (reqBody) => {
  try {
    const { email, password } = reqBody;

    if (!email || !password) {
      return {
        code: 400,
        message: "Validation Error: Email and password are required.",
      };
    }

    // Explicitly include "+password" because the User schema sets select: false on password
    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("+password");

    if (!user) {
      return {
        code: 401,
        message: "ERROR: Invalid email or password.",
      };
    }

    // Compare plaintext input against stored bcrypt hash
    const isPasswordValid = await user.comparePassword(String(password));
    if (!isPasswordValid) {
      return {
        code: 401,
        message: "ERROR: Invalid email or password.",
      };
    }

    // Generate session JWT and return sanitized user profile (toJSON strips password)
    const token = generateToken(user);

    return {
      code: 200,
      message: `SUCCESS: Welcome back, ${user.name}!`,
      token,
      user: user.toJSON(),
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};

/**
 * Get Current User Profile (GET /api/auth/me)
 * Fetches the authenticated user's record by ID so the frontend can verify active
 * JWT sessions on page load and populate the user profile modal.
 */
module.exports.getProfile = async (userId) => {
  try {
    const user = await User.findById(userId);
    if (!user) {
      return {
        code: 404,
        message: "ERROR: User not found.",
      };
    }

    return {
      code: 200,
      message: "SUCCESS: Profile retrieved successfully.",
      user: user.toJSON(),
    };
  } catch (error) {
    return {
      code: 500,
      message: "Internal Server Error: " + error.message,
    };
  }
};
