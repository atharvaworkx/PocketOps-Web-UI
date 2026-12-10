import { apiFetch, escapeHtml, formatDateTime, getStatusClass } from "./api.js";

export async function loadDashboard(workspaceId, handlers) {
  if (!workspaceId) return;
  try {
    const data = await apiFetch(`/api/workspaces/${workspaceId}/dashboard/`);
    document.getElementById("dashboard-workspace-label").textContent =
      `Workspace: ${data.workspace.name}`;
    document.getElementById("stat-collections").textContent = data.stats.total_collections;
    document.getElementById("stat-requests").textContent = data.stats.total_requests;
    document.getElementById("stat-history").textContent = data.stats.total_history;
    document.getElementById("stat-bugs").textContent = data.stats.open_bugs;

    // ── API Health Monitor ──────────────────────────────────────────────────
    _renderHealthMonitor(data.recent_activity);

    // ── Recent saved requests ───────────────────────────────────────────────
    const reqContainer = document.getElementById("dashboard-recent-requests");
    if (!data.recent_requests.length) {
      reqContainer.innerHTML = `<div class="empty-state">No saved requests yet.</div>`;
    } else {
      reqContainer.innerHTML = data.recent_requests
        .map((r) => `
          <div class="activity-row" data-open-req="${r.id}">
            <div class="activity-left">
              <span class="method-badge method-${escapeHtml(r.method)}">${escapeHtml(r.method)}</span>
              <span class="activity-url">${escapeHtml(r.name)}</span>
            </div>
            <div class="activity-meta">${escapeHtml(r.collection_name)}</div>
          </div>`)
        .join("");
      reqContainer.querySelectorAll("[data-open-req]").forEach((row) => {
        row.addEventListener("click", () => handlers.openSavedRequest(Number(row.dataset.openReq)));
      });
    }

    // ── Recent activity ─────────────────────────────────────────────────────
    const actContainer = document.getElementById("dashboard-recent-activity");
    if (!data.recent_activity.length) {
      actContainer.innerHTML = `<div class="empty-state">No requests executed yet.</div>`;
    } else {
      actContainer.innerHTML = data.recent_activity
        .map((h) => {
          const statusLabel = h.status_code ? h.status_code : "ERR";
          const statusCls = getStatusClass(h.status_code);
          return `
            <div class="activity-row" data-open-hist="${h.id}">
              <div class="activity-left">
                <span class="method-badge method-${escapeHtml(h.method)}">${escapeHtml(h.method)}</span>
                <span class="activity-url">${escapeHtml(h.url)}</span>
              </div>
              <div class="activity-meta">
                <span class="status-badge ${statusCls}">${escapeHtml(String(statusLabel))}</span>
                <span>${h.execution_time_ms}ms</span>
              </div>
            </div>`;
        })
        .join("");
      actContainer.querySelectorAll("[data-open-hist]").forEach((row) => {
        row.addEventListener("click", () => handlers.openHistoryEntry(Number(row.dataset.openHist)));
      });
    }

    // ── Recent bugs ─────────────────────────────────────────────────────────
    const bugsContainer = document.getElementById("dashboard-recent-bugs");
    if (!data.recent_bugs.length) {
      bugsContainer.innerHTML = `<div class="empty-state">No bug reports yet.</div>`;
    } else {
      bugsContainer.innerHTML = data.recent_bugs
        .map((b) => `
          <div class="activity-row" data-open-bug="${b.id}">
            <div class="activity-left">
              <span class="mono" style="color:#7a736c;font-size:11px;flex-shrink:0;">${escapeHtml(b.ticket_id)}</span>
              <span style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(b.title)}</span>
            </div>
            <div class="activity-meta">
              <span class="pill pill-${b.priority.toLowerCase()}">${escapeHtml(b.priority_display)}</span>
              <span class="pill pill-${b.status.toLowerCase()}">${escapeHtml(b.status_display)}</span>
            </div>
          </div>`)
        .join("");
      bugsContainer.querySelectorAll("[data-open-bug]").forEach((row) => {
        row.addEventListener("click", () => handlers.openBugDetail(Number(row.dataset.openBug)));
      });
    }
  } catch (err) {
    console.error("Dashboard load error:", err);
  }
}

function _renderHealthMonitor(activity) {
  const pctEl  = document.getElementById("health-pct");
  const fillEl = document.getElementById("health-fill");
  const okEl   = document.getElementById("health-ok-count");
  const failEl = document.getElementById("health-fail-count");
  if (!pctEl) return;

  if (!activity || !activity.length) {
    pctEl.textContent = "—";
    if (fillEl) fillEl.style.width = "0%";
    if (okEl) okEl.textContent = "0 ok";
    if (failEl) failEl.textContent = "0 failed";
    return;
  }

  const ok   = activity.filter(h => h.status_code && h.status_code >= 200 && h.status_code < 300).length;
  const fail = activity.length - ok;
  const pct  = Math.round((ok / activity.length) * 100);

  pctEl.textContent = `${pct}%`;
  if (fillEl) {
    fillEl.style.width = `${pct}%`;
    fillEl.className = "health-fill" + (pct < 50 ? " error" : pct < 80 ? " warn" : "");
  }
  if (okEl) okEl.textContent = `${ok} ok`;
  if (failEl) failEl.textContent = `${fail} failed`;
}
