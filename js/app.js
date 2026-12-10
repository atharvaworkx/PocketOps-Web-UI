import { apiFetch, closeModal, escapeHtml, openModal, showToast } from "./api.js";
import { openBugDetailModal, openBugModal, initBugControls, loadBugs } from "./bugs.js";
import {
  initCollectionModal,
  loadCollections,
  openCollectionModal,
} from "./collections.js";
import { loadDashboard } from "./dashboard.js";
import { initDashboardAnalytics } from "./dashboardAnalytics.js";
import {
  getActiveEnvironmentId,
  initEnvironmentControls,
  loadEnvironments,
  openEnvironmentModal,
} from "./environments.js";
import { initHistoryControls, loadHistory } from "./history.js";
import {
  getActiveRequestId,
  initRequestWorkbench,
  loadRequestPayload,
  loadSavedRequest,
  resetRequestForm,
  sendCurrentRequest,
} from "./request.js";

let currentUser = null;
let workspacesCache = [];
let activeWorkspaceId = null;
let editingWorkspaceId = null;

function getWorkspaceId() {
  return activeWorkspaceId;
}

function switchView(viewName) {
  document.querySelectorAll("#sidebar-nav .nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  document.querySelectorAll(".view-pane").forEach((pane) => {
    pane.classList.toggle("active", pane.id === `view-${viewName}`);
  });

  if (viewName === "home")      refreshDashboard();
  if (viewName === "dashboard") initDashboardAnalytics(activeWorkspaceId);
  if (viewName === "workspaces") renderWorkspacesTable();
  if (viewName === "environments") loadEnvironments(activeWorkspaceId);
  if (viewName === "history") loadHistory(activeWorkspaceId, historyHandlers);
  if (viewName === "bugs") loadBugs();
}

const historyHandlers = {
  openHistory(entry, runImmediately) {
    loadRequestPayload(entry, true);
    switchView("request");
    if (runImmediately) {
      sendCurrentRequest();
    }
  },
};

const dashboardHandlers = {
  async openSavedRequest(reqId) {
    await loadSavedRequest(reqId);
    switchView("request");
  },
  async openHistoryEntry(histId) {
    try {
      const entry = await apiFetch(`/api/history/${histId}/`);
      loadRequestPayload(entry, true);
      switchView("request");
    } catch (err) {
      showToast(err.message, "error");
    }
  },
  openBugDetail(bugId) {
    openBugDetailModal(bugId);
  },
};

async function refreshDashboard() {
  await loadDashboard(activeWorkspaceId, dashboardHandlers);
}

// ── Theme ──────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const icon  = document.getElementById("theme-icon");
  const label = document.getElementById("theme-label");
  if (icon)  icon.textContent  = theme === "light" ? "☀️" : "🌙";
  if (label) label.textContent = theme === "light" ? "Light Mode" : "Dark Mode";
}

function initTheme() {
  const saved = localStorage.getItem("pocketops_theme") || "dark";
  applyTheme(saved);
  document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next    = current === "dark" ? "light" : "dark";
    localStorage.setItem("pocketops_theme", next);
    applyTheme(next);
    // Redraw analytics charts if dashboard is currently visible
    if (document.getElementById("view-dashboard")?.classList.contains("active")) {
      initDashboardAnalytics(activeWorkspaceId);
    }
  });
}

async function refreshWorkspaceData() {
  if (!activeWorkspaceId) return;
  const search = document.getElementById("collection-search-input").value.trim();
  await Promise.all([
    loadCollections(activeWorkspaceId, search, getActiveRequestId(), async (reqId) => {
      await loadSavedRequest(reqId);
      switchView("request");
    }),
    loadEnvironments(activeWorkspaceId),
    refreshDashboard(),
  ]);
}

async function loadWorkspaces() {
  workspacesCache = await apiFetch("/api/workspaces/");
  if (!workspacesCache.length) return;

  const savedWs = Number(sessionStorage.getItem("pocketops_workspace_id"));
  const exists = workspacesCache.some((w) => w.id === savedWs);
  activeWorkspaceId = exists ? savedWs : workspacesCache[0].id;
  sessionStorage.setItem("pocketops_workspace_id", String(activeWorkspaceId));

  const select = document.getElementById("topbar-workspace-select");
  select.innerHTML = workspacesCache
    .map(
      (w) =>
        `<option value="${w.id}" ${w.id === activeWorkspaceId ? "selected" : ""}>${escapeHtml(w.name)}</option>`
    )
    .join("");

  renderWorkspacesTable();
  await refreshWorkspaceData();
}

function renderWorkspacesTable() {
  const tbody = document.getElementById("workspaces-tbody");
  tbody.innerHTML = workspacesCache
    .map((ws) => {
      const isCurrent = ws.id === activeWorkspaceId;
      return `
        <tr>
          <td style="font-weight:600;">
            ${escapeHtml(ws.name)}
            ${isCurrent ? `<span class="pill pill-resolved" style="margin-left:6px;">Active</span>` : ""}
          </td>
          <td style="color:var(--text-secondary);">${escapeHtml(ws.description || "-")}</td>
          <td class="mono">${ws.collection_count}</td>
          <td class="mono">${ws.environment_count}</td>
          <td style="text-align:right; display:flex; justify-content:flex-end; gap:6px;">
            ${isCurrent ? "" : `<button class="btn btn-secondary btn-sm" data-ws-switch="${ws.id}">Switch</button>`}
            <button class="btn btn-secondary btn-sm" data-ws-edit="${ws.id}">Rename</button>
            <button class="btn btn-danger btn-sm" data-ws-del="${ws.id}">Delete</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll("[data-ws-switch]").forEach((btn) => {
    btn.addEventListener("click", () => selectWorkspace(Number(btn.dataset.wsSwitch)));
  });

  tbody.querySelectorAll("[data-ws-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ws = workspacesCache.find((w) => w.id === Number(btn.dataset.wsEdit));
      if (ws) openWorkspaceModal(ws);
    });
  });

  tbody.querySelectorAll("[data-ws-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this workspace and all its collections, environments, and history?")) return;
      try {
        await apiFetch(`/api/workspaces/${btn.dataset.wsDel}/`, { method: "DELETE" });
        showToast("Workspace deleted.", "success");
        await loadWorkspaces();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

async function selectWorkspace(wsId) {
  activeWorkspaceId = wsId;
  sessionStorage.setItem("pocketops_workspace_id", String(wsId));
  document.getElementById("topbar-workspace-select").value = String(wsId);
  resetRequestForm();
  renderWorkspacesTable();
  await refreshWorkspaceData();
}

function openWorkspaceModal(ws = null) {
  editingWorkspaceId = ws ? ws.id : null;
  document.getElementById("workspace-modal-title").textContent = ws
    ? "Rename Workspace"
    : "New Workspace";
  document.getElementById("ws-name-input").value = ws ? ws.name : "";
  document.getElementById("ws-desc-input").value = ws ? ws.description || "" : "";
  openModal("workspace-modal");
}

async function loadUserProfile() {
  currentUser = await apiFetch("/api/auth/me/");
  const displayName =
    [currentUser.first_name, currentUser.last_name].filter(Boolean).join(" ") ||
    currentUser.username;
  document.getElementById("user-display-name").textContent = displayName;
  document.getElementById("user-avatar-initials").textContent = displayName
    .charAt(0)
    .toUpperCase();
  document.getElementById("dashboard-welcome").textContent = `Welcome to PocketOps, ${displayName}`;

  document.getElementById("set-first-name").value = currentUser.first_name || "";
  document.getElementById("set-last-name").value = currentUser.last_name || "";
  document.getElementById("set-username").value = currentUser.username || "";
  document.getElementById("set-email").value = currentUser.email || "";
}

async function handleLogout() {
  try {
    await apiFetch("/api/auth/logout/", { method: "POST" });
  } catch {
    // Redirect even if session already expired
  }
  window.location.href = "login.html";
}

function bindGlobalEvents() {
  // Navigation
  document.querySelectorAll("#sidebar-nav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  document.getElementById("brand-home-btn").addEventListener("click", () => switchView("home"));

  // Notification drawer
  document.getElementById("notif-bell-btn").addEventListener("click", () => {
    document.getElementById("notif-drawer").classList.toggle("open");
  });
  document.getElementById("notif-close-btn").addEventListener("click", () => {
    document.getElementById("notif-drawer").classList.remove("open");
  });

  // Topbar workspace switcher
  document.getElementById("topbar-workspace-select").addEventListener("change", (e) => {
    selectWorkspace(Number(e.target.value));
  });

  // Global search syncs with collection sidebar filter
  const colSearch = document.getElementById("collection-search-input");
  const globalSearch = document.getElementById("global-search-input");
  const filterCollections = (val) => {
    loadCollections(activeWorkspaceId, val.trim(), getActiveRequestId(), async (reqId) => {
      await loadSavedRequest(reqId);
      switchView("request");
    });
  };
  colSearch.addEventListener("input", () => filterCollections(colSearch.value));
  globalSearch.addEventListener("input", () => {
    colSearch.value = globalSearch.value;
    filterCollections(globalSearch.value);
  });

  // Logout buttons
  document.getElementById("topbar-logout-btn").addEventListener("click", handleLogout);
  document.getElementById("settings-logout-btn").addEventListener("click", handleLogout);

  // Dashboard quick actions
  document.getElementById("qa-new-request").addEventListener("click", () => {
    resetRequestForm();
    switchView("request");
  });
  document.getElementById("qa-new-collection").addEventListener("click", () => openCollectionModal());
  document.getElementById("qa-new-environment").addEventListener("click", () => openEnvironmentModal());
  document.getElementById("qa-report-bug").addEventListener("click", () => openBugModal());
  document.getElementById("dash-view-all-bugs").addEventListener("click", () => switchView("bugs"));

  // Sidebar new collection
  document.getElementById("sidebar-new-collection-btn").addEventListener("click", () => openCollectionModal());

  // Workspace modal
  document.getElementById("ws-create-btn").addEventListener("click", () => openWorkspaceModal());
  document.getElementById("workspace-modal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("ws-name-input").value.trim();
    const description = document.getElementById("ws-desc-input").value.trim();
    if (!name) return;
    try {
      if (editingWorkspaceId) {
        await apiFetch(`/api/workspaces/${editingWorkspaceId}/`, {
          method: "PUT",
          body: JSON.stringify({ name, description }),
        });
        showToast("Workspace updated.", "success");
      } else {
        const created = await apiFetch("/api/workspaces/", {
          method: "POST",
          body: JSON.stringify({ name, description }),
        });
        activeWorkspaceId = created.id;
        sessionStorage.setItem("pocketops_workspace_id", String(created.id));
        showToast("Workspace created.", "success");
      }
      closeModal("workspace-modal");
      await loadWorkspaces();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Settings forms
  document.getElementById("settings-profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/auth/me/", {
        method: "PUT",
        body: JSON.stringify({
          first_name: document.getElementById("set-first-name").value.trim(),
          last_name: document.getElementById("set-last-name").value.trim(),
          email: document.getElementById("set-email").value.trim(),
        }),
      });
      await loadUserProfile();
      showToast("Profile updated.", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("settings-password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await apiFetch("/api/auth/change-password/", {
        method: "POST",
        body: JSON.stringify({
          current_password: document.getElementById("set-current-pw").value,
          new_password: document.getElementById("set-new-pw").value,
        }),
      });
      e.target.reset();
      showToast("Password updated.", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Modal close buttons & backdrop click
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.remove("open");
    });
  });

  // Custom cross-module events
  document.addEventListener("pocketops:collections-changed", async () => {
    const search = document.getElementById("collection-search-input").value.trim();
    await loadCollections(activeWorkspaceId, search, getActiveRequestId(), async (reqId) => {
      await loadSavedRequest(reqId);
      switchView("request");
    });
    refreshDashboard();
  });

  document.addEventListener("pocketops:new-request-in-collection", (e) => {
    const colId = e.detail.collectionId;
    resetRequestForm(colId, "Selected Collection");
    switchView("request");
  });

  document.addEventListener("pocketops:environments-changed", () => {
    loadEnvironments(activeWorkspaceId);
  });

  document.addEventListener("pocketops:history-changed", () => {
    loadHistory(activeWorkspaceId, historyHandlers);
    refreshDashboard();
  });

  document.addEventListener("pocketops:bugs-changed", () => {
    loadBugs();
    refreshDashboard();
  });
}

async function initApp() {
  initTheme();
  bindGlobalEvents();
  initCollectionModal(getWorkspaceId);
  initRequestWorkbench(() => ({
    workspaceId: activeWorkspaceId,
    environmentId: getActiveEnvironmentId(),
  }));
  initEnvironmentControls(getWorkspaceId);
  initHistoryControls(getWorkspaceId, historyHandlers);
  initBugControls();

  await loadUserProfile();
  await loadWorkspaces();
}

initApp();
