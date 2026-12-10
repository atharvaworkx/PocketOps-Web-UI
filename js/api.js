export const API_BASE_URL = "https://pocketops-web-backend-production.up.railway.app";

// ── Notification store ──────────────────────────────────────────────────────
const _notifications = [];

export function pushNotification(item) {
  // item: { type: 'error'|'warn'|'ok', label, url, time }
  _notifications.unshift(item);
  if (_notifications.length > 50) _notifications.pop();
  _renderNotifications();
}

function _renderNotifications() {
  const list = document.getElementById("notif-list");
  const dot  = document.getElementById("notif-dot");
  if (!list) return;

  const errors = _notifications.filter(n => n.type === 'error' || n.type === 'warn');
  if (dot) dot.style.display = errors.length ? 'block' : 'none';

  if (!_notifications.length) {
    list.innerHTML = '<div class="notif-empty">No notifications yet.</div>';
    return;
  }
  list.innerHTML = _notifications.map(n => `
    <div class="notif-item ${n.type}">
      <div class="notif-item-top">
        <span class="notif-item-label">${n.label}</span>
        <span class="notif-item-time">${n.time}</span>
      </div>
      <div class="notif-item-url">${escapeHtml(n.url || '')}</div>
    </div>
  `).join('');
}

// ── Status ticker updater ───────────────────────────────────────────────────
export function updateStatusTicker(statusCode, statusText, method, url) {
  const ticker = document.getElementById("status-ticker");
  const text   = document.getElementById("status-ticker-text");
  if (!ticker || !text) return;
  if (!statusCode) {
    ticker.dataset.status = "5xx";
    text.textContent = "NET ERR";
    pushNotification({ type: 'error', label: 'NETWORK ERROR', url, time: _now() });
    return;
  }
  const code = Number(statusCode);
  let group = "5xx";
  if (code >= 200 && code < 300) group = "2xx";
  else if (code >= 300 && code < 400) group = "3xx";
  else if (code >= 400 && code < 500) group = "4xx";

  ticker.dataset.status = group;
  text.textContent = `${code} ${statusText || ''}`.trim().substring(0, 20);

  const type = group === "2xx" ? "ok" : group === "4xx" ? "warn" : "error";
  pushNotification({ type, label: `${method || ''} ${code} ${statusText || ''}`.trim(), url, time: _now() });
}

function _now() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

let cachedCsrfToken = "";

export function getCookie(name) {
  const cookies = document.cookie ? document.cookie.split(";") : [];
  for (let i = 0; i < cookies.length; i++) {
    const cookie = cookies[i].trim();
    if (cookie.startsWith(name + "=")) {
      return decodeURIComponent(cookie.substring(name.length + 1));
    }
  }
  return "";
}

async function ensureCsrfToken() {
  const fromCookie = getCookie("csrftoken");
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) return cachedCsrfToken;

  try {
    const resp = await fetch(`${API_BASE_URL}/api/auth/csrf/`, {
      method: "GET",
      credentials: "include",
    });
    if (resp.ok) {
      const data = await resp.json();
      cachedCsrfToken = data.csrfToken || getCookie("csrftoken") || "";
    }
  } catch {
    // Handled by main fetch call
  }
  return cachedCsrfToken;
}

export async function apiFetch(path, options = {}) {
  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;
  const method = (options.method || "GET").toUpperCase();
  const headers = { ...(options.headers || {}) };
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers["X-CSRFToken"] = csrfToken;
    }
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: "include",
    });
  } catch {
    throw new Error("Network error. Please check that the PocketOps backend server is running at " + API_BASE_URL);
  }

  const isAuthPage =
    window.location.pathname.endsWith("login.html") ||
    window.location.pathname.endsWith("register.html");

  if ((response.status === 401 || response.status === 403) && !isAuthPage && !path.includes("/api/auth/login")) {
    window.location.href = "login.html";
    throw new Error("Session expired. Redirecting to login.");
  }

  let data = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    data = await response.json();
  } else {
    const text = await response.text();
    data = text ? { detail: text } : null;
  }

  if (!response.ok) {
    let message = "Something went wrong. Please try again.";
    if (data) {
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (data.errors) {
        const firstKey = Object.keys(data.errors)[0];
        const firstVal = data.errors[firstKey];
        message = Array.isArray(firstVal) ? firstVal[0] : String(firstVal);
      } else {
        const firstKey = Object.keys(data)[0];
        if (firstKey) {
          const val = data[firstKey];
          message = Array.isArray(val) ? `${firstKey}: ${val[0]}` : String(val);
        }
      }
    }
    throw new Error(message);
  }

  return data;
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

export function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add("open");
}

export function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove("open");
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(isoString) {
  if (!isoString) return "-";
  const d = new Date(isoString);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getStatusClass(code) {
  if (!code) return "status-err";
  if (code >= 200 && code < 300) return "status-2xx";
  if (code >= 300 && code < 400) return "status-3xx";
  if (code >= 400 && code < 500) return "status-4xx";
  return "status-5xx";
}
