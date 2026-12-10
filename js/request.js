import {
  apiFetch,
  closeModal,
  escapeHtml,
  formatBytes,
  getStatusClass,
  openModal,
  showToast,
  updateStatusTicker,
} from "./api.js";
import { getCollectionsCache } from "./collections.js";

const state = {
  id: null,
  collectionId: null,
  collectionName: "",
  name: "Untitled Request",
  method: "GET",
  url: "",
  params: [],
  headers: [],
  authType: "none",
  authConfig: {},
  bodyType: "none",
  bodyContent: "",
  formData: [],
};

let getAppContext = () => ({ workspaceId: null, environmentId: null });

export function getActiveRequestId() {
  return state.id;
}

const METHOD_COLORS = {
  GET:    "var(--get-color)",
  POST:   "var(--post-color)",
  PUT:    "var(--put-color)",
  PATCH:  "var(--patch-color)",
  DELETE: "var(--delete-color)",
};

function syncMethodSelectColor() {
  const sel = document.getElementById("req-method-select");
  if (!sel) return;
  sel.style.color = METHOD_COLORS[sel.value] || "var(--text-primary)";
}

export function initRequestWorkbench(contextProvider) {
  getAppContext = contextProvider;

  // Colour-code the method select on change
  const methodSel = document.getElementById("req-method-select");
  methodSel.addEventListener("change", syncMethodSelectColor);
  syncMethodSelectColor();

  // Config tabs
  document.querySelectorAll("#req-config-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#req-config-tabs .tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".request-config-pane .tab-body").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // Response tabs
  document.querySelectorAll("#res-tabs .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#res-tabs .tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".response-pane .tab-body").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`res-tab-${btn.dataset.resTab}`).classList.add("active");
    });
  });

  // Add row buttons
  document.getElementById("add-param-btn").addEventListener("click", () => {
    state.params.push({ key: "", value: "", enabled: true });
    renderKvTable("params-tbody", state.params, updateTabCounts);
  });

  document.getElementById("add-header-btn").addEventListener("click", () => {
    state.headers.push({ key: "", value: "", enabled: true });
    renderKvTable("headers-tbody", state.headers, updateTabCounts);
  });

  document.getElementById("add-formdata-btn").addEventListener("click", () => {
    state.formData.push({ key: "", value: "", enabled: true });
    renderKvTable("formdata-tbody", state.formData);
  });

  // Auth selector
  document.getElementById("auth-type-select").addEventListener("change", (e) => {
    state.authType = e.target.value;
    syncAuthUI();
  });

  // Body type pills
  document.querySelectorAll("#body-type-pills .radio-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.bodyType = pill.dataset.bodyType;
      syncBodyUI();
    });
  });

  // Format JSON
  document.getElementById("format-json-btn").addEventListener("click", () => {
    const editor = document.getElementById("body-json-editor");
    const raw = editor.value.trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      editor.value = JSON.stringify(parsed, null, 2);
      hideInlineError();
    } catch {
      showInlineError("Request body contains invalid JSON.");
    }
  });

  // Top action buttons
  document.getElementById("req-new-btn").addEventListener("click", () => resetRequestForm());
  document.getElementById("req-send-btn").addEventListener("click", sendCurrentRequest);
  document.getElementById("req-url-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendCurrentRequest();
  });

  document.getElementById("req-save-btn").addEventListener("click", async () => {
    readFormIntoState();
    if (state.id && state.collectionId) {
      await persistRequest(state.id, state.collectionId, state.name);
    } else {
      openSaveRequestModal();
    }
  });

  document.getElementById("req-save-as-btn").addEventListener("click", () => {
    readFormIntoState();
    openSaveRequestModal();
  });

  document.getElementById("save-request-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("save-req-name").value.trim();
    const collectionId = Number(document.getElementById("save-req-collection").value);
    if (!name || !collectionId) return;
    await persistRequest(state.id, collectionId, name);
    closeModal("save-request-modal");
  });

  resetRequestForm();
}

export function resetRequestForm(collectionId = null, collectionName = "") {
  state.id = null;
  state.collectionId = collectionId;
  state.collectionName = collectionName;
  state.name = "Untitled Request";
  state.method = "GET";
  state.url = "";
  state.params = [{ key: "", value: "", enabled: true }];
  state.headers = [{ key: "", value: "", enabled: true }];
  state.authType = "none";
  state.authConfig = {};
  state.bodyType = "none";
  state.bodyContent = "";
  state.formData = [{ key: "", value: "", enabled: true }];

  writeStateToForm();
  clearResponsePanel();
}

export async function loadSavedRequest(requestId) {
  try {
    const data = await apiFetch(`/api/requests/${requestId}/`);
    loadRequestPayload(data);
    clearResponsePanel();
  } catch (err) {
    showToast(err.message, "error");
  }
}

export function loadRequestPayload(data, asHistory = false) {
  state.id = asHistory ? null : data.id || null;
  state.collectionId = asHistory ? null : data.collection || null;
  state.collectionName = asHistory ? "" : data.collection_name || "";
  state.name = data.name || (asHistory ? `${data.method} ${data.url}` : "Untitled Request");
  state.method = data.method || "GET";
  state.url = data.url || "";
  state.params = Array.isArray(data.query_params) && data.query_params.length
    ? data.query_params.map((p) => ({ ...p }))
    : [{ key: "", value: "", enabled: true }];
  state.headers = Array.isArray(data.headers) && data.headers.length
    ? data.headers.map((h) => ({ ...h }))
    : [{ key: "", value: "", enabled: true }];
  state.authType = data.auth_type || "none";
  state.authConfig = data.auth_config || {};
  state.bodyType = data.body_type || "none";
  state.bodyContent = data.body_content || "";

  if (state.bodyType === "form_data") {
    try {
      const parsed = JSON.parse(state.bodyContent || "[]");
      state.formData = Array.isArray(parsed) && parsed.length
        ? parsed
        : [{ key: "", value: "", enabled: true }];
    } catch {
      state.formData = [{ key: "", value: "", enabled: true }];
    }
  } else {
    state.formData = [{ key: "", value: "", enabled: true }];
  }

  writeStateToForm();
  if (asHistory && (data.status_code || data.error_message)) {
    renderResponse(data);
  }
}

function writeStateToForm() {
  document.getElementById("req-name-input").value = state.name;
  document.getElementById("req-collection-tag").textContent = state.collectionName || "Unsaved";
  document.getElementById("req-method-select").value = state.method;
  syncMethodSelectColor();
  document.getElementById("req-url-input").value = state.url;

  renderKvTable("params-tbody", state.params, updateTabCounts);
  renderKvTable("headers-tbody", state.headers, updateTabCounts);
  renderKvTable("formdata-tbody", state.formData);

  document.getElementById("auth-type-select").value = state.authType;
  document.getElementById("auth-apikey-key").value = state.authConfig.key || "";
  document.getElementById("auth-apikey-value").value = state.authConfig.value || "";
  document.getElementById("auth-apikey-location").value = state.authConfig.location || "header";
  document.getElementById("auth-bearer-token").value = state.authConfig.token || "";
  syncAuthUI();

  document.getElementById("body-json-editor").value =
    state.bodyType === "json" ? state.bodyContent : "";
  syncBodyUI();
  updateTabCounts();
  hideInlineError();
}

function readFormIntoState() {
  state.name = document.getElementById("req-name-input").value.trim() || "Untitled Request";
  state.method = document.getElementById("req-method-select").value;
  state.url = document.getElementById("req-url-input").value.trim();
  state.authType = document.getElementById("auth-type-select").value;

  if (state.authType === "api_key") {
    state.authConfig = {
      key: document.getElementById("auth-apikey-key").value.trim(),
      value: document.getElementById("auth-apikey-value").value.trim(),
      location: document.getElementById("auth-apikey-location").value,
    };
  } else if (state.authType === "bearer") {
    state.authConfig = {
      token: document.getElementById("auth-bearer-token").value.trim(),
    };
  } else {
    state.authConfig = {};
  }

  if (state.bodyType === "json") {
    state.bodyContent = document.getElementById("body-json-editor").value;
  } else if (state.bodyType === "form_data") {
    state.bodyContent = JSON.stringify(
      state.formData.filter((row) => row.key.trim() !== "")
    );
  } else {
    state.bodyContent = "";
  }
}

function renderKvTable(tbodyId, rows, onChange) {
  const tbody = document.getElementById(tbodyId);
  tbody.innerHTML = rows
    .map(
      (row, idx) => `
      <tr>
        <td style="text-align:center;">
          <input type="checkbox" class="kv-check" data-kv-check="${idx}" ${row.enabled !== false ? "checked" : ""} />
        </td>
        <td>
          <input type="text" class="kv-input" data-kv-key="${idx}" value="${escapeHtml(row.key)}" placeholder="Key" />
        </td>
        <td>
          <input type="text" class="kv-input" data-kv-val="${idx}" value="${escapeHtml(row.value)}" placeholder="Value" />
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-ghost btn-sm" data-kv-del="${idx}" title="Remove">✕</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-kv-check]").forEach((el) => {
    el.addEventListener("change", () => {
      rows[Number(el.dataset.kvCheck)].enabled = el.checked;
      if (onChange) onChange();
    });
  });

  tbody.querySelectorAll("[data-kv-key]").forEach((el) => {
    el.addEventListener("input", () => {
      rows[Number(el.dataset.kvKey)].key = el.value;
      if (onChange) onChange();
    });
  });

  tbody.querySelectorAll("[data-kv-val]").forEach((el) => {
    el.addEventListener("input", () => {
      rows[Number(el.dataset.kvVal)].value = el.value;
    });
  });

  tbody.querySelectorAll("[data-kv-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rows.splice(Number(btn.dataset.kvDel), 1);
      if (!rows.length) rows.push({ key: "", value: "", enabled: true });
      renderKvTable(tbodyId, rows, onChange);
      if (onChange) onChange();
    });
  });
}

function updateTabCounts() {
  const pCount = state.params.filter((p) => p.enabled !== false && p.key.trim()).length;
  const hCount = state.headers.filter((h) => h.enabled !== false && h.key.trim()).length;
  document.getElementById("count-params").textContent = pCount ? `(${pCount})` : "";
  document.getElementById("count-headers").textContent = hCount ? `(${hCount})` : "";
}

function syncAuthUI() {
  document.getElementById("auth-api-key-fields").style.display =
    state.authType === "api_key" ? "block" : "none";
  document.getElementById("auth-bearer-fields").style.display =
    state.authType === "bearer" ? "block" : "none";
}

function syncBodyUI() {
  document.querySelectorAll("#body-type-pills .radio-pill").forEach((p) => {
    p.classList.toggle("active", p.dataset.bodyType === state.bodyType);
  });
  document.getElementById("body-none-msg").style.display =
    state.bodyType === "none" ? "block" : "none";
  document.getElementById("body-json-editor").style.display =
    state.bodyType === "json" ? "block" : "none";
  document.getElementById("format-json-btn").style.display =
    state.bodyType === "json" ? "inline-flex" : "none";
  document.getElementById("body-formdata-wrap").style.display =
    state.bodyType === "form_data" ? "block" : "none";
}

function showInlineError(msg) {
  const box = document.getElementById("req-inline-error");
  box.textContent = msg;
  box.style.display = "block";
}

function hideInlineError() {
  document.getElementById("req-inline-error").style.display = "none";
}

export async function sendCurrentRequest() {
  readFormIntoState();
  hideInlineError();

  if (!state.url) {
    showInlineError("Please enter a valid API URL.");
    return;
  }

  if (state.bodyType === "json" && state.bodyContent.trim() && !state.bodyContent.includes("{{")) {
    try {
      JSON.parse(state.bodyContent);
    } catch {
      showInlineError("Request body contains invalid JSON.");
      return;
    }
  }

  const sendBtn = document.getElementById("req-send-btn");
  sendBtn.disabled = true;
  sendBtn.textContent = "Sending...";

  const { workspaceId, environmentId } = getAppContext();
  try {
    const res = await apiFetch("/api/requests/execute/", {
      method: "POST",
      body: JSON.stringify({
        workspace: workspaceId,
        environment_id: environmentId || null,
        method: state.method,
        url: state.url,
        query_params: state.params.filter((p) => p.key.trim() !== ""),
        headers: state.headers.filter((h) => h.key.trim() !== ""),
        auth_type: state.authType,
        auth_config: state.authConfig,
        body_type: state.bodyType,
        body_content: state.bodyContent,
      }),
    });

    renderResponse(res);
    // Update live ticker + notification drawer
    updateStatusTicker(res.status_code, res.status_text, state.method, state.url);
    document.dispatchEvent(new CustomEvent("pocketops:history-changed"));
  } catch (err) {
    showInlineError(err.message);
    // Push failure notification
    updateStatusTicker(null, err.message, state.method, state.url);
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = "Send";
  }
}

function clearResponsePanel() {
  document.getElementById("response-metrics").style.display = "none";
  document.getElementById("res-placeholder").style.display = "flex";
  document.getElementById("res-error-box").style.display = "none";
  document.getElementById("res-body-pre").style.display = "none";
  document.getElementById("res-headers-tbody").innerHTML =
    `<tr><td colspan="2" class="empty-state">No response headers yet.</td></tr>`;
  document.getElementById("count-res-headers").textContent = "";
}

function renderResponse(res) {
  document.getElementById("response-metrics").style.display = "flex";
  document.getElementById("res-placeholder").style.display = "none";

  const badge = document.getElementById("res-status-badge");
  badge.className = `status-badge ${getStatusClass(res.status_code)}`;
  badge.textContent = res.status_code
    ? `${res.status_code} ${res.status_text || ""}`.trim()
    : res.status_text || "ERROR";

  document.getElementById("res-time-val").textContent = `${res.execution_time_ms || 0} ms`;
  document.getElementById("res-size-val").textContent = formatBytes(res.response_size_bytes || 0);

  const errorBox = document.getElementById("res-error-box");
  const bodyPre = document.getElementById("res-body-pre");

  if (res.error_message) {
    errorBox.textContent = `⚠  ${res.error_message}`;
    errorBox.style.display = "block";
    bodyPre.style.display = "none";
  } else {
    errorBox.style.display = "none";
    // For 4xx/5xx, still show body but add a subtle failure indicator
    bodyPre.textContent = res.response_body || "(Empty response body)";
    bodyPre.style.display = "block";
  }

  const headersObj = res.response_headers || {};
  const headerKeys = Object.keys(headersObj);
  document.getElementById("count-res-headers").textContent = headerKeys.length
    ? `(${headerKeys.length})`
    : "";

  const headersTbody = document.getElementById("res-headers-tbody");
  if (!headerKeys.length) {
    headersTbody.innerHTML = `<tr><td colspan="2" class="empty-state">No response headers.</td></tr>`;
  } else {
    headersTbody.innerHTML = headerKeys
      .map(
        (k) => `
        <tr>
          <td class="mono" style="color:var(--text-secondary);">${escapeHtml(k)}</td>
          <td class="mono" style="word-break:break-all;">${escapeHtml(headersObj[k])}</td>
        </tr>`
      )
      .join("");
  }
}

function openSaveRequestModal() {
  const cols = getCollectionsCache();
  if (!cols.length) {
    showToast("Create a collection first before saving a request.", "error");
    return;
  }
  const select = document.getElementById("save-req-collection");
  select.innerHTML = cols
    .map(
      (c) =>
        `<option value="${c.id}" ${c.id === state.collectionId ? "selected" : ""}>${escapeHtml(c.name)}</option>`
    )
    .join("");
  document.getElementById("save-req-name").value = state.name;
  openModal("save-request-modal");
}

async function persistRequest(existingId, collectionId, name) {
  const payload = {
    collection: collectionId,
    name,
    method: state.method,
    url: state.url,
    query_params: state.params.filter((p) => p.key.trim() !== ""),
    headers: state.headers.filter((h) => h.key.trim() !== ""),
    auth_type: state.authType,
    auth_config: state.authConfig,
    body_type: state.bodyType,
    body_content: state.bodyContent,
  };

  try {
    let saved;
    if (existingId) {
      saved = await apiFetch(`/api/requests/${existingId}/`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast("Request saved.", "success");
    } else {
      saved = await apiFetch("/api/requests/", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast("Request created in collection.", "success");
    }
    state.id = saved.id;
    state.collectionId = saved.collection;
    state.collectionName = saved.collection_name;
    state.name = saved.name;
    document.getElementById("req-name-input").value = saved.name;
    document.getElementById("req-collection-tag").textContent = saved.collection_name;
    document.dispatchEvent(new CustomEvent("pocketops:collections-changed"));
  } catch (err) {
    showToast(err.message, "error");
  }
}
