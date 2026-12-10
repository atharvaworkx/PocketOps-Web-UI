import { API_BASE_URL, apiFetch, closeModal, escapeHtml, formatDateTime, openModal, showToast } from "./api.js";

let bugsCache = [];

export async function loadBugs() {
  const params = new URLSearchParams();
  const status = document.getElementById("bug-status-filter").value;
  const priority = document.getElementById("bug-priority-filter").value;
  const category = document.getElementById("bug-category-filter").value;

  if (status) params.set("status", status);
  if (priority) params.set("priority", priority);
  if (category) params.set("category", category);

  const query = params.toString() ? `?${params.toString()}` : "";
  bugsCache = await apiFetch(`/api/bugs/${query}`);
  renderBugsTable();
}

function renderBugsTable() {
  const tbody = document.getElementById("bugs-tbody");
  if (!bugsCache.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No bug reports found.</td></tr>`;
    return;
  }

  tbody.innerHTML = bugsCache
    .map(
      (b) => `
      <tr>
        <td class="mono" style="font-weight:600; color:#f0b429;">${escapeHtml(b.ticket_id)}</td>
        <td style="font-weight:500;">${escapeHtml(b.title)}</td>
        <td>${escapeHtml(b.category_display)}</td>
        <td><span class="pill pill-${b.priority.toLowerCase()}">${escapeHtml(b.priority_display)}</span></td>
        <td><span class="pill pill-${b.status.toLowerCase()}">${escapeHtml(b.status_display)}</span></td>
        <td style="color:var(--text-secondary);">${formatDateTime(b.created_at)}</td>
        <td style="text-align:right;">
          <button class="btn btn-secondary btn-sm" data-bug-view="${b.id}">Details</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-bug-view]").forEach((btn) => {
    btn.addEventListener("click", () => openBugDetailModal(Number(btn.dataset.bugView)));
  });
}

export async function openBugDetailModal(bugId) {
  try {
    const bug = await apiFetch(`/api/bugs/${bugId}/`);
    document.getElementById("bug-detail-ticket-id").textContent = `${bug.ticket_id} — ${bug.title}`;
    const screenshotUrl = bug.screenshot
      ? (bug.screenshot.startsWith("http") ? bug.screenshot : `${API_BASE_URL}${bug.screenshot}`)
      : "";
    const screenshotHtml = screenshotUrl
      ? `<div style="margin-top:12px;">
           <div class="form-label" style="margin-bottom:6px;">Attached Screenshot</div>
           <a href="${escapeHtml(screenshotUrl)}" target="_blank">
             <img src="${escapeHtml(screenshotUrl)}" alt="Bug Screenshot" style="max-width:100%; border-radius:6px; border:1px solid var(--border-subtle);" />
           </a>
         </div>`
      : "";

    document.getElementById("bug-detail-body").innerHTML = `
      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px;">
        <span class="pill pill-${bug.status.toLowerCase()}">${escapeHtml(bug.status_display)}</span>
        <span class="pill pill-${bug.priority.toLowerCase()}">${escapeHtml(bug.priority_display)}</span>
        <span class="request-collection-tag">${escapeHtml(bug.category_display)}</span>
        <span style="color:var(--text-muted); font-size:12px; margin-left:auto;">Created: ${formatDateTime(bug.created_at)}</span>
      </div>
      <div class="form-label" style="margin-bottom:6px;">Description</div>
      <div style="background:var(--bg-surface); border:1px solid var(--border-subtle); border-radius:4px; padding:12px; white-space:pre-wrap;">${escapeHtml(bug.description)}</div>
      ${screenshotHtml}
    `;
    openModal("bug-detail-modal");
  } catch (err) {
    showToast(err.message, "error");
  }
}

export function openBugModal() {
  document.getElementById("bug-modal-form").reset();
  openModal("bug-modal");
}

export function initBugControls() {
  document.getElementById("bug-create-btn").addEventListener("click", openBugModal);
  document.getElementById("bug-status-filter").addEventListener("change", loadBugs);
  document.getElementById("bug-priority-filter").addEventListener("change", loadBugs);
  document.getElementById("bug-category-filter").addEventListener("change", loadBugs);

  document.getElementById("bug-modal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append("title", document.getElementById("bug-title-input").value.trim());
    formData.append("category", document.getElementById("bug-category-input").value);
    formData.append("priority", document.getElementById("bug-priority-input").value);
    formData.append("description", document.getElementById("bug-desc-input").value.trim());

    const fileInput = document.getElementById("bug-screenshot-input");
    if (fileInput.files && fileInput.files[0]) {
      formData.append("screenshot", fileInput.files[0]);
    }

    try {
      const created = await apiFetch("/api/bugs/", {
        method: "POST",
        body: formData,
      });
      closeModal("bug-modal");
      showToast(`Ticket ${created.ticket_id} submitted.`, "success");
      document.dispatchEvent(new CustomEvent("pocketops:bugs-changed"));
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
