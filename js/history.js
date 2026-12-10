import { apiFetch, escapeHtml, formatDateTime, getStatusClass, showToast } from "./api.js";

let historyCache = [];

export async function loadHistory(workspaceId, handlers) {
  if (!workspaceId) return;
  const params = new URLSearchParams({ workspace: workspaceId });
  const search = document.getElementById("hist-search-input").value.trim();
  const method = document.getElementById("hist-method-filter").value;
  const status = document.getElementById("hist-status-filter").value;
  const date = document.getElementById("hist-date-filter").value;

  if (search) params.set("search", search);
  if (method) params.set("method", method);
  if (status) params.set("status", status);
  if (date) params.set("date", date);

  historyCache = await apiFetch(`/api/history/?${params.toString()}`);
  renderHistoryTable(handlers);
}

function renderHistoryTable(handlers) {
  const tbody = document.getElementById("history-tbody");
  if (!historyCache.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No matching history entries.</td></tr>`;
    return;
  }

  tbody.innerHTML = historyCache
    .map((h) => {
      const statusLabel = h.status_code ? `${h.status_code} ${h.status_text || ""}`.trim() : "ERR";
      const statusCls = getStatusClass(h.status_code);
      return `
        <tr>
          <td><span class="method-badge method-${escapeHtml(h.method)}">${escapeHtml(h.method)}</span></td>
          <td class="mono" style="max-width:340px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(h.url)}">${escapeHtml(h.url)}</td>
          <td><span class="status-badge ${statusCls}">${escapeHtml(statusLabel)}</span></td>
          <td class="mono">${h.execution_time_ms} ms</td>
          <td style="color:var(--text-secondary);">${formatDateTime(h.created_at)}</td>
          <td style="text-align:right; display:flex; justify-content:flex-end; gap:6px;">
            <button class="btn btn-secondary btn-sm" data-hist-open="${h.id}">Open</button>
            <button class="btn btn-primary btn-sm" data-hist-rerun="${h.id}">Re-run</button>
            <button class="btn btn-danger btn-sm" data-hist-del="${h.id}">Delete</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll("[data-hist-open]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = historyCache.find((item) => item.id === Number(btn.dataset.histOpen));
      if (entry) handlers.openHistory(entry, false);
    });
  });

  tbody.querySelectorAll("[data-hist-rerun]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = historyCache.find((item) => item.id === Number(btn.dataset.histRerun));
      if (entry) handlers.openHistory(entry, true);
    });
  });

  tbody.querySelectorAll("[data-hist-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await apiFetch(`/api/history/${btn.dataset.histDel}/`, { method: "DELETE" });
        showToast("History entry deleted.", "success");
        document.dispatchEvent(new CustomEvent("pocketops:history-changed"));
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

export function initHistoryControls(getWorkspaceId, handlers) {
  const reload = () => loadHistory(getWorkspaceId(), handlers);
  document.getElementById("hist-search-input").addEventListener("input", reload);
  document.getElementById("hist-method-filter").addEventListener("change", reload);
  document.getElementById("hist-status-filter").addEventListener("change", reload);
  document.getElementById("hist-date-filter").addEventListener("change", reload);

  document.getElementById("history-clear-btn").addEventListener("click", async () => {
    const wsId = getWorkspaceId();
    if (!wsId || !confirm("Clear all request history for this workspace?")) return;
    try {
      await apiFetch(`/api/history/clear/?workspace=${wsId}`, { method: "DELETE" });
      showToast("History cleared.", "success");
      document.dispatchEvent(new CustomEvent("pocketops:history-changed"));
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
