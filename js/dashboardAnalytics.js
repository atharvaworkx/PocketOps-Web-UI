import { apiFetch, escapeHtml, getStatusClass } from "./api.js";

// ─── colour helpers ────────────────────────────────────────────────────────
const METHOD_COLORS = {
  GET:    { stroke: "#4ade80", fill: "rgba(74,222,128,0.18)" },
  POST:   { stroke: "#f0b429", fill: "rgba(240,180,41,0.18)" },
  PUT:    { stroke: "#60a5fa", fill: "rgba(96,165,250,0.18)" },
  PATCH:  { stroke: "#c084fc", fill: "rgba(192,132,252,0.18)" },
  DELETE: { stroke: "#f87171", fill: "rgba(248,113,113,0.18)" },
};

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ─── build a 7-day bucket array from activity entries ─────────────────────
function buildDayBuckets(activity) {
  const buckets = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    buckets.push({
      label: d.toLocaleDateString(undefined, { weekday: "short" }),
      date:  d.toDateString(),
      total: 0, ok: 0, fail: 0,
    });
  }
  (activity || []).forEach((h) => {
    if (!h.executed_at) return;
    const ds = new Date(h.executed_at).toDateString();
    const b  = buckets.find((x) => x.date === ds);
    if (!b) return;
    b.total++;
    if (h.status_code >= 200 && h.status_code < 300) b.ok++;
    else b.fail++;
  });
  return buckets;
}

// ─── animated bar chart ───────────────────────────────────────────────────
function drawBarChart(canvas, buckets) {
  if (!canvas) return;

  // ── empty state: all zeros → show a friendly placeholder illustration ──
  const hasData = buckets.some((b) => b.total > 0);
  if (!hasData) {
    _drawEmptyChart(canvas, buckets);
    return;
  }

  const ctx    = canvas.getContext("2d");
  const dpr    = window.devicePixelRatio || 1;
  const W      = canvas.offsetWidth  || 600;
  const H      = canvas.offsetHeight || 240;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  const PAD    = { top: 24, right: 20, bottom: 44, left: 44 };
  const cW     = W - PAD.left - PAD.right;
  const cH     = H - PAD.top  - PAD.bottom;
  const max    = Math.max(...buckets.map((b) => b.total), 1);
  const textPrimary   = cssVar("--text-primary")   || "#f0ece4";
  const textMuted     = cssVar("--text-muted")     || "#7a736c";
  const borderSubtle  = cssVar("--border-subtle")  || "#1a1a1a";
  const accent        = cssVar("--accent")         || "#c8960c";
  const accentBright  = cssVar("--accent-bright")  || "#f0b429";
  const bgPanel       = cssVar("--bg-panel")       || "#0d0d0d";
  const okColor       = "#4ade80";
  const failColor     = "#f87171";

  const barW   = Math.floor(cW / buckets.length * 0.5);
  const gap    = cW / buckets.length;

  let progress = 0;
  let hoveredIdx = -1;

  function render(prog) {
    ctx.clearRect(0, 0, W, H);

    // grid lines
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = PAD.top + cH - (i / steps) * cH;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(PAD.left + cW, y);
      ctx.strokeStyle = borderSubtle;
      ctx.lineWidth   = 1;
      ctx.stroke();

      const val = Math.round((i / steps) * max);
      ctx.fillStyle = textMuted;
      ctx.font      = `10px Inter, sans-serif`;
      ctx.textAlign = "right";
      ctx.fillText(val, PAD.left - 6, y + 3.5);
    }

    // bars
    buckets.forEach((b, idx) => {
      const cx    = PAD.left + gap * idx + gap / 2;
      const barH  = cH * (b.total / max) * prog;
      const x     = cx - barW / 2;
      const y     = PAD.top + cH - barH;
      const isHov = idx === hoveredIdx;

      // ok portion
      const okH   = barH * (b.total ? b.ok   / b.total : 0);
      const failH = barH * (b.total ? b.fail / b.total : 0);

      // fail (top)
      if (failH > 0) {
        ctx.fillStyle = failColor;
        ctx.globalAlpha = isHov ? 0.95 : 0.7;
        _roundRect(ctx, x, y, barW, failH, [3, 3, 0, 0]);
        ctx.fill();
      }

      // ok (bottom)
      if (okH > 0) {
        ctx.fillStyle = isHov ? accentBright : accent;
        ctx.globalAlpha = isHov ? 1 : 0.85;
        _roundRect(ctx, x, y + failH, barW, okH, failH > 0 ? [0,0,0,0] : [3,3,0,0]);
        ctx.fill();
      }

      // empty bar ghost
      if (b.total === 0) {
        ctx.fillStyle = borderSubtle;
        ctx.globalAlpha = 0.5;
        _roundRect(ctx, x, PAD.top + cH - 3, barW, 3, [2, 2, 0, 0]);
        ctx.fill();
      }

      ctx.globalAlpha = 1;

      // value label above bar
      if (b.total > 0 && prog > 0.7) {
        ctx.fillStyle = isHov ? textPrimary : textMuted;
        ctx.font      = `bold 10px Inter, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(b.total, cx, y - 5);
      }

      // day label
      ctx.fillStyle = isHov ? textPrimary : textMuted;
      ctx.font      = `10px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(b.label, cx, PAD.top + cH + 16);
    });
  }

  function _roundRect(ctx, x, y, w, h, radii) {
    const [tl, tr, br, bl] = radii;
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  // animation
  const start = performance.now();
  const dur   = 700;
  function animate(now) {
    progress = Math.min((now - start) / dur, 1);
    // ease out cubic
    const p = 1 - Math.pow(1 - progress, 3);
    render(p);
    if (progress < 1) requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

  // hover
  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx   = e.clientX - rect.left;
    let found  = -1;
    buckets.forEach((b, idx) => {
      const cx = PAD.left + gap * idx + gap / 2;
      if (Math.abs(mx - cx) < gap / 2) found = idx;
    });
    if (found !== hoveredIdx) {
      hoveredIdx = found;
      render(1);
    }
  });
  canvas.addEventListener("mouseleave", () => {
    hoveredIdx = -1;
    render(1);
  });
}

// ─── donut chart ──────────────────────────────────────────────────────────
function drawDonutChart(canvas, counts) {
  if (!canvas) return;
  const ctx  = canvas.getContext("2d");
  const dpr  = window.devicePixelRatio || 1;
  const SIZE = canvas.offsetWidth || 180;
  canvas.width  = SIZE * dpr;
  canvas.height = SIZE * dpr;
  ctx.scale(dpr, dpr);

  const cx     = SIZE / 2;
  const cy     = SIZE / 2;
  const radius = SIZE * 0.38;
  const inner  = SIZE * 0.23;
  const textPrimary = cssVar("--text-primary")  || "#f0ece4";
  const textMuted   = cssVar("--text-muted")    || "#7a736c";
  const bgPanel     = cssVar("--bg-panel")      || "#0d0d0d";

  const methods = ["GET", "POST", "PUT", "DELETE", "PATCH"];
  const total   = methods.reduce((s, m) => s + (counts[m] || 0), 0);
  if (total === 0) {
    // ghost donut rings
    const ringColors = ["#c8960c22", "#4ade8018", "#60a5fa18", "#f8717118", "#c084fc18"];
    const sweeps     = [0.35, 0.22, 0.18, 0.15, 0.10];
    let angle = -Math.PI / 2;
    sweeps.forEach((s, i) => {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, angle + s * Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = ringColors[i];
      ctx.fill();
      angle += s * Math.PI * 2;
    });
    // inner hole
    ctx.beginPath();
    ctx.arc(cx, cy, inner, 0, Math.PI * 2);
    ctx.fillStyle = cssVar("--bg-panel") || "#0d0d0d";
    ctx.fill();
    // text
    ctx.fillStyle = cssVar("--text-muted") || "#7a736c";
    ctx.font = `bold ${Math.floor(SIZE * 0.08)}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("No data", cx, cy);
    return;
  }

  const slices = methods
    .filter((m) => counts[m] > 0)
    .map((m) => ({ method: m, count: counts[m], color: METHOD_COLORS[m]?.stroke || "#888" }));

  let progress = 0;
  const start  = performance.now();
  const dur    = 700;

  function render(prog) {
    ctx.clearRect(0, 0, SIZE, SIZE);
    let angle = -Math.PI / 2;
    const targetEnd = angle + Math.PI * 2 * prog;

    slices.forEach((s) => {
      const sweep = (s.count / total) * Math.PI * 2;
      const end   = Math.min(angle + sweep, targetEnd);
      if (end <= angle) { angle += sweep; return; }

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, end);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.globalAlpha = 0.85;
      ctx.fill();

      angle += sweep;
    });

    // inner hole
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, inner, 0, Math.PI * 2);
    ctx.fillStyle = bgPanel;
    ctx.fill();

    // center text
    if (prog > 0.8) {
      ctx.fillStyle = textPrimary;
      ctx.font      = `bold ${Math.floor(SIZE * 0.13)}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(total, cx, cy - 6);
      ctx.fillStyle = textMuted;
      ctx.font      = `${Math.floor(SIZE * 0.07)}px Inter, sans-serif`;
      ctx.fillText("total", cx, cy + 10);
    }
  }

  function animate(now) {
    progress = Math.min((now - start) / dur, 1);
    const p  = 1 - Math.pow(1 - progress, 3);
    render(p);
    if (progress < 1) requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}

// ─── empty chart illustration ─────────────────────────────────────────────
function _drawEmptyChart(canvas, buckets) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const W   = canvas.offsetWidth  || 600;
  const H   = canvas.offsetHeight || 240;
  canvas.width  = W * dpr;
  canvas.height = H * dpr;
  ctx.scale(dpr, dpr);

  const PAD       = { top: 24, right: 20, bottom: 44, left: 44 };
  const cW        = W - PAD.left - PAD.right;
  const cH        = H - PAD.top  - PAD.bottom;
  const textMuted = cssVar("--text-muted")    || "#7a736c";
  const border    = cssVar("--border-subtle") || "#1a1a1a";
  const accent    = cssVar("--accent")        || "#c8960c";
  const bgPanel   = cssVar("--bg-panel")      || "#0d0d0d";
  const gap       = cW / buckets.length;
  const barW      = Math.floor(gap * 0.5);

  ctx.clearRect(0, 0, W, H);

  // subtle horizontal grid
  for (let i = 0; i <= 4; i++) {
    const y = PAD.top + cH - (i / 4) * cH;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(PAD.left + cW, y);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = textMuted;
    ctx.font = "10px Inter, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(i, PAD.left - 6, y + 3.5);
  }

  // ghost placeholder bars with a gentle shimmer fill
  buckets.forEach((b, idx) => {
    const cx   = PAD.left + gap * idx + gap / 2;
    const x    = cx - barW / 2;
    // give each ghost bar a different height so it looks like a preview
    const heights = [0.35, 0.55, 0.45, 0.70, 0.30, 0.60, 0.40];
    const frac = heights[idx % heights.length];
    const barH = cH * frac;
    const y    = PAD.top + cH - barH;

    // gradient fill for ghost bar
    const grad = ctx.createLinearGradient(x, y, x, PAD.top + cH);
    grad.addColorStop(0, `${accent}22`);
    grad.addColorStop(1, `${accent}06`);
    ctx.fillStyle = grad;
    ctx.globalAlpha = 1;

    // rounded top
    ctx.beginPath();
    const r = 3;
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + barW - r, y);
    ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
    ctx.lineTo(x + barW, PAD.top + cH);
    ctx.lineTo(x, PAD.top + cH);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();

    // day label
    ctx.fillStyle = textMuted;
    ctx.font = "10px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(b.label, cx, PAD.top + cH + 16);
  });

  // centred "no data" message
  ctx.globalAlpha = 1;
  ctx.fillStyle = textMuted;
  ctx.font = "bold 13px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("No request activity yet", W / 2, H / 2 - 8);
  ctx.font = "11px Inter, sans-serif";
  ctx.fillText("Fire some requests to see your activity chart", W / 2, H / 2 + 12);
}

// ─── main export ──────────────────────────────────────────────────────────
export async function initDashboardAnalytics(workspaceId) {
  if (!workspaceId) return;
  try {
    const data = await apiFetch(`/api/workspaces/${workspaceId}/dashboard/`);
    const activity = data.recent_activity || [];
    const bugs     = data.recent_bugs     || [];

    // ── stat cards ─────────────────────────────────────────────────────────
    _setText("db-stat-collections", data.stats.total_collections);
    _setText("db-stat-requests",    data.stats.total_requests);
    _setText("db-stat-history",     data.stats.total_history);
    _setText("db-stat-bugs",        data.stats.open_bugs);

    // ── bar chart ─────────────────────────────────────────────────────────
    const buckets = buildDayBuckets(activity);
    drawBarChart(document.getElementById("activity-chart"), buckets);

    // ── legend ────────────────────────────────────────────────────────────
    const totalOk   = activity.filter(h => h.status_code >= 200 && h.status_code < 300).length;
    const total4xx  = activity.filter(h => h.status_code >= 400 && h.status_code < 500).length;
    const total5xx  = activity.filter(h => h.status_code >= 500).length;
    _setText("db-legend-ok",    totalOk);
    _setText("db-legend-4xx",   total4xx);
    _setText("db-legend-5xx",   total5xx);
    _setText("db-legend-total", activity.length);

    // ── donut chart ───────────────────────────────────────────────────────
    const methodCounts = {};
    activity.forEach((h) => {
      const m = h.method?.toUpperCase() || "OTHER";
      methodCounts[m] = (methodCounts[m] || 0) + 1;
    });
    drawDonutChart(document.getElementById("method-chart"), methodCounts);

    // donut legend
    const legendEl = document.getElementById("donut-legend");
    if (legendEl) {
      legendEl.innerHTML = Object.entries(methodCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([m, c]) => {
          const col = METHOD_COLORS[m]?.stroke || "#888";
          return `<div class="donut-legend-item">
            <span class="donut-legend-dot" style="background:${col}"></span>
            <span class="donut-legend-method">${escapeHtml(m)}</span>
            <span class="donut-legend-count">${c}</span>
          </div>`;
        }).join("");
    }

    // ── health ────────────────────────────────────────────────────────────
    const ok   = activity.filter(h => h.status_code >= 200 && h.status_code < 300).length;
    const pct  = activity.length ? Math.round((ok / activity.length) * 100) : null;
    const avgMs = activity.length
      ? Math.round(activity.reduce((s, h) => s + (h.execution_time_ms || 0), 0) / activity.length)
      : null;

    const healthPct  = document.getElementById("db-health-pct");
    const healthFill = document.getElementById("db-health-fill");
    const healthOk   = document.getElementById("db-health-ok");
    const healthFail = document.getElementById("db-health-fail");
    const healthAvg  = document.getElementById("db-health-avg");

    if (healthPct) healthPct.textContent = pct !== null ? `${pct}%` : "—";
    if (healthFill) {
      healthFill.style.width = pct !== null ? `${pct}%` : "0%";
      healthFill.className   = "db-health-bar-fill" +
        (pct === null ? "" : pct < 50 ? " error" : pct < 80 ? " warn" : "");
    }
    if (healthOk)   healthOk.textContent   = `${ok} ok`;
    if (healthFail) healthFail.textContent = `${activity.length - ok} failed`;
    if (healthAvg)  healthAvg.textContent  = avgMs !== null ? `${avgMs}ms avg` : "—";

    // ── recent requests ────────────────────────────────────────────────────
    const recentEl = document.getElementById("db-recent-list");
    if (recentEl) {
      if (!activity.length) {
        recentEl.innerHTML = `<div class="empty-state">No requests executed yet.</div>`;
      } else {
        recentEl.innerHTML = activity.slice(0, 6).map((h) => {
          const statusLabel = h.status_code || "ERR";
          const statusCls   = getStatusClass(h.status_code);
          return `<div class="db-recent-row">
            <span class="method-badge method-${escapeHtml(h.method)}">${escapeHtml(h.method)}</span>
            <span class="db-recent-url">${escapeHtml(h.url)}</span>
            <span class="status-badge ${statusCls}">${escapeHtml(String(statusLabel))}</span>
            <span class="db-recent-time">${h.execution_time_ms}ms</span>
          </div>`;
        }).join("");
      }
    }

    // ── bug summary ────────────────────────────────────────────────────────
    const openCount = bugs.filter(b => b.status === "OPEN").length;
    const inProg    = bugs.filter(b => b.status === "IN_PROGRESS").length;
    const resolved  = bugs.filter(b => b.status === "RESOLVED").length;
    _setText("db-bugs-open",     openCount);
    _setText("db-bugs-inprog",   inProg);
    _setText("db-bugs-resolved", resolved);
    _setText("db-bugs-total",    bugs.length || data.stats.open_bugs);

  } catch (err) {
    console.error("Dashboard analytics error:", err);
  }
}

function _setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val ?? "—";
}
