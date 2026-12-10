import { apiFetch, closeModal, escapeHtml, openModal, showToast } from "./api.js";

let environmentsCache = [];
let editingEnvId = null;
let modalVars = [];

export function getActiveEnvironmentId() {
  const select = document.getElementById("topbar-env-select");
  return select && select.value ? Number(select.value) : null;
}

export async function loadEnvironments(workspaceId) {
  if (!workspaceId) return [];
  environmentsCache = await apiFetch(`/api/environments/?workspace=${workspaceId}`);
  renderTopbarEnvSelect();
  renderEnvironmentsTable();
  return environmentsCache;
}

function renderTopbarEnvSelect() {
  const select = document.getElementById("topbar-env-select");
  const activeEnv = environmentsCache.find((e) => e.is_active);
  select.innerHTML =
    `<option value="">No Environment</option>` +
    environmentsCache
      .map(
        (e) =>
          `<option value="${e.id}" ${e.is_active ? "selected" : ""}>${escapeHtml(e.name)}</option>`
      )
      .join("");
  if (!activeEnv) select.value = "";
}

function renderEnvironmentsTable() {
  const tbody = document.getElementById("environments-tbody");
  if (!environmentsCache.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">No environments yet. Create one to use {{VARIABLE}} substitution.</td></tr>`;
    return;
  }

  tbody.innerHTML = environmentsCache
    .map((env) => {
      const varCount = (env.variables || []).length;
      const statusHtml = env.is_active
        ? `<span class="pill pill-resolved">Active</span>`
        : `<span class="pill pill-closed">Inactive</span>`;

      return `
        <tr>
          <td style="font-weight:600;">${escapeHtml(env.name)}</td>
          <td class="mono" style="color:var(--text-secondary);">${varCount} variable${varCount === 1 ? "" : "s"}</td>
          <td>${statusHtml}</td>
          <td style="text-align:right; display:flex; justify-content:flex-end; gap:6px;">
            ${
              env.is_active
                ? ""
                : `<button class="btn btn-secondary btn-sm" data-env-activate="${env.id}">Set Active</button>`
            }
            <button class="btn btn-secondary btn-sm" data-env-edit="${env.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-env-delete="${env.id}">Delete</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll("[data-env-activate]").forEach((btn) => {
    btn.addEventListener("click", () => activateEnvironment(Number(btn.dataset.envActivate)));
  });

  tbody.querySelectorAll("[data-env-edit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const env = environmentsCache.find((e) => e.id === Number(btn.dataset.envEdit));
      if (env) openEnvironmentModal(env);
    });
  });

  tbody.querySelectorAll("[data-env-delete]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this environment?")) return;
      try {
        await apiFetch(`/api/environments/${btn.dataset.envDelete}/`, { method: "DELETE" });
        showToast("Environment deleted.", "success");
        document.dispatchEvent(new CustomEvent("pocketops:environments-changed"));
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

export async function activateEnvironment(envId) {
  try {
    if (envId) {
      await apiFetch(`/api/environments/${envId}/activate/`, { method: "POST" });
      showToast("Active environment updated.", "success");
    } else {
      const wsId = document.getElementById("topbar-workspace-select").value;
      await apiFetch("/api/environments/deactivate-all/", {
        method: "POST",
        body: JSON.stringify({ workspace: wsId }),
      });
      showToast("Environment deactivated.", "info");
    }
    document.dispatchEvent(new CustomEvent("pocketops:environments-changed"));
  } catch (err) {
    showToast(err.message, "error");
  }
}

export function openEnvironmentModal(env = null) {
  editingEnvId = env ? env.id : null;
  document.getElementById("env-modal-title").textContent = env
    ? `Edit Environment: ${env.name}`
    : "New Environment";
  document.getElementById("env-name-input").value = env ? env.name : "";
  modalVars =
    env && env.variables && env.variables.length
      ? env.variables.map((v) => ({ ...v }))
      : [{ key: "BASE_URL", value: "", enabled: true }];
  renderEnvVarsTable();
  openModal("env-modal");
}

function renderEnvVarsTable() {
  const tbody = document.getElementById("env-vars-tbody");
  tbody.innerHTML = modalVars
    .map(
      (v, idx) => `
      <tr>
        <td style="text-align:center;">
          <input type="checkbox" class="kv-check" data-ev-check="${idx}" ${v.enabled !== false ? "checked" : ""} />
        </td>
        <td>
          <input type="text" class="kv-input" data-ev-key="${idx}" value="${escapeHtml(v.key)}" placeholder="KEY" />
        </td>
        <td>
          <input type="text" class="kv-input" data-ev-val="${idx}" value="${escapeHtml(v.value)}" placeholder="Value" />
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-ghost btn-sm" data-ev-del="${idx}">✕</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-ev-check]").forEach((el) => {
    el.addEventListener("change", () => {
      modalVars[Number(el.dataset.evCheck)].enabled = el.checked;
    });
  });
  tbody.querySelectorAll("[data-ev-key]").forEach((el) => {
    el.addEventListener("input", () => {
      modalVars[Number(el.dataset.evKey)].key = el.value;
    });
  });
  tbody.querySelectorAll("[data-ev-val]").forEach((el) => {
    el.addEventListener("input", () => {
      modalVars[Number(el.dataset.evVal)].value = el.value;
    });
  });
  tbody.querySelectorAll("[data-ev-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      modalVars.splice(Number(btn.dataset.evDel), 1);
      if (!modalVars.length) modalVars.push({ key: "", value: "", enabled: true });
      renderEnvVarsTable();
    });
  });
}

export function initEnvironmentControls(getWorkspaceId) {
  document.getElementById("env-create-btn").addEventListener("click", () => openEnvironmentModal());
  document.getElementById("add-env-var-btn").addEventListener("click", () => {
    modalVars.push({ key: "", value: "", enabled: true });
    renderEnvVarsTable();
  });

  document.getElementById("topbar-env-select").addEventListener("change", (e) => {
    const val = e.target.value ? Number(e.target.value) : null;
    activateEnvironment(val);
  });

  document.getElementById("env-modal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("env-name-input").value.trim();
    const workspace = getWorkspaceId();
    if (!name || !workspace) return;

    const cleanVars = modalVars.filter((v) => v.key.trim() !== "");
    try {
      if (editingEnvId) {
        await apiFetch(`/api/environments/${editingEnvId}/`, {
          method: "PUT",
          body: JSON.stringify({ workspace, name, variables: cleanVars }),
        });
        showToast("Environment updated.", "success");
      } else {
        await apiFetch("/api/environments/", {
          method: "POST",
          body: JSON.stringify({ workspace, name, variables: cleanVars }),
        });
        showToast("Environment created.", "success");
      }
      closeModal("env-modal");
      document.dispatchEvent(new CustomEvent("pocketops:environments-changed"));
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}
