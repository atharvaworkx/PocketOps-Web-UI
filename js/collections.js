import { apiFetch, closeModal, escapeHtml, openModal, showToast } from "./api.js";

let collectionsCache = [];
let editingCollectionId = null;
const collapsedState = new Set();

export function getCollectionsCache() {
  return collectionsCache;
}

export async function loadCollections(workspaceId, search = "", activeRequestId = null, onSelectRequest) {
  if (!workspaceId) return [];
  const params = new URLSearchParams({ workspace: workspaceId });
  if (search) params.set("search", search);

  collectionsCache = await apiFetch(`/api/collections/?${params.toString()}`);
  renderCollectionsTree(activeRequestId, onSelectRequest);
  return collectionsCache;
}

export function renderCollectionsTree(activeRequestId, onSelectRequest) {
  const container = document.getElementById("collections-tree");
  if (!collectionsCache.length) {
    container.innerHTML = `<div class="empty-state">No collections yet.<br>Click "+ New" to create one.</div>`;
    return;
  }

  container.innerHTML = collectionsCache
    .map((col) => {
      const isCollapsed = collapsedState.has(col.id);
      const requestsHtml = (col.requests || []).length
        ? col.requests
            .map(
              (req) => `
              <div class="request-tree-item ${req.id === activeRequestId ? "active" : ""}" data-req-id="${req.id}">
                <span class="method-badge method-${escapeHtml(req.method)}">${escapeHtml(req.method)}</span>
                <span class="request-tree-name" title="${escapeHtml(req.name)}">${escapeHtml(req.name)}</span>
              </div>`
            )
            .join("")
        : `<div style="padding: 4px 8px; font-size: 11.5px; color: var(--text-muted);">Empty collection</div>`;

      const reqCount = (col.requests || []).length;
      return `
        <div class="collection-group${isCollapsed ? "" : " open"}">
          <div class="collection-header" data-col-toggle="${col.id}">
            <div class="collection-title-wrap">
              <span class="collection-chevron">▶</span>
              <span class="collection-name" title="${escapeHtml(col.name)}">${escapeHtml(col.name)}</span>
              <span class="collection-count">${reqCount}</span>
            </div>
            <div class="collection-actions">
              <button class="btn btn-ghost btn-sm" data-col-add-req="${col.id}" title="New Request">+</button>
              <button class="btn btn-ghost btn-sm" data-col-rename="${col.id}" title="Rename">✎</button>
              <button class="btn btn-ghost btn-sm" data-col-delete="${col.id}" title="Delete">✕</button>
            </div>
          </div>
          <div class="collection-items" style="display: ${isCollapsed ? "none" : "block"};">
            ${requestsHtml}
          </div>
        </div>`;
    })
    .join("");

  container.querySelectorAll("[data-col-toggle]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const colId = Number(el.dataset.colToggle);
      if (collapsedState.has(colId)) collapsedState.delete(colId);
      else collapsedState.add(colId);
      renderCollectionsTree(activeRequestId, onSelectRequest);
    });
  });

  container.querySelectorAll("[data-req-id]").forEach((el) => {
    el.addEventListener("click", () => {
      onSelectRequest(Number(el.dataset.reqId));
    });
  });

  container.querySelectorAll("[data-col-add-req]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const colId = Number(btn.dataset.colAddReq);
      document.dispatchEvent(new CustomEvent("pocketops:new-request-in-collection", { detail: { collectionId: colId } }));
    });
  });

  container.querySelectorAll("[data-col-rename]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const col = collectionsCache.find((c) => c.id === Number(btn.dataset.colRename));
      if (col) openCollectionModal(col);
    });
  });

  container.querySelectorAll("[data-col-delete]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const colId = Number(btn.dataset.colDelete);
      if (!confirm("Delete this collection and all its saved requests?")) return;
      try {
        await apiFetch(`/api/collections/${colId}/`, { method: "DELETE" });
        showToast("Collection deleted.", "success");
        document.dispatchEvent(new CustomEvent("pocketops:collections-changed"));
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

export function openCollectionModal(collection = null) {
  editingCollectionId = collection ? collection.id : null;
  document.getElementById("collection-modal-title").textContent = collection
    ? "Rename Collection"
    : "New Collection";
  document.getElementById("col-name-input").value = collection ? collection.name : "";
  document.getElementById("col-desc-input").value = collection ? collection.description || "" : "";
  openModal("collection-modal");
  setTimeout(() => document.getElementById("col-name-input").focus(), 40);
}

export function initCollectionModal(getWorkspaceId) {
  const form = document.getElementById("collection-modal-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("col-name-input").value.trim();
    const description = document.getElementById("col-desc-input").value.trim();
    const workspace = getWorkspaceId();
    if (!name || !workspace) return;

    try {
      if (editingCollectionId) {
        await apiFetch(`/api/collections/${editingCollectionId}/`, {
          method: "PUT",
          body: JSON.stringify({ workspace, name, description }),
        });
        showToast("Collection updated.", "success");
      } else {
        await apiFetch("/api/collections/", {
          method: "POST",
          body: JSON.stringify({ workspace, name, description }),
        });
        showToast("Collection created.", "success");
      }
      closeModal("collection-modal");
      document.dispatchEvent(new CustomEvent("pocketops:collections-changed"));
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
