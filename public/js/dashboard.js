const VALID_TRANSITIONS = {
  Draft: ["Published", "Cancelled"],
  Published: ["Active", "Completed", "Cancelled"],
  Active: ["Completed", "Cancelled"],
  Completed: [],
  Cancelled: [],
  Archived: [],
};

const state = {
  user: null,
  events: [],
  page: 1,
  limit: 9,
  totalPages: 1,
  totalCount: 0,
  timeFilter: "all",
  pendingDeleteId: null,
};

/**
 * Formats an ISO date string into a human-readable local date and time for event cards
 * and RSVP details; returns "-" when the input date is invalid.
 */
function formatDate(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Converts an ISO date string into `YYYY-MM-DDTHH:mm` format so HTML
 * `<input type="datetime-local">` fields can be pre-filled when creating or editing events.
 */
function toDatetimeLocalValue(dateStr) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  // Zero-pads single-digit date/time parts to two characters for datetime-local formatting
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Escapes HTML special characters in user-supplied or API text before inserting into
 * `innerHTML` templates, preventing XSS injection in dashboard cards and modals.
 */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Displays a temporary floating toast notification in the bottom-right container
 * and removes it after 4 seconds to give non-blocking feedback on event actions.
 */
function showToast(message, type = "success") {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "toast-error" : "toast-success"}`;
  toast.innerHTML = `<span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

/**
 * Opens a dashboard modal dialog by ID and updates its accessibility attributes.
 */
function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
  }
}

/**
 * Closes an open dashboard modal dialog by ID and marks it hidden for screen readers.
 */
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
  }
}

/**
 * Decodes the Base64URL payload section of a JWT client-side so the Profile & JWT
 * Inspector modal can display the active session claims to the user.
 */
function decodeJwtPayload(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    // Convert Base64URL (header.payload.signature) payload into standard Base64, then decode UTF-8 JSON
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Protects the dashboard page by ensuring a JWT exists and verifying it via `/api/auth/me`;
 * redirects unauthenticated users back to `/signin` and populates the navbar user pill.
 */
async function verifySession() {
  const token = getToken();
  if (!token) {
    window.location.href = "/signin";
    return null;
  }

  const { ok, data } = await apiFetch("/api/auth/me");
  if (!ok || !data.user) {
    clearSession();
    window.location.href = "/signin";
    return null;
  }

  saveSession(token, data.user);
  state.user = data.user;
  document.getElementById("userInfo").textContent = `${data.user.name}`;
  return data.user;
}

/**
 * Fetches aggregated event metrics from `/api/events/analytics` and updates the
 * dashboard summary stat cards and clickable status breakdown chips.
 */
async function loadAnalytics() {
  const { ok, data } = await apiFetch("/api/events/analytics");
  if (!ok || !data.data) return;

  const stats = data.data;
  document.getElementById("statTotal").textContent = stats.totalEvents ?? 0;
  document.getElementById("statUpcoming").textContent = stats.upcomingEvents ?? 0;
  document.getElementById("statPast").textContent = stats.pastEvents ?? 0;
  document.getElementById("statCapacity").textContent = stats.capacityMetrics?.totalCapacity ?? 0;
  document.getElementById("statAvgCapacity").textContent =
    `Avg: ${stats.capacityMetrics?.averageCapacity ?? 0} per event`;

  const breakdownEl = document.getElementById("statusBreakdown");
  const counts = stats.statusCounts || {};
  breakdownEl.innerHTML = Object.entries(counts)
    .map(
      ([status, count]) => `
        <button type="button" class="status-chip" data-filter-status="${escapeHtml(status)}">
          <span class="status-badge status-${escapeHtml(status)}">${escapeHtml(status)}</span>
          <strong>${count}</strong>
        </button>
      `
    )
    .join("");
}

/**
 * Queries `/api/events` with the active search, status, time-window, sort, and pagination
 * state, then renders event cards, capacity bars, action buttons, and pagination controls.
 */
async function loadEvents() {
  const search = document.getElementById("searchInput").value.trim();
  const status = document.getElementById("statusFilter").value;
  const sortBy = document.getElementById("sortByFilter").value;
  const sortOrder = document.getElementById("sortOrderFilter").value;

  const params = new URLSearchParams({
    page: String(state.page),
    limit: String(state.limit),
    sortBy,
    sortOrder,
  });

  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (state.timeFilter === "upcoming") params.set("upcoming", "true");
  if (state.timeFilter === "past") params.set("past", "true");

  const { ok, data } = await apiFetch(`/api/events?${params.toString()}`);
  const gridEl = document.getElementById("eventsGrid");

  if (!ok) {
    gridEl.innerHTML = `<div class="empty-state">${escapeHtml(data.message || "Failed to load events.")}</div>`;
    return;
  }

  const events = data.data || [];
  state.events = events;
  state.totalCount = data.totalCount ?? events.length;
  state.totalPages = data.totalPages ?? 1;

  document.getElementById("paginationInfo").textContent =
    `Page ${state.page} of ${state.totalPages} (${state.totalCount} total event${state.totalCount === 1 ? "" : "s"})`;
  document.getElementById("prevPageBtn").disabled = state.page <= 1;
  document.getElementById("nextPageBtn").disabled = state.page >= state.totalPages;

  if (events.length === 0) {
    gridEl.innerHTML = `<div class="empty-state">No matching events found. Click "+ Schedule Event" to create one!</div>`;
    return;
  }

  // Render each event card with capacity progress, allowed state-transition buttons, and Draft-only delete button
  gridEl.innerHTML = events
    .map((ev) => {
      const nextStates = VALID_TRANSITIONS[ev.status] || [];
      const goingCount =
        ev.currentRsvpCount ??
        (ev.rsvpList ? ev.rsvpList.filter((r) => r.rsvpStatus === "Going").length : 0);
      const pct = ev.capacity > 0 ? Math.min(100, Math.round((goingCount / ev.capacity) * 100)) : 0;

      const transitionBtns = nextStates
        .map(
          (st) =>
            `<button type="button" class="btn btn-secondary btn-sm" data-action="status" data-id="${ev._id}" data-status="${st}">&rarr; ${st}</button>`
        )
        .join("");

      const deleteBtn =
        ev.status === "Draft"
          ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${ev._id}" data-name="${escapeHtml(ev.eventName)}">Delete</button>`
          : "";

      return `
        <article class="event-card">
          <div>
            <div class="event-header">
              <div>
                <h3 class="event-title">${escapeHtml(ev.eventName)}</h3>
                ${ev.description ? `<p class="event-desc">${escapeHtml(ev.description)}</p>` : ""}
              </div>
              <span class="status-badge status-${escapeHtml(ev.status)}">${escapeHtml(ev.status)}</span>
            </div>

            <div class="event-meta" style="margin-top: 10px">
              <div><strong>Location:</strong> ${escapeHtml(ev.location)}</div>
              <div><strong>Starts:</strong> ${escapeHtml(formatDate(ev.startTime))}</div>
              <div><strong>Ends:</strong> ${escapeHtml(formatDate(ev.endTime))}</div>
              <div><strong>RSVP Status:</strong> ${escapeHtml(ev.rsvpStatus || "Open")}</div>
              <div class="capacity-bar-wrap">
                <div class="capacity-label">
                  <span>Attendees (Going)</span>
                  <span>${goingCount} / ${ev.capacity} (${pct}%)</span>
                </div>
                <div class="capacity-bar">
                  <div class="capacity-fill ${goingCount >= ev.capacity ? "full" : ""}" style="width: ${pct}%"></div>
                </div>
              </div>
            </div>
          </div>

          <div class="event-actions">
            <button type="button" class="btn btn-primary btn-sm" data-action="rsvp" data-id="${ev._id}">Details &amp; RSVP</button>
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${ev._id}">Edit</button>
            ${transitionBtns}
            <button type="button" class="btn btn-secondary btn-sm" data-action="duplicate" data-id="${ev._id}">Duplicate</button>
            ${deleteBtn}
          </div>
        </article>
      `;
    })
    .join("");
}

/**
 * Refreshes both dashboard analytics and the paginated events grid concurrently after
 * any create, edit, delete, transition, archive, duplicate, or RSVP mutation.
 */
async function refreshAll() {
  await Promise.all([loadAnalytics(), loadEvents()]);
}

/**
 * Resets and opens the Schedule Event modal in "Create" mode with default capacity
 * and pre-filled tomorrow 9:00 AM - 11:00 AM start/end timestamps.
 */
function openCreateEventModal() {
  hideAlert(document.getElementById("eventModalAlert"));
  document.getElementById("eventModalTitle").textContent = "Schedule New Event";
  document.getElementById("eventSubmitBtn").textContent = "Create Event";
  document.getElementById("editEventId").value = "";
  document.getElementById("eventForm").reset();
  document.getElementById("capacity").value = 50;
  document.getElementById("createStatusGroup").style.display = "block";
  document.getElementById("editRsvpStatusGroup").style.display = "none";

  // Pre-fill convenient default start/end times (tomorrow 9am - 11am)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const end = new Date(tomorrow.getTime() + 2 * 60 * 60 * 1000);
  document.getElementById("startTime").value = toDatetimeLocalValue(tomorrow);
  document.getElementById("endTime").value = toDatetimeLocalValue(end);

  openModal("eventModalBackdrop");
}

/**
 * Populates and opens the Event modal in "Edit" mode for an existing event, swapping
 * the initial-status field for the RSVP registration status field.
 */
function openEditEventModal(ev) {
  hideAlert(document.getElementById("eventModalAlert"));
  document.getElementById("eventModalTitle").textContent = "Edit Event";
  document.getElementById("eventSubmitBtn").textContent = "Save Changes";
  document.getElementById("editEventId").value = ev._id;
  document.getElementById("eventName").value = ev.eventName;
  document.getElementById("location").value = ev.location;
  document.getElementById("startTime").value = toDatetimeLocalValue(ev.startTime);
  document.getElementById("endTime").value = toDatetimeLocalValue(ev.endTime);
  document.getElementById("capacity").value = ev.capacity;
  document.getElementById("description").value = ev.description || "";
  document.getElementById("eventRsvpStatus").value = ev.rsvpStatus || "Open";

  document.getElementById("createStatusGroup").style.display = "none";
  document.getElementById("editRsvpStatusGroup").style.display = "block";

  openModal("eventModalBackdrop");
}

/**
 * Fetches full details for a single event from `/api/events/:id` and opens the Details
 * & RSVP modal showing schedule, remaining capacity, RSVP submission form, and attendee list.
 */
async function openRsvpModal(eventId) {
  hideAlert(document.getElementById("rsvpModalAlert"));
  const { ok, data } = await apiFetch(`/api/events/${eventId}`);
  if (!ok || !data.data) {
    showToast(data.message || "Could not load event details.", "error");
    return;
  }

  const ev = data.data;
  document.getElementById("rsvpEventId").value = ev._id;
  document.getElementById("rsvpModalTitle").textContent = ev.eventName;
  document.getElementById("rsvpName").value = state.user?.name || "";
  document.getElementById("rsvpEmail").value = state.user?.email || "";

  const goingCount = ev.currentRsvpCount ?? (ev.rsvpList ? ev.rsvpList.filter((r) => r.rsvpStatus === "Going").length : 0);
  const remaining = Math.max(0, ev.capacity - goingCount);

  document.getElementById("rsvpEventSummary").innerHTML = `
    <div><strong>Location:</strong> ${escapeHtml(ev.location)} &bull; <strong>Status:</strong> ${escapeHtml(ev.status)}</div>
    <div><strong>Schedule:</strong> ${escapeHtml(formatDate(ev.startTime))} &ndash; ${escapeHtml(formatDate(ev.endTime))}</div>
    <div><strong>Capacity:</strong> ${goingCount} / ${ev.capacity} Going (${remaining} spots remaining, RSVP ${escapeHtml(ev.rsvpStatus)})</div>
    ${ev.description ? `<div style="margin-top:6px">${escapeHtml(ev.description)}</div>` : ""}
  `;

  // Render attendee list (or empty-state message) inside the modal
  const list = ev.rsvpList || [];
  document.getElementById("rsvpCountLabel").textContent = String(list.length);
  const attendeeEl = document.getElementById("rsvpAttendeeList");
  if (list.length === 0) {
    attendeeEl.innerHTML = `<div class="rsvp-row" style="color: var(--text-muted)">No RSVPs registered yet.</div>`;
  } else {
    attendeeEl.innerHTML = list
      .map(
        (item) => `
          <div class="rsvp-row">
            <div>
              <strong>${escapeHtml(item.name)}</strong>
              <span style="color: var(--text-muted); margin-left: 6px">${escapeHtml(item.email)}</span>
            </div>
            <span class="status-badge ${item.rsvpStatus === "Going" ? "status-Active" : item.rsvpStatus === "Maybe" ? "status-Archived" : "status-Cancelled"}">
              ${escapeHtml(item.rsvpStatus)}
            </span>
          </div>
        `
      )
      .join("");
  }

  openModal("rsvpModalBackdrop");
}

/**
 * Opens the Authenticated Session & JWT modal displaying the signed-in user's profile,
 * raw Bearer token, and decoded JWT payload claims.
 */
function openProfileModal() {
  const token = getToken() || "";
  const payload = decodeJwtPayload(token);

  document.getElementById("profileDetails").innerHTML = `
    <div><strong>Name:</strong> ${escapeHtml(state.user?.name)}</div>
    <div><strong>Email:</strong> ${escapeHtml(state.user?.email)}</div>
    <div><strong>Role:</strong> ${escapeHtml(state.user?.role || "user")}</div>
  `;
  document.getElementById("jwtTokenPreview").textContent = token;
  document.getElementById("jwtPayloadPreview").textContent = payload
    ? JSON.stringify(payload, null, 2)
    : "Unable to decode payload";

  openModal("profileModalBackdrop");
}

/**
 * Bootstraps the Event Operations Dashboard on page load: verifies the JWT session,
 * loads initial analytics and events, and registers all UI event listeners.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const currentUser = await verifySession();
  if (!currentUser) return;

  await refreshAll();

  // Modal close buttons & backdrop clicks
  document.querySelectorAll("[data-close]").forEach((btn) => {
    // Closes the modal referenced by the clicked button's `data-close` attribute
    btn.addEventListener("click", () => closeModal(btn.getAttribute("data-close")));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    // Closes a modal when the user clicks directly on its dark backdrop overlay
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Navbar actions
  // Signs the user out by clearing localStorage session data and returning to `/signin`
  document.getElementById("signOutBtn").addEventListener("click", () => {
    clearSession();
    window.location.href = "/signin";
  });
  // Opens the User Profile & JWT Inspector modal
  document.getElementById("profileBtn").addEventListener("click", openProfileModal);
  // Copies the active JWT Bearer token to the user's clipboard for API testing
  document.getElementById("copyTokenBtn").addEventListener("click", async () => {
    const token = getToken() || "";
    try {
      await navigator.clipboard.writeText(token);
      showToast("JWT copied to clipboard!");
    } catch {
      showToast("Could not copy token automatically.", "error");
    }
  });

  // Header actions
  // Opens the Schedule Event modal in creation mode
  document.getElementById("openCreateModalBtn").addEventListener("click", openCreateEventModal);
  // Triggers bulk archiving of past events (`endTime < NOW()`) and refreshes dashboard data
  document.getElementById("archivePastBtn").addEventListener("click", async () => {
    const { ok, data } = await apiFetch("/api/events/archive-past", { method: "POST" });
    showToast(data.message || "Auto-archive finished.", ok ? "success" : "error");
    await refreshAll();
  });

  // Filters & Pagination
  // Re-fetches both analytics and events when the Refresh button is clicked
  document.getElementById("refreshBtn").addEventListener("click", refreshAll);
  // Reloads events from page 1 whenever the status filter dropdown changes
  document.getElementById("statusFilter").addEventListener("change", () => {
    state.page = 1;
    loadEvents();
  });
  // Reloads events from page 1 whenever the sort field dropdown changes
  document.getElementById("sortByFilter").addEventListener("change", () => {
    state.page = 1;
    loadEvents();
  });
  // Reloads events from page 1 whenever the sort direction dropdown changes
  document.getElementById("sortOrderFilter").addEventListener("change", () => {
    state.page = 1;
    loadEvents();
  });
  // Debounces search input (250ms) and reloads matching events from page 1
  document.getElementById("searchInput").addEventListener("input", () => {
    clearTimeout(window.__searchTimer);
    window.__searchTimer = setTimeout(() => {
      state.page = 1;
      loadEvents();
    }, 250);
  });

  // Switches between All, Upcoming Only, and Past Events quick filter tabs
  document.getElementById("timeTabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-time]");
    if (!tab) return;
    document.querySelectorAll("#timeTabs .quick-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.timeFilter = tab.getAttribute("data-time");
    state.page = 1;
    loadEvents();
  });

  // Toggles the status dropdown filter when clicking any status chip in the analytics strip
  document.getElementById("statusBreakdown").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-filter-status]");
    if (!chip) return;
    const statusSelect = document.getElementById("statusFilter");
    const clickedStatus = chip.getAttribute("data-filter-status");
    statusSelect.value = statusSelect.value === clickedStatus ? "" : clickedStatus;
    state.page = 1;
    loadEvents();
  });

  // Navigates to the previous page of events if available
  document.getElementById("prevPageBtn").addEventListener("click", () => {
    if (state.page > 1) {
      state.page -= 1;
      loadEvents();
    }
  });
  // Navigates to the next page of events if available
  document.getElementById("nextPageBtn").addEventListener("click", () => {
    if (state.page < state.totalPages) {
      state.page += 1;
      loadEvents();
    }
  });

  // Create / Edit Event Form
  // Submits the Event modal form to either create a new event (POST) or update an existing one (PUT)
  document.getElementById("eventForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const modalAlert = document.getElementById("eventModalAlert");
    hideAlert(modalAlert);

    const editId = document.getElementById("editEventId").value;
    const startVal = document.getElementById("startTime").value;
    const endVal = document.getElementById("endTime").value;

    const payload = {
      eventName: document.getElementById("eventName").value.trim(),
      location: document.getElementById("location").value.trim(),
      startTime: new Date(startVal).toISOString(),
      endTime: new Date(endVal).toISOString(),
      capacity: Number(document.getElementById("capacity").value),
      description: document.getElementById("description").value.trim(),
    };

    if (editId) {
      payload.rsvpStatus = document.getElementById("eventRsvpStatus").value;
    } else {
      payload.status = document.getElementById("status").value;
    }

    const url = editId ? `/api/events/${editId}` : "/api/events";
    const method = editId ? "PUT" : "POST";

    const { ok, data } = await apiFetch(url, {
      method,
      body: JSON.stringify(payload),
    });

    if (!ok) {
      showAlert(modalAlert, data.message || "Unable to save event.", "error");
      return;
    }

    closeModal("eventModalBackdrop");
    showToast(data.message || (editId ? "Event updated!" : "Event created!"));
    await refreshAll();
  });

  // RSVP Form
  // Submits attendee RSVP choices to `/api/events/:id/rsvp` and refreshes both the RSVP modal and dashboard
  document.getElementById("rsvpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const rsvpAlert = document.getElementById("rsvpModalAlert");
    hideAlert(rsvpAlert);

    const eventId = document.getElementById("rsvpEventId").value;
    const payload = {
      name: document.getElementById("rsvpName").value.trim(),
      email: document.getElementById("rsvpEmail").value.trim(),
      rsvpStatus: document.getElementById("rsvpChoice").value,
    };

    const { ok, data } = await apiFetch(`/api/events/${eventId}/rsvp`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!ok) {
      showAlert(rsvpAlert, data.message || "RSVP failed.", "error");
      return;
    }

    showAlert(rsvpAlert, data.message || "RSVP saved!", "success");
    await openRsvpModal(eventId);
    await refreshAll();
  });

  // Event Card Actions
  // Delegates clicks on event card action buttons (Edit, Details & RSVP, Status Transition, Duplicate, Delete)
  document.getElementById("eventsGrid").addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const action = btn.getAttribute("data-action");
    const id = btn.getAttribute("data-id");

    if (action === "edit") {
      const ev = state.events.find((item) => item._id === id);
      if (ev) openEditEventModal(ev);
    } else if (action === "rsvp") {
      await openRsvpModal(id);
    } else if (action === "status") {
      const nextStatus = btn.getAttribute("data-status");
      const { ok, data } = await apiFetch(`/api/events/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(data.message, ok ? "success" : "error");
      await refreshAll();
    } else if (action === "duplicate") {
      const { ok, data } = await apiFetch(`/api/events/${id}/duplicate`, { method: "POST" });
      showToast(data.message, ok ? "success" : "error");
      await refreshAll();
    } else if (action === "delete") {
      state.pendingDeleteId = id;
      document.getElementById("deleteEventNameLabel").textContent =
        btn.getAttribute("data-name") || "this draft event";
      openModal("deleteModalBackdrop");
    }
  });

  // Confirms permanent deletion of the selected Draft event via DELETE `/api/events/:id` and refreshes dashboard
  document.getElementById("confirmDeleteBtn").addEventListener("click", async () => {
    if (!state.pendingDeleteId) return;
    const { ok, data } = await apiFetch(`/api/events/${state.pendingDeleteId}`, {
      method: "DELETE",
    });
    state.pendingDeleteId = null;
    closeModal("deleteModalBackdrop");
    showToast(data.message, ok ? "success" : "error");
    await refreshAll();
  });
});
