const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [2, "Name must be at least 2 characters"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email address"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false,
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
  },
  {
    timestamps: true,
  }
);

/**
 * Mongoose pre-save hook: hashes the user's password with a salted bcrypt hash
 * whenever it is created or modified so plaintext passwords are never stored in MongoDB.
 */
userSchema.pre("save", async function () {
  // Skip re-hashing if the password field wasn't changed (e.g., profile updates)
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

/**
 * Instance method that compares a plaintext login password against the user's
 * stored bcrypt hash to authenticate sign-in attempts.
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Never expose password hash in JSON output
userSchema.set("toJSON", {
  /**
   * Mongoose JSON transform: removes the sensitive password field before
   * sending user records in API responses to the frontend.
   */
  transform: (_doc, ret) => {
    delete ret.password;
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);
