const TOKEN_KEY = "ep_jwt_token";
const USER_KEY = "ep_user";

/**
 * Retrieves the stored JWT authentication token from browser localStorage so
 * frontend pages can authenticate API requests and check session presence.
 */
function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * Reads and parses the cached user profile object from localStorage, returning null
 * if no user is saved or the stored JSON is corrupted.
 */
function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Persists the JWT token and user profile in localStorage after a successful sign-in
 * or sign-up so the user remains logged in across page navigation.
 */
function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Clears the stored JWT token and user profile from localStorage when signing out
 * or when the server rejects an expired/invalid session.
 */
function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

/**
 * Displays a styled feedback banner ("success" or "error") inside an alert element
 * on auth forms or modals to communicate validation and API outcomes to the user.
 */
function showAlert(el, message, type = "error") {
  if (!el) return;
  el.textContent = message;
  el.className = `alert show ${type === "success" ? "alert-success" : "alert-error"}`;
}

/**
 * Clears and hides an alert banner before re-submitting a form or opening a modal.
 */
function hideAlert(el) {
  if (!el) return;
  el.textContent = "";
  el.className = "alert";
}

/**
 * Shared HTTP client helper used across the frontend: attaches JSON headers and the
 * Bearer JWT (when present), parses JSON responses, and automatically signs the user
 * out and redirects to `/signin` on HTTP 401 unless `skipAuthRedirect` is set.
 */
async function apiFetch(url, options = {}) {
  const token = getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  // Attach the Bearer JWT automatically whenever a session token exists
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  // Fall back to an empty object if the response body is empty or non-JSON
  const data = await response.json().catch(() => ({}));

  // Clear stale credentials and redirect to sign-in on 401 (unless handled inline by login/signup forms)
  if (response.status === 401 && !options.skipAuthRedirect) {
    clearSession();
    window.location.href = "/signin";
    throw new Error(data.message || "Unauthorized");
  }

  return { ok: response.ok, status: response.status, data };
}

/**
 * Attaches click handlers to `.toggle-password` buttons on the sign-in and sign-up
 * pages so users can toggle password inputs between masked and visible text.
 */
function setupPasswordToggles() {
  document.querySelectorAll(".toggle-password").forEach((btn) => {
    // Toggles the target input type between "password" and "text" and updates button label
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const input = document.getElementById(targetId);
      if (!input) return;
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Hide" : "Show";
    });
  });
}

/**
 * Checks on auth pages whether the user already holds a valid JWT by calling `/api/auth/me`,
 * redirecting directly to `/dashboard` if valid or clearing stale local session data.
 */
async function redirectIfAuthenticated() {
  const token = getToken();
  if (!token) return;

  try {
    const res = await fetch("/api/auth/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      window.location.href = "/dashboard";
    } else {
      clearSession();
    }
  } catch {
    // Keep user on auth page if offline/error
  }
}

/**
 * Initializes authentication page behavior once the DOM is ready: wires password
 * visibility toggles, skips login if already authenticated, and binds form submit
 * handlers for `/signin` and `/signup`.
 */
document.addEventListener("DOMContentLoaded", () => {
  setupPasswordToggles();

  const signinForm = document.getElementById("signinForm");
  const signupForm = document.getElementById("signupForm");
  const alertBox = document.getElementById("authAlert");

  if (signinForm || signupForm) {
    redirectIfAuthenticated();
  }

  if (signinForm) {
    // Handles sign-in form submission: sends credentials to `/api/auth/signin`, stores JWT session, and redirects to dashboard
    signinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertBox);

      const submitBtn = signinForm.querySelector('button[type="submit"]');
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;

      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";

      try {
        const { ok, data } = await apiFetch("/api/auth/signin", {
          method: "POST",
          body: JSON.stringify({ email, password }),
          skipAuthRedirect: true,
        });

        if (!ok || !data.token) {
          showAlert(alertBox, data.message || "Sign in failed.", "error");
          return;
        }

        saveSession(data.token, data.user);
        showAlert(alertBox, data.message || "Signed in! Redirecting...", "success");
        setTimeout(() => {
          window.location.href = "/dashboard";
        }, 400);
      } catch (err) {
        showAlert(alertBox, err.message || "Network error. Please try again.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
      }
    });
  }

  if (signupForm) {
    // Handles sign-up form submission: validates matching/length of passwords, registers user via `/api/auth/signup`, stores JWT session, and redirects to dashboard
    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      hideAlert(alertBox);

      const submitBtn = signupForm.querySelector('button[type="submit"]');
      const name = document.getElementById("name").value.trim();
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;
      const confirmPassword = document.getElementById("confirmPassword").value;

      if (password !== confirmPassword) {
        showAlert(alertBox, "Passwords do not match.", "error");
        return;
      }

      if (password.length < 6) {
        showAlert(alertBox, "Password must be at least 6 characters.", "error");
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";

      try {
        const { ok, data } = await apiFetch("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify({ name, email, password, confirmPassword }),
          skipAuthRedirect: true,
        });

        if (!ok || !data.token) {
          showAlert(alertBox, data.message || "Sign up failed.", "error");
          return;
        }

        saveSession(data.token, data.user);
        showAlert(alertBox, data.message || "Account created! Redirecting...", "success");
        setTimeout(() => {
          window.location.href = "/dashboard";
        }, 400);
      } catch (err) {
        showAlert(alertBox, err.message || "Network error. Please try again.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Account";
      }
    });
  }
});
