/**
 * Swinglytics - Swing Trade & Partnership Tracker
 * Clean, Robust, High-Performance Dashboard
 * Features: Monthly Filtering, Live CMP, Partnership Split, Strategy & Risk Planning,
 * Zerodha CSV Import, STCG Tax (Per-Trade or FY Net), Firebase Cloud Sync, PWA
 */

const STORAGE_KEY_STATE = "swing_trade_state_v1";
const STORAGE_KEY_VIEW_MODE = "swing_trade_view_mode";
const STORAGE_KEY_THEME = "swing_trade_theme";
const STORAGE_KEY_CLOUD_CONFIG = "swinglytics_cloud_sync_config_v1";
const STORAGE_KEY_DEVICE_ID = "swinglytics_device_id";
const STORAGE_KEY_CORRUPT_BACKUP = "swing_trade_state_v1_corrupt_backup";

const DEFAULT_STRATEGIES = [
  "Breakout",
  "Pullback",
  "EMA Bounce",
  "Support Bounce",
  "Chart Pattern",
  "Positional"
];

const SAMPLE_TRADE_IDS = ["trade_1", "trade_2", "trade_3"];

const DEFAULT_STATE = {
  settings: {
    partner1: { name: "Partner 1", initialCapital: 100000 },
    partner2: { name: "Partner 2", initialCapital: 0 },
    taxRate: 0.20, // 20% STCG
    fyNetStcg: false, // Opt-in: offset losses across FY before STCG
    strategies: [...DEFAULT_STRATEGIES],
    sampleDataDismissed: false,
    isSample: true
  },
  trades: [
    {
      id: "trade_1",
      stock: "CUB",
      qty: 137,
      entryPrice: 230.34,
      exitPrice: 225.00,
      entryDate: "2026-09-10",
      exitDate: "2026-09-18",
      status: "CLOSED",
      p1SharePct: 100,
      p2SharePct: 0
    },
    {
      id: "trade_2",
      stock: "HINDZINC",
      qty: 22,
      entryPrice: 595.20,
      exitPrice: 554.50,
      entryDate: "2026-09-15",
      exitDate: "2026-09-22",
      status: "CLOSED",
      p1SharePct: 100,
      p2SharePct: 0
    },
    {
      id: "trade_3",
      stock: "CUPID",
      qty: 80,
      entryPrice: 312.00,
      exitPrice: 365.00,
      entryDate: "2026-09-20",
      exitDate: "2026-10-02",
      status: "CLOSED",
      p1SharePct: 100,
      p2SharePct: 0
    }
  ]
};

// =================== SAFE STORAGE & SECURITY HELPERS ===================

function safeStorageGet(key, fallback = null) {
  try {
    const val = localStorage.getItem(key);
    return val !== null ? val : fallback;
  } catch (e) {
    console.warn("localStorage read failed:", key, e);
    return fallback;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    console.warn("localStorage write failed:", key, e);
    return false;
  }
}

function escapeHTML(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function createEmptyMap() {
  return Object.create(null);
}

function generateId(prefix = "trade") {
  const rand = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function cloneDefaultState() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

// =================== DATE & FORMATTING HELPERS ===================

function getLocalISODate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const datePart = dateStr.split(/[ T]/)[0];
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const d = parseInt(match[3], 10);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      return dt;
    }
    return null;
  }
  const fallback = new Date(dateStr);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function formatDateIN(dateStr) {
  const dt = parseLocalDate(dateStr);
  if (!dt) return dateStr || "-";
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getTradeYearMonth(trade) {
  const dateStr = (trade.status === "OPEN")
    ? trade.entryDate
    : (trade.exitDate || trade.entryDate);
  if (!dateStr || typeof dateStr !== "string") return null;
  const datePart = dateStr.split(/[ T]/)[0];
  if (/^\d{4}-\d{2}/.test(datePart)) {
    return datePart.slice(0, 7);
  }
  return null;
}

function getTradeFinancialYear(dateStr) {
  const dt = parseLocalDate(dateStr);
  if (!dt) return "UNKNOWN";
  const y = dt.getFullYear();
  const m = dt.getMonth(); // 0=Jan..11=Dec; FY starts April (3)
  const startYear = m >= 3 ? y : y - 1;
  return `FY${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

function formatMonthName(ym) {
  if (!ym || ym === "ALL") return "All Months";
  const [year, month] = ym.split("-");
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  if (!y || !m) return ym;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleString("en-IN", { month: "long", year: "numeric" });
}

function calcHoldingDays(entryDate, exitDate, isOpen) {
  const d1 = parseLocalDate(entryDate);
  if (!d1) return null;
  let d2;
  if (isOpen || !exitDate) {
    const now = new Date();
    d2 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else {
    d2 = parseLocalDate(exitDate);
  }
  if (!d2) return null;
  return Math.max(0, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)));
}

function formatINR(val, decimals = 2) {
  const raw = Number(val);
  if (!Number.isFinite(raw)) return "₹" + (0).toFixed(decimals);
  const threshold = 0.5 * Math.pow(10, -decimals);
  const num = Math.abs(raw) < threshold ? 0 : raw;
  const prefix = num < 0 ? "-₹" : "₹";
  return prefix + Math.abs(num).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatSignedINR(val, decimals = 2) {
  const raw = Number(val);
  if (!Number.isFinite(raw)) return "₹" + (0).toFixed(decimals);
  const threshold = 0.5 * Math.pow(10, -decimals);
  const num = Math.abs(raw) < threshold ? 0 : raw;
  if (num > 0) return "+" + formatINR(num, decimals);
  return formatINR(num, decimals);
}

function formatQty(qty) {
  const num = Number(qty);
  if (!Number.isFinite(num)) return "0";
  return num.toLocaleString("en-IN", { maximumFractionDigits: 4 });
}

function pluralize(count, singular, plural = singular + "s") {
  return count === 1 ? singular : plural;
}

// =================== GLOBAL STATE ===================

let appState = loadState();
let activeFilter = "ALL";
let selectedMonth = "ALL"; // 'ALL' or 'YYYY-MM'
let selectedStrategy = "ALL";
let selectedPartner = "ALL"; // 'ALL' | 'P1' | 'P2'
let sortState = { key: null, dir: "asc" }; // dir: 'asc' | 'desc'
let livePrices = createEmptyMap();
let lastCmpRefreshAt = null;
let isFetchingLivePrices = false;
let growthChartInstance = null;
let stockChartInstance = null;
let pendingDelete = null; // { trade, index, timerId }
let calendarCurrentDate = getInitialCalendarDate();
let currentViewMode = safeStorageGet(STORAGE_KEY_VIEW_MODE) || (window.innerWidth < 1024 ? "cards" : "table");

// =================== STATE NORMALIZATION & PERSISTENCE ===================

function normalizePartner(raw, fallbackName, fallbackCapital) {
  const obj = (raw && typeof raw === "object") ? raw : {};
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : fallbackName;
  const cap = Number(obj.initialCapital);
  return {
    name,
    initialCapital: Number.isFinite(cap) && cap >= 0 ? cap : fallbackCapital
  };
}

function normalizeTrade(raw) {
  if (!raw || typeof raw !== "object") return null;
  const stock = String(raw.stock || "").trim().toUpperCase();
  const qty = Number(raw.qty);
  const entryPrice = Number(raw.entryPrice);
  if (!stock || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(entryPrice) || entryPrice <= 0) {
    return null;
  }

  const status = raw.status === "OPEN" ? "OPEN" : "CLOSED";
  const p1Raw = raw.p1SharePct != null ? Number(raw.p1SharePct) : 100;
  const p1SharePct = Number.isFinite(p1Raw) ? Math.min(100, Math.max(0, p1Raw)) : 100;
  const p2Raw = raw.p2SharePct != null ? Number(raw.p2SharePct) : (100 - p1SharePct);
  const p2SharePct = Number.isFinite(p2Raw) ? Math.min(100, Math.max(0, p2Raw)) : (100 - p1SharePct);
  const exitPriceRaw = Number(raw.exitPrice);
  const slRaw = Number(raw.stopLoss);
  const tgtRaw = Number(raw.targetPrice);

  return {
    ...raw,
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : generateId("trade"),
    stock,
    qty,
    entryPrice,
    exitPrice: status === "OPEN" ? 0 : (Number.isFinite(exitPriceRaw) && exitPriceRaw >= 0 ? exitPriceRaw : 0),
    entryDate: typeof raw.entryDate === "string" ? raw.entryDate.split(/[ T]/)[0] : "",
    exitDate: status === "OPEN" ? "" : (typeof raw.exitDate === "string" ? raw.exitDate.split(/[ T]/)[0] : ""),
    status,
    strategy: typeof raw.strategy === "string" ? raw.strategy.trim() : "",
    stopLoss: Number.isFinite(slRaw) && slRaw >= 0 ? slRaw : 0,
    targetPrice: Number.isFinite(tgtRaw) && tgtRaw >= 0 ? tgtRaw : 0,
    mistakeTag: typeof raw.mistakeTag === "string" ? raw.mistakeTag : "",
    chartUrl: typeof raw.chartUrl === "string" ? raw.chartUrl.trim() : "",
    p1SharePct,
    p2SharePct
  };
}

function normalizeState(parsed, { isNewDefault = false } = {}) {
  const srcSettings = (parsed && parsed.settings && typeof parsed.settings === "object") ? parsed.settings : {};
  const rawTax = srcSettings.taxRate != null ? Number(srcSettings.taxRate) : 0.20;
  const taxRate = Number.isFinite(rawTax) && rawTax >= 0 && rawTax <= 1 ? rawTax : 0.20;

  const rawStrategies = Array.isArray(srcSettings.strategies) ? srcSettings.strategies : DEFAULT_STRATEGIES;
  const seenStrat = new Set();
  const strategies = [];
  rawStrategies.forEach(s => {
    const clean = typeof s === "string" ? s.trim() : "";
    if (clean && !seenStrat.has(clean.toLowerCase())) {
      seenStrat.add(clean.toLowerCase());
      strategies.push(clean);
    }
  });

  const rawTrades = (parsed && Array.isArray(parsed.trades)) ? parsed.trades : [];
  const seenIds = new Set();
  const trades = [];
  rawTrades.forEach(item => {
    const normalized = normalizeTrade(item);
    if (!normalized) return;
    if (seenIds.has(normalized.id)) {
      normalized.id = generateId("trade");
    }
    seenIds.add(normalized.id);
    trades.push(normalized);
  });

  return {
    settings: {
      partner1: normalizePartner(srcSettings.partner1, "Partner 1", isNewDefault ? 100000 : 0),
      partner2: normalizePartner(srcSettings.partner2, "Partner 2", 0),
      taxRate,
      fyNetStcg: Boolean(srcSettings.fyNetStcg),
      strategies,
      sampleDataDismissed: Boolean(srcSettings.sampleDataDismissed),
      isSample: Boolean(srcSettings.isSample)
    },
    trades
  };
}

function isSamplePortfolio(state) {
  if (!state || !state.settings || state.settings.sampleDataDismissed) return false;
  if (state.settings.isSample) return true;
  if (state.trades.length !== SAMPLE_TRADE_IDS.length) return false;
  return state.trades.every(t => SAMPLE_TRADE_IDS.includes(t.id));
}

function loadState() {
  const raw = safeStorageGet(STORAGE_KEY_STATE);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.trades)) {
        return normalizeState(parsed);
      }
    } catch (e) {
      console.error("Failed to parse localStorage state; backing up raw data:", e);
      safeStorageSet(STORAGE_KEY_CORRUPT_BACKUP, raw);
      setTimeout(() => {
        showToast("Saved data was corrupted and backed up. Loaded sample data.", "warning", { duration: 7000 });
      }, 150);
    }
  }
  return cloneDefaultState();
}

function saveState(skipCloudPush = false) {
  const ok = safeStorageSet(STORAGE_KEY_STATE, JSON.stringify(appState));
  if (!ok) {
    showToast("Could not save to browser storage (quota or privacy mode).", "error", { duration: 6000 });
  }
  renderAll();
  if (!skipCloudPush && typeof pushStateToCloud === "function") {
    pushStateToCloud();
  }
}

function getInitialCalendarDate() {
  const months = new Set();
  appState.trades.forEach(t => {
    if (t.status === "CLOSED" || !t.status) {
      const ym = getTradeYearMonth(t);
      if (ym) months.add(ym);
    }
  });
  const sorted = Array.from(months).sort().reverse();
  if (sorted.length > 0) {
    const [y, m] = sorted[0].split("-").map(Number);
    if (y && m) return new Date(y, m - 1, 1);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

// =================== TOAST & IN-APP DIALOGS ===================

function ensureToastContainer() {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.setAttribute("aria-live", "polite");
    container.className = "fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none";
    document.body.appendChild(container);
  }
  return container;
}

function showToast(message, type = "info", options = {}) {
  const container = ensureToastContainer();
  const duration = options.duration != null ? options.duration : 3800;

  const palette = {
    success: "bg-emerald-600 text-white border-emerald-500 dark:bg-emerald-950/95 dark:text-emerald-200 dark:border-emerald-700",
    error: "bg-rose-600 text-white border-rose-500 dark:bg-rose-950/95 dark:text-rose-200 dark:border-rose-700",
    warning: "bg-amber-500 text-slate-950 border-amber-400 dark:bg-amber-950/95 dark:text-amber-200 dark:border-amber-700",
    info: "bg-slate-800 text-white border-slate-700 dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700"
  };

  const toast = document.createElement("div");
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  toast.className = `pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border shadow-xl text-xs font-medium transition-all duration-200 ${palette[type] || palette.info}`;

  const textSpan = document.createElement("span");
  textSpan.className = "flex-1 leading-snug";
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  const dismiss = () => {
    clearTimeout(timer);
    toast.classList.add("opacity-0", "translate-y-1");
    setTimeout(() => toast.remove(), 180);
  };

  if (options.actionLabel && typeof options.onAction === "function") {
    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 font-bold text-[11px] shrink-0 transition cursor-pointer";
    actionBtn.textContent = options.actionLabel;
    actionBtn.addEventListener("click", () => {
      dismiss();
      options.onAction();
    });
    toast.appendChild(actionBtn);
  }

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.className = "opacity-75 hover:opacity-100 text-sm leading-none px-1 shrink-0 cursor-pointer";
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", dismiss);
  toast.appendChild(closeBtn);

  container.appendChild(toast);
  while (container.children.length > 3) {
    const oldest = container.firstElementChild;
    if (!oldest) break;
    oldest.remove();
  }
  const timer = setTimeout(dismiss, duration);
  return { dismiss };
}

function showDialog({ title, message, confirmText = "Confirm", cancelText = "Cancel", danger = false, prompt = false, defaultValue = "", placeholder = "", inputType = "text" }) {
  return new Promise(resolve => {
    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.className = "fixed inset-0 bg-black/60 dark:bg-black/75 backdrop-blur-sm z-[95] flex items-center justify-center p-4";

    const card = document.createElement("div");
    card.className = "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden";

    const body = document.createElement("div");
    body.className = "p-5 space-y-3";

    const h = document.createElement("h3");
    h.className = "font-bold text-slate-900 dark:text-white text-sm sm:text-base";
    h.textContent = title;
    body.appendChild(h);

    const p = document.createElement("p");
    p.className = "text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line";
    p.textContent = message;
    body.appendChild(p);

    let inputEl = null;
    if (prompt) {
      inputEl = document.createElement("input");
      inputEl.type = inputType;
      inputEl.value = defaultValue;
      inputEl.placeholder = placeholder;
      if (inputType === "number") {
        inputEl.step = "any";
        inputEl.min = "1";
      }
      inputEl.className = "w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500";
      body.appendChild(inputEl);
    }

    const footer = document.createElement("div");
    footer.className = "px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2";

    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-semibold transition";
    btnCancel.textContent = cancelText;

    const btnConfirm = document.createElement("button");
    btnConfirm.type = "button";
    btnConfirm.className = danger
      ? "px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition"
      : "px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition";
    btnConfirm.textContent = confirmText;

    footer.appendChild(btnCancel);
    footer.appendChild(btnConfirm);
    card.appendChild(body);
    card.appendChild(footer);
    overlay.appendChild(card);

    const prevFocus = document.activeElement;
    const finish = (result) => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      if (prevFocus && typeof prevFocus.focus === "function") prevFocus.focus();
      resolve(result);
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        finish(prompt ? null : false);
      } else if (e.key === "Enter" && prompt && document.activeElement === inputEl) {
        e.preventDefault();
        e.stopPropagation();
        finish(inputEl.value);
      }
    };

    btnCancel.addEventListener("click", () => finish(prompt ? null : false));
    btnConfirm.addEventListener("click", () => finish(prompt ? inputEl.value : true));
    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) finish(prompt ? null : false);
    });
    document.addEventListener("keydown", onKey, true);

    document.body.appendChild(overlay);
    setTimeout(() => (inputEl || btnConfirm).focus(), 10);
  });
}

function showConfirmDialog(opts) {
  return showDialog({ ...opts, prompt: false });
}

function showPromptDialog(opts) {
  return showDialog({ ...opts, prompt: true });
}

// =================== MODAL ACCESSIBILITY MANAGER ===================

const modalStack = [];
const modalPrevFocus = new WeakMap();

function getFocusableElements(container) {
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(el => el.offsetParent !== null);
}

function openModalElement(modalEl, initialFocusEl = null) {
  if (!modalEl) return;
  closeMonthDropdown();
  closeDataMenu();
  if (!modalStack.includes(modalEl)) {
    modalPrevFocus.set(modalEl, document.activeElement);
    modalStack.push(modalEl);
  }
  modalEl.classList.remove("hidden");
  if (typeof lucide !== "undefined") lucide.createIcons();
  setTimeout(() => {
    const target = initialFocusEl || getFocusableElements(modalEl)[0];
    if (target && typeof target.focus === "function") target.focus();
  }, 20);
}

function closeModalElement(modalEl) {
  if (!modalEl || modalEl.classList.contains("hidden")) return;
  modalEl.classList.add("hidden");
  const idx = modalStack.indexOf(modalEl);
  if (idx !== -1) modalStack.splice(idx, 1);
  const prev = modalPrevFocus.get(modalEl);
  modalPrevFocus.delete(modalEl);
  if (prev && typeof prev.focus === "function" && document.contains(prev)) {
    prev.focus();
  }
}

function closeTopModal() {
  if (modalStack.length === 0) return false;
  const top = modalStack[modalStack.length - 1];
  closeModalElement(top);
  return true;
}

function wireModalBackdropAndTrap() {
  const modalIds = ["tradeModal", "capitalModal", "strategyModal", "cloudSyncModal", "quickCloseModal", "dayTradesModal", "helpModal"];
  modalIds.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("mousedown", (e) => {
      if (e.target === el) closeModalElement(el);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (closeTopModal()) {
        e.preventDefault();
        return;
      }
      closeMonthDropdown();
      closeDataMenu();
      return;
    }

    if (e.key === "Tab" && modalStack.length > 0) {
      const top = modalStack[modalStack.length - 1];
      const focusable = getFocusableElements(top);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
}

// =================== CALCULATIONS ===================

function getTaxRate() {
  const raw = appState?.settings?.taxRate;
  if (raw === null || raw === undefined || raw === "") return 0.20;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 && num <= 1 ? num : 0.20;
}

// Zerodha Kite Swing / Delivery Charges Calculator
function calculateZerodhaCharges(buyValue, sellValue) {
  const buy = Number(buyValue);
  const sell = Number(sellValue);
  if (!Number.isFinite(buy) || buy <= 0) return 0;

  // Don't fabricate a sell value when sellValue <= 0
  if (!Number.isFinite(sell) || sell <= 0) {
    const buyStt = buy * 0.001;
    const buyExch = buy * 0.0000297;
    const buySebi = buy * 0.000001;
    const stampDuty = buy * 0.00015;
    const buyGst = 0.18 * (buyExch + buySebi);
    return Math.round((buyStt + buyExch + buySebi + stampDuty + buyGst) * 100) / 100;
  }

  const turnover = buy + sell;

  // 1. Brokerage: ₹0 for Equity Delivery (Swing)
  const brokerage = 0;

  // 2. STT: 0.1% on Buy + 0.1% on Sell
  const stt = turnover * 0.001;

  // 3. Exchange Transaction Charges (NSE): 0.00297% of turnover
  const exchTxn = turnover * 0.0000297;

  // 4. SEBI Turnover Charges: ₹10 / crore (0.0001% of turnover)
  const sebi = turnover * 0.000001;

  // 5. Stamp Duty: 0.015% on Buy turnover
  const stampDuty = buy * 0.00015;

  // 6. DP Charges: ₹13 + 18% GST = ₹15.34 per scrip on sell
  const dpCharges = 15.34;

  // 7. GST: 18% on (Brokerage + Exchange Txn Charges + SEBI Fees)
  const gst = 0.18 * (brokerage + exchTxn + sebi);

  const totalCharges = stt + exchTxn + sebi + stampDuty + dpCharges + gst;
  return Math.round(totalCharges * 100) / 100;
}

/**
 * Computes STCG tax allocation per trade ID using a Map.
 * - Default mode (fyNetStcg = false): per-trade positive gross P&L × taxRate.
 * - Opt-in FY Net mode (fyNetStcg = true): offset realized losses against gains
 *   within each Indian Financial Year (Apr-Mar), then allocate FY tax across winning trades.
 */
function buildTaxAllocationMap(trades = appState.trades) {
  const taxMap = new Map();
  const taxRate = getTaxRate();
  const useFyNet = Boolean(appState?.settings?.fyNetStcg);

  if (!useFyNet) {
    trades.forEach(t => {
      if (t.status === "OPEN") {
        taxMap.set(t.id, 0);
        return;
      }
      const exitP = Number(t.exitPrice) || 0;
      if (exitP <= 0) {
        taxMap.set(t.id, 0);
        return;
      }
      const gross = (Number(t.qty) * exitP) - (Number(t.qty) * Number(t.entryPrice));
      taxMap.set(t.id, gross > 0 ? gross * taxRate : 0);
    });
    return taxMap;
  }

  // Group closed trades by Indian Financial Year
  const fyGroups = new Map();
  trades.forEach(t => {
    if (t.status === "OPEN") {
      taxMap.set(t.id, 0);
      return;
    }
    const exitP = Number(t.exitPrice) || 0;
    if (exitP <= 0) {
      taxMap.set(t.id, 0);
      return;
    }
    const fy = getTradeFinancialYear(t.exitDate || t.entryDate);
    if (!fyGroups.has(fy)) fyGroups.set(fy, []);
    const gross = (Number(t.qty) * exitP) - (Number(t.qty) * Number(t.entryPrice));
    fyGroups.get(fy).push({ id: t.id, gross });
  });

  fyGroups.forEach(group => {
    const netGross = group.reduce((sum, item) => sum + item.gross, 0);
    const totalWinningGross = group.reduce((sum, item) => sum + (item.gross > 0 ? item.gross : 0), 0);
    const fyTax = netGross > 0 ? netGross * taxRate : 0;

    group.forEach(item => {
      if (fyTax > 0 && item.gross > 0 && totalWinningGross > 0) {
        taxMap.set(item.id, fyTax * (item.gross / totalWinningGross));
      } else {
        taxMap.set(item.id, 0);
      }
    });
  });

  return taxMap;
}

function calculateTradeMetrics(trade, taxMap = null) {
  const qty = Number(trade.qty) || 0;
  const entryPrice = Number(trade.entryPrice) || 0;
  const invested = qty * entryPrice;
  const isOpen = trade.status === "OPEN";

  let effectiveExitPrice = 0;
  let isLivePrice = false;
  let isMissingExit = false;

  if (isOpen) {
    const liveObj = livePrices[String(trade.stock || "").trim().toUpperCase()];
    if (liveObj && Number.isFinite(liveObj.price) && liveObj.price > 0) {
      effectiveExitPrice = liveObj.price;
      isLivePrice = true;
    } else {
      effectiveExitPrice = entryPrice;
    }
  } else {
    const storedExit = Number(trade.exitPrice);
    if (Number.isFinite(storedExit) && storedExit > 0) {
      effectiveExitPrice = storedExit;
    } else {
      effectiveExitPrice = 0;
      isMissingExit = true;
    }
  }

  const exitValue = isMissingExit ? 0 : qty * effectiveExitPrice;
  const grossPnL = isMissingExit ? 0 : (exitValue - invested);
  const pnlPercent = (!isMissingExit && invested > 0) ? (grossPnL / invested) * 100 : 0;

  let tax = 0;
  if (!isOpen && !isMissingExit) {
    if (taxMap && taxMap.has(trade.id)) {
      tax = taxMap.get(trade.id);
    } else if (appState?.settings?.fyNetStcg) {
      tax = buildTaxAllocationMap(appState.trades).get(trade.id) || 0;
    } else {
      tax = grossPnL > 0 ? grossPnL * getTaxRate() : 0;
    }
  }

  const charges = (isOpen || isMissingExit) ? 0 : calculateZerodhaCharges(invested, exitValue);
  const netPnL = isMissingExit ? 0 : (grossPnL - tax - charges);
  const netPnlPercent = (!isMissingExit && invested > 0) ? (netPnL / invested) * 100 : 0;

  const p1Pct = (trade.p1SharePct != null && Number.isFinite(Number(trade.p1SharePct)))
    ? Number(trade.p1SharePct)
    : 100;
  const p2Pct = (trade.p2SharePct != null && Number.isFinite(Number(trade.p2SharePct)))
    ? Number(trade.p2SharePct)
    : (100 - p1Pct);

  const p1Ratio = p1Pct / 100;
  const p2Ratio = p2Pct / 100;

  return {
    invested,
    effectiveExitPrice,
    isLivePrice,
    isMissingExit,
    isOpen,
    exitValue,
    grossPnL,
    pnlPercent,
    tax,
    charges,
    netPnL,
    netPnlPercent,
    p1SharePct: p1Pct,
    p2SharePct: p2Pct,
    p1Share: netPnL * p1Ratio,
    p2Share: netPnL * p2Ratio
  };
}

function compareClosedChronologically(a, b) {
  const da = (a.exitDate || a.entryDate || "").trim();
  const db = (b.exitDate || b.entryDate || "").trim();
  if (!da && db) return 1;
  if (da && !db) return -1;
  const cmp = da.localeCompare(db);
  if (cmp !== 0) return cmp;
  const ea = (a.entryDate || "").trim();
  const eb = (b.entryDate || "").trim();
  const entryCmp = ea.localeCompare(eb);
  if (entryCmp !== 0) return entryCmp;
  return String(a.id || "").localeCompare(String(b.id || ""));
}

function calculateSummary() {
  const taxMap = buildTaxAllocationMap(appState.trades);
  const allClosedTrades = appState.trades.filter(t => t.status !== "OPEN");
  const allOpenTrades = appState.trades.filter(t => t.status === "OPEN");

  // All-time capital & open position metrics (invariant under month filter)
  const p1Initial = Number(appState.settings.partner1.initialCapital) || 0;
  const p2Initial = Number(appState.settings.partner2.initialCapital) || 0;

  let allTimeP1Net = 0;
  let allTimeP2Net = 0;
  let priorMonthsNet = 0;

  allClosedTrades.forEach(t => {
    const m = calculateTradeMetrics(t, taxMap);
    allTimeP1Net += m.p1Share;
    allTimeP2Net += m.p2Share;
    if (selectedMonth !== "ALL") {
      const ym = getTradeYearMonth(t);
      if (ym && ym < selectedMonth) priorMonthsNet += m.netPnL;
    }
  });

  let openInvested = 0;
  allOpenTrades.forEach(t => {
    openInvested += (Number(t.qty) || 0) * (Number(t.entryPrice) || 0);
  });

  const p1Current = p1Initial + allTimeP1Net;
  const p2Current = p2Initial + allTimeP2Net;
  const totalCurrentCapital = p1Current + p2Current;

  // Month-scoped realized KPIs
  const closedTrades = selectedMonth === "ALL"
    ? allClosedTrades
    : allClosedTrades.filter(t => getTradeYearMonth(t) === selectedMonth);

  let totalTrades = closedTrades.length;
  let winningTrades = 0;
  let losingTrades = 0;
  let flatTrades = 0;
  let totalNetWin = 0;
  let totalNetLoss = 0;
  let totalInvested = 0;
  let totalGrossPnL = 0;
  let totalTax = 0;
  let totalCharges = 0;
  let totalNetPnL = 0;
  let p1TotalProfitShare = 0;
  let p1TotalLossShare = 0;
  let p2TotalProfitShare = 0;
  let p2TotalLossShare = 0;
  let totalWinHoldingDays = 0;
  let totalLossHoldingDays = 0;

  const sortedClosed = [...closedTrades].sort(compareClosedChronologically);

  let bestWinStreak = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  let currentStreak = "0W";

  const baseCapital = p1Initial + p2Initial + priorMonthsNet;
  let runningCapital = baseCapital;
  let peakCapital = baseCapital;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;

  let bestTrade = null;
  let worstTrade = null;

  sortedClosed.forEach(t => {
    const m = calculateTradeMetrics(t, taxMap);
    totalInvested += m.invested;
    totalGrossPnL += m.grossPnL;
    totalTax += m.tax;
    totalCharges += m.charges;
    totalNetPnL += m.netPnL;

    const days = calcHoldingDays(t.entryDate, t.exitDate, false);

    // Unified Net P&L basis for win/loss, partner shares, streaks, holding days
    if (m.netPnL > 0) {
      winningTrades++;
      totalNetWin += m.netPnL;
      p1TotalProfitShare += m.p1Share;
      p2TotalProfitShare += m.p2Share;
      if (days !== null) totalWinHoldingDays += days;

      curWinStreak++;
      curLossStreak = 0;
      if (curWinStreak > bestWinStreak) bestWinStreak = curWinStreak;
      currentStreak = `${curWinStreak}W`;
    } else if (m.netPnL < 0) {
      losingTrades++;
      totalNetLoss += Math.abs(m.netPnL);
      p1TotalLossShare += Math.abs(m.p1Share);
      p2TotalLossShare += Math.abs(m.p2Share);
      if (days !== null) totalLossHoldingDays += days;

      curLossStreak++;
      curWinStreak = 0;
      currentStreak = `${curLossStreak}L`;
    } else {
      flatTrades++;
    }

    // Peak & Drawdown against running peak capital
    runningCapital += m.netPnL;
    if (runningCapital > peakCapital) {
      peakCapital = runningCapital;
    }
    const dd = peakCapital - runningCapital;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
    }
    if (peakCapital > 0) {
      const ddPct = (dd / peakCapital) * 100;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    }

    if (!bestTrade || m.netPnL > bestTrade.netPnL) {
      bestTrade = { stock: t.stock, netPnL: m.netPnL };
    }
    if (!worstTrade || m.netPnL < worstTrade.netPnL) {
      worstTrade = { stock: t.stock, netPnL: m.netPnL };
    }
  });

  const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const profitFactor = totalNetLoss > 0 ? (totalNetWin / totalNetLoss) : (totalNetWin > 0 ? Infinity : 0);
  const avgWin = winningTrades > 0 ? (totalNetWin / winningTrades) : 0;
  const avgLoss = losingTrades > 0 ? (totalNetLoss / losingTrades) : 0;

  const p1NetShare = p1TotalProfitShare - p1TotalLossShare;
  const p2NetShare = p2TotalProfitShare - p2TotalLossShare;

  const avgHoldingWins = winningTrades > 0 ? (totalWinHoldingDays / winningTrades).toFixed(1) : "0";
  const avgHoldingLoss = losingTrades > 0 ? (totalLossHoldingDays / losingTrades).toFixed(1) : "0";

  return {
    taxMap,
    totalTrades,
    winningTrades,
    losingTrades,
    flatTrades,
    openCount: allOpenTrades.length,
    openInvested,
    winRate,
    totalInvested,
    totalGrossPnL,
    totalTax,
    totalCharges,
    totalNetPnL,
    profitFactor,
    avgWin,
    avgLoss,
    p1Initial,
    p2Initial,
    p1Current,
    p2Current,
    allTimeP1Net,
    allTimeP2Net,
    p1NetShare,
    p2NetShare,
    totalCurrentCapital,
    p1TotalProfitShare,
    p1TotalLossShare,
    p2TotalProfitShare,
    p2TotalLossShare,
    bestWinStreak,
    currentStreak,
    maxDrawdown,
    mddPercent: maxDrawdownPct.toFixed(1),
    avgHoldingWins,
    avgHoldingLoss,
    bestTrade,
    worstTrade
  };
}

// =================== UI RENDERERS ===================

function renderAll() {
  renderSampleBannerAndEmptyState();
  populateMonthDropdown();
  populateFilterDropdowns();
  updateTaxLabels();
  const summary = calculateSummary();
  renderKPIs(summary);
  renderPartnerCards(summary);
  renderTable(summary);
  renderCharts(summary.taxMap);
  renderTradingCalendar(summary.taxMap);
  updateCmpLastUpdatedUI();
  updateCloudDisconnectVisibility();
  applyViewMode();
  if (typeof lucide !== "undefined") lucide.createIcons();
}

function renderSampleBannerAndEmptyState() {
  const banner = document.getElementById("sampleDataBanner");
  if (banner) {
    banner.classList.toggle("hidden", !isSamplePortfolio(appState));
  }
  const emptyCard = document.getElementById("emptyStateCard");
  if (emptyCard) {
    emptyCard.classList.toggle("hidden", appState.trades.length > 0);
  }
}

function updateTaxLabels() {
  const ratePct = Number((getTaxRate() * 100).toFixed(2));
  const suffix = appState?.settings?.fyNetStcg ? " (FY)" : "";
  const thTax = document.querySelector('th[data-sort="tax"]');
  if (thTax) {
    thTax.textContent = `Tax @${ratePct}%${suffix}`;
  }
}

function populateMonthDropdown() {
  const select = document.getElementById("monthFilterSelect");
  const label = document.getElementById("monthDropdownLabel");
  const menu = document.getElementById("monthDropdownMenu");

  const monthSet = new Set();
  appState.trades.forEach(t => {
    const ym = getTradeYearMonth(t);
    if (ym) monthSet.add(ym);
  });

  // Never leave selectedMonth pointing at a deleted/nonexistent month
  if (selectedMonth !== "ALL" && !monthSet.has(selectedMonth)) {
    selectedMonth = "ALL";
  }

  const sortedMonths = Array.from(monthSet).sort().reverse();

  if (label) {
    label.textContent = selectedMonth === "ALL" ? "All Months" : formatMonthName(selectedMonth);
  }

  if (select) {
    select.innerHTML = `<option value="ALL">All Months</option>`;
    sortedMonths.forEach(ym => {
      const opt = document.createElement("option");
      opt.value = ym;
      opt.textContent = formatMonthName(ym);
      if (ym === selectedMonth) opt.selected = true;
      select.appendChild(opt);
    });
  }

  if (menu) {
    const options = [
      { value: "ALL", label: "All Months" },
      ...sortedMonths.map(ym => ({ value: ym, label: formatMonthName(ym) }))
    ];

    menu.innerHTML = options.map(opt => {
      const isSelected = opt.value === selectedMonth;
      return `
        <button type="button" data-value="${escapeHTML(opt.value)}" class="month-option-btn w-full text-left px-3 py-2 text-xs sm:text-sm rounded-lg flex items-center justify-between transition-colors ${
          isSelected
            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold"
            : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60"
        }">
          <span>${escapeHTML(opt.label)}</span>
          ${isSelected ? '<i data-lucide="check" class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"></i>' : ""}
        </button>
      `;
    }).join("");
  }
}

function populateFilterDropdowns() {
  const stratSelect = document.getElementById("filterStrategySelect");
  if (stratSelect) {
    const stratSet = new Set(appState.settings.strategies || []);
    appState.trades.forEach(t => {
      if (t.strategy) stratSet.add(t.strategy);
    });
    const sorted = Array.from(stratSet).sort((a, b) => a.localeCompare(b));
    if (selectedStrategy !== "ALL" && !stratSet.has(selectedStrategy)) {
      selectedStrategy = "ALL";
    }
    stratSelect.innerHTML = "";
    const allOpt = document.createElement("option");
    allOpt.value = "ALL";
    allOpt.textContent = "All Strategies";
    stratSelect.appendChild(allOpt);
    sorted.forEach(s => {
      const opt = document.createElement("option");
      opt.value = s;
      opt.textContent = s;
      if (s === selectedStrategy) opt.selected = true;
      stratSelect.appendChild(opt);
    });
  }

  const partnerSelect = document.getElementById("filterPartnerSelect");
  if (partnerSelect) {
    const p1Name = appState.settings.partner1.name;
    const p2Name = appState.settings.partner2.name;
    partnerSelect.innerHTML = "";
    [
      { value: "ALL", label: "All Partners" },
      { value: "P1", label: p1Name },
      { value: "P2", label: p2Name },
      { value: "SHARED", label: "Shared Split" }
    ].forEach(item => {
      const opt = document.createElement("option");
      opt.value = item.value;
      opt.textContent = item.label;
      if (item.value === selectedPartner) opt.selected = true;
      partnerSelect.appendChild(opt);
    });
  }
}

function toggleMonthDropdown() {
  const menu = document.getElementById("monthDropdownMenu");
  const chevron = document.getElementById("monthDropdownChevron");
  const btn = document.getElementById("monthDropdownBtn");
  if (!menu) return;
  closeDataMenu();
  const isHidden = menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !isHidden);
  if (chevron) chevron.classList.toggle("rotate-180", isHidden);
  if (btn) btn.setAttribute("aria-expanded", String(isHidden));
}

function closeMonthDropdown() {
  const menu = document.getElementById("monthDropdownMenu");
  const chevron = document.getElementById("monthDropdownChevron");
  const btn = document.getElementById("monthDropdownBtn");
  if (menu && !menu.classList.contains("hidden")) {
    menu.classList.add("hidden");
    if (chevron) chevron.classList.remove("rotate-180");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }
}

function closeDataMenu() {
  const dd = document.getElementById("dataMenuDropdown");
  const btn = document.getElementById("btnDataMenu");
  if (dd && !dd.classList.contains("hidden")) {
    dd.classList.add("hidden");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function renderKPIs(s) {
  setText("kpiTotalCapital", formatINR(s.totalCurrentCapital));
  setText("kpiInvestedCapital", formatINR(s.totalInvested));

  // Optional open deployed / cash info if element exists
  setText("kpiOpenDeployed", formatINR(s.openInvested));

  // Pre-tax P&L after charges (matches updated "P&L After Charges (Pre-Tax)" label)
  const grossCard = document.getElementById("kpiGrossPnLCard");
  const afterCharges = s.totalGrossPnL - s.totalCharges;
  if (grossCard) {
    grossCard.textContent = formatSignedINR(afterCharges);
    grossCard.className = `text-lg sm:text-xl font-bold mono ${afterCharges >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }

  setText("kpiChargesPaid", formatINR(s.totalCharges));

  const netElem = document.getElementById("kpiNetPnL");
  if (netElem) {
    netElem.textContent = formatSignedINR(s.totalNetPnL);
    netElem.className = `text-lg sm:text-xl font-bold mono ${s.totalNetPnL >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }

  setText("kpiTaxPaid", formatINR(s.totalTax));
  setText("kpiWinRate", `${s.winRate.toFixed(1)}%`);
  setText("kpiTradeCounts", `(${s.winningTrades}W / ${s.losingTrades}L${s.flatTrades > 0 ? ` / ${s.flatTrades}F` : ""})`);
  setText("kpiTotalTrades", String(s.totalTrades));

  setText("kpiProfitFactor", !Number.isFinite(s.profitFactor) ? "∞" : s.profitFactor.toFixed(2));
  setText("kpiAvgWin", formatINR(s.avgWin, 0));
  setText("kpiAvgLoss", formatINR(s.avgLoss, 0));

  const bestStreak = s.bestWinStreak || 0;
  setText("streakBestWin", `${bestStreak} ${pluralize(bestStreak, "Trade")}`);
  setText("streakCurrent", `Current: ${s.currentStreak || "0W"} streak`);

  setText("mddAmount", formatINR(s.maxDrawdown || 0));
  const mddPctVal = Number(s.mddPercent || 0);
  setText("mddPercent", `${mddPctVal > 0 ? "-" : ""}${Math.abs(mddPctVal).toFixed(1)}% from peak`);

  const holdWinElem = document.getElementById("holdingAvgWins");
  if (holdWinElem) {
    holdWinElem.innerHTML = `${escapeHTML(s.avgHoldingWins || 0)}d <span class="text-xs font-normal text-slate-500 dark:text-slate-400">(Wins)</span>`;
  }
  setText("holdingAvgLoss", `Losses: ${s.avgHoldingLoss || 0}d avg`);

  const bestEl = document.getElementById("bestTradeText");
  if (bestEl) {
    bestEl.textContent = "";
    if (s.bestTrade) {
      bestEl.appendChild(document.createTextNode(`${s.bestTrade.stock} `));
      const amt = document.createElement("span");
      amt.className = "whitespace-nowrap";
      amt.textContent = `(${formatSignedINR(s.bestTrade.netPnL, 0)})`;
      bestEl.appendChild(amt);
    } else {
      bestEl.textContent = "-";
    }
  }
  const worstEl = document.getElementById("worstTradeText");
  if (worstEl) {
    worstEl.textContent = "";
    if (s.worstTrade) {
      worstEl.appendChild(document.createTextNode(`Worst: ${s.worstTrade.stock} `));
      const amt = document.createElement("span");
      amt.className = "whitespace-nowrap";
      amt.textContent = `(${formatSignedINR(s.worstTrade.netPnL, 0)})`;
      worstEl.appendChild(amt);
    } else {
      worstEl.textContent = "Worst: -";
    }
  }
}

function renderPartnerCards(s) {
  const p1 = appState.settings.partner1;
  const p2 = appState.settings.partner2;

  setText("partner1NameDisplay", p1.name);
  setText("partner2NameDisplay", p2.name);

  setText("thP1ShareHeader", `${p1.name} Share`);
  setText("thP2ShareHeader", `${p2.name} Share`);

  let p1SharePct = 0;
  let p2SharePct = 0;
  if (s.totalCurrentCapital > 0) {
    p1SharePct = Math.round((s.p1Current / s.totalCurrentCapital) * 100);
    p2SharePct = 100 - p1SharePct;
  } else {
    const initSum = (p1.initialCapital || 0) + (p2.initialCapital || 0);
    if (initSum > 0) {
      p1SharePct = Math.round(((p1.initialCapital || 0) / initSum) * 100);
      p2SharePct = 100 - p1SharePct;
    }
  }

  setText("partner1SharePercent", `${p1SharePct}% Capital Share`);
  setText("partner2SharePercent", `${p2SharePct}% Capital Share`);

  setText("p1CurrentCap", formatINR(s.p1Current));
  const p1ProfitEl = document.getElementById("p1ProfitShare");
  if (p1ProfitEl) {
    p1ProfitEl.textContent = formatSignedINR(s.p1NetShare);
    p1ProfitEl.className = `text-xs sm:text-sm md:text-base font-bold mono mt-0.5 truncate ${s.p1NetShare >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }
  setText("p1LossShare", formatINR(s.p1TotalLossShare));

  setText("p2CurrentCap", formatINR(s.p2Current));
  const p2ProfitEl = document.getElementById("p2ProfitShare");
  if (p2ProfitEl) {
    p2ProfitEl.textContent = formatSignedINR(s.p2NetShare);
    p2ProfitEl.className = `text-xs sm:text-sm md:text-base font-bold mono mt-0.5 truncate ${s.p2NetShare >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }
  setText("p2LossShare", formatINR(s.p2TotalLossShare));

  // Partner 2 status badge: show muted "Not Active" when P2 has no capital or P&L
  const p2Badge = document.getElementById("partner2StatusBadge")
    || document.getElementById("partner2NameDisplay")?.closest(".flex.items-center.justify-between")?.querySelector(":scope > span");
  if (p2Badge) {
    const p2Active = (p2.initialCapital || 0) > 0 || s.allTimeP2Net !== 0 || s.p2NetShare !== 0;
    p2Badge.textContent = p2Active ? "Active" : "Not Active";
    p2Badge.className = p2Active
      ? "text-[11px] sm:text-xs px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200 font-mono border border-slate-200 dark:border-slate-600 shrink-0"
      : "text-[11px] sm:text-xs px-2.5 py-0.5 sm:py-1 rounded-full bg-slate-100/70 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-mono border border-slate-200 dark:border-slate-700 shrink-0";
  }

  setText("p1LabelModal", p1.name);
  setText("p2LabelModal", p2.name);
}

function getFilteredSortedTrades(taxMap) {
  const searchInput = document.getElementById("searchTradeInput");
  const searchKeyword = (searchInput?.value || "").trim().toUpperCase();

  const btnClearSearch = document.getElementById("btnClearSearch");
  if (btnClearSearch) {
    btnClearSearch.classList.toggle("hidden", !searchKeyword);
  }

  let items = appState.trades.filter(t => {
    if (selectedMonth !== "ALL" && getTradeYearMonth(t) !== selectedMonth) {
      return false;
    }
    if (selectedStrategy !== "ALL" && (t.strategy || "") !== selectedStrategy) {
      return false;
    }
    if (selectedPartner === "P1" && !(Number(t.p1SharePct) > 0)) {
      return false;
    }
    if (selectedPartner === "P2" && !(Number(t.p2SharePct) > 0)) {
      return false;
    }
    if (selectedPartner === "SHARED" && !(Number(t.p1SharePct) > 0 && Number(t.p2SharePct) > 0)) {
      return false;
    }
    if (searchKeyword) {
      const hay = [t.stock, t.strategy, t.mistakeTag, t.notes]
        .filter(Boolean)
        .join(" ")
        .toUpperCase();
      if (!hay.includes(searchKeyword)) return false;
    }
    const m = calculateTradeMetrics(t, taxMap);
    if (activeFilter === "OPEN") return t.status === "OPEN";
    if (activeFilter === "PROFIT") return t.status !== "OPEN" && m.netPnL > 0;
    if (activeFilter === "LOSS") return t.status !== "OPEN" && m.netPnL < 0;
    return true;
  }).map(t => ({ trade: t, metrics: calculateTradeMetrics(t, taxMap) }));

  if (sortState.key) {
    const dir = sortState.dir === "desc" ? -1 : 1;
    items.sort((a, b) => {
      const ta = a.trade, tb = b.trade;
      const ma = a.metrics, mb = b.metrics;
      let va, vb;
      switch (sortState.key) {
        case "stock": va = ta.stock; vb = tb.stock; break;
        case "date":
        case "entryDate": va = ta.entryDate || ""; vb = tb.entryDate || ""; break;
        case "exitDate": va = ta.exitDate || ""; vb = tb.exitDate || ""; break;
        case "qty": va = Number(ta.qty) || 0; vb = Number(tb.qty) || 0; break;
        case "entry":
        case "entryPrice": va = Number(ta.entryPrice) || 0; vb = Number(tb.entryPrice) || 0; break;
        case "exit":
        case "exitPrice": va = ma.effectiveExitPrice; vb = mb.effectiveExitPrice; break;
        case "invested": va = ma.invested; vb = mb.invested; break;
        case "gross":
        case "grossPnL": va = ma.grossPnL; vb = mb.grossPnL; break;
        case "tax": va = ma.tax; vb = mb.tax; break;
        case "charges": va = ma.charges; vb = mb.charges; break;
        case "net":
        case "netPnL": va = ma.netPnL; vb = mb.netPnL; break;
        case "split":
        case "p1SharePct": va = ma.p1SharePct; vb = mb.p1SharePct; break;
        case "p1Share": va = ma.p1Share; vb = mb.p1Share; break;
        case "p2Share": va = ma.p2Share; vb = mb.p2Share; break;
        case "status": va = ta.status || "CLOSED"; vb = tb.status || "CLOSED"; break;
        default: va = 0; vb = 0;
      }
      if (typeof va === "string" || typeof vb === "string") {
        return String(va).localeCompare(String(vb)) * dir;
      }
      return (va - vb) * dir;
    });
  }

  return items;
}

function getStatusBadgeHTML(t, m) {
  if (t.status === "OPEN") {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
      <span class="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400"></span> OPEN
    </span>`;
  }
  if (m.isMissingExit) {
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/30">No Exit</span>`;
  }
  if (m.netPnL > 0) {
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">Profit</span>`;
  }
  if (m.netPnL < 0) {
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25">Loss</span>`;
  }
  return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/25">Flat</span>`;
}

function renderSortIndicators() {
  document.querySelectorAll("th[data-sort]").forEach(th => {
    const key = th.getAttribute("data-sort");
    const isActive = sortState.key === key;
    th.setAttribute("aria-sort", isActive ? (sortState.dir === "asc" ? "ascending" : "descending") : "none");
    th.classList.toggle("text-emerald-600", isActive);
    th.classList.toggle("dark:text-emerald-400", isActive);
    let icon = th.querySelector(".sort-indicator");
    if (!icon) {
      icon = document.createElement("span");
      icon.className = "sort-indicator ml-1 text-[10px] opacity-60";
      th.appendChild(icon);
    }
    icon.textContent = isActive ? (sortState.dir === "asc" ? "▲" : "▼") : "";
  });
}

function renderTable(s) {
  const tbody = document.getElementById("tradeTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  setText("openCountBadge", String(s.openCount || 0));

  const taxMap = s.taxMap || buildTaxAllocationMap(appState.trades);
  const filteredItems = getFilteredSortedTrades(taxMap);
  setText("badgeTradeCount", String(filteredItems.length));
  renderSortIndicators();

  let totalQty = 0;
  let totalInvested = 0;
  let totalGross = 0;
  let totalTax = 0;
  let totalCharges = 0;
  let totalNet = 0;
  let totalP1Share = 0;
  let totalP2Share = 0;

  if (filteredItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="14" class="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
          ${appState.trades.length === 0 ? "No trades logged yet." : "No trades match the current filters."}
        </td>
      </tr>
    `;
  } else {
    const rowsHtml = filteredItems.map(({ trade: t, metrics: m }) => {
      totalQty += Number(t.qty) || 0;
      totalInvested += m.invested;
      totalGross += m.grossPnL;
      totalTax += m.tax;
      totalCharges += m.charges;
      totalNet += m.netPnL;
      totalP1Share += m.p1Share;
      totalP2Share += m.p2Share;

      const statusBadge = getStatusBadgeHTML(t, m);
      const safeId = escapeHTML(t.id);
      const safeStock = escapeHTML(t.stock);
      const safeStrategy = t.strategy ? escapeHTML(t.strategy) : "";
      const safeMistake = t.mistakeTag ? escapeHTML(t.mistakeTag) : "";
      const safeChartUrl = sanitizeHttpUrl(t.chartUrl);

      let exitPriceDisplay = "";
      if (t.status === "OPEN") {
        if (m.isLivePrice) {
          exitPriceDisplay = `
            <div class="text-emerald-600 dark:text-emerald-400 font-bold">${formatINR(m.effectiveExitPrice)}</div>
            <span class="text-[9px] px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold uppercase">Live CMP</span>
          `;
        } else {
          exitPriceDisplay = `
            <div class="text-amber-600 dark:text-amber-400 font-semibold">${formatINR(m.effectiveExitPrice)}</div>
            <span class="text-[9px] px-1 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-semibold uppercase">Fallback (Entry)</span>
          `;
        }
      } else if (m.isMissingExit) {
        exitPriceDisplay = `<div class="text-slate-500 dark:text-slate-400 italic">Missing</div>`;
      } else {
        exitPriceDisplay = `<div class="text-slate-700 dark:text-slate-300">${formatINR(t.exitPrice)}</div>`;
      }

      const days = calcHoldingDays(t.entryDate, t.exitDate, t.status === "OPEN");
      const holdingDaysBadge = days !== null
        ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 font-mono text-[9px] font-semibold" title="Holding Period: ${days} ${pluralize(days, "day")}">${days}d</span>`
        : "";

      const grossClass = m.grossPnL > 0
        ? "text-emerald-600 dark:text-emerald-400"
        : (m.grossPnL < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-400");
      const netClass = m.netPnL > 0
        ? "text-emerald-600 dark:text-emerald-400"
        : (m.netPnL < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-600 dark:text-slate-400");

      const entryDateFmt = t.entryDate ? escapeHTML(formatDateIN(t.entryDate)) : "-";
      const exitDateFmt = t.status === "OPEN" ? "Holding" : (t.exitDate ? escapeHTML(formatDateIN(t.exitDate)) : "-");
      const dateText = `<span class="whitespace-nowrap">${entryDateFmt}</span> &rarr; <span class="whitespace-nowrap">${exitDateFmt}</span>`;

      return `
        <tr data-trade-id="${safeId}" class="trade-row cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition group">
          <td class="sticky-col-left px-2.5 py-2.5 bg-white dark:bg-[#0f172a] group-hover:bg-slate-50 dark:group-hover:bg-slate-800/90 z-10">
            <div class="font-bold text-slate-900 dark:text-white tracking-wide flex items-center gap-1.5 flex-wrap">
              <span>${safeStock}</span>
              ${safeStrategy ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/25 font-medium">${safeStrategy}</span>` : ""}
              ${safeMistake ? `<span class="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-medium">${safeMistake}</span>` : ""}
            </div>
            <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span class="whitespace-nowrap">${dateText}</span>
              ${holdingDaysBadge}
              ${safeChartUrl ? `<a href="${escapeHTML(safeChartUrl)}" target="_blank" rel="noopener noreferrer" class="text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-0.5" title="Open Chart Link">Chart</a>` : ""}
            </div>
          </td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-medium whitespace-nowrap text-slate-700 dark:text-slate-300">${formatQty(t.qty)}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono whitespace-nowrap text-slate-700 dark:text-slate-300">${formatINR(t.entryPrice)}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono whitespace-nowrap">${exitPriceDisplay}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-medium whitespace-nowrap text-slate-800 dark:text-slate-200">${formatINR(m.invested)}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-semibold whitespace-nowrap ${grossClass}">
            ${formatSignedINR(m.grossPnL)}
            <span class="text-[10px] block opacity-80">${m.pnlPercent >= 0 ? "+" : ""}${m.pnlPercent.toFixed(2)}%</span>
          </td>
          <td class="px-2 py-2.5 text-[11px] text-right mono whitespace-nowrap text-amber-600 dark:text-amber-400">${t.status === "OPEN" || m.isMissingExit ? "-" : formatINR(m.tax)}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono whitespace-nowrap text-amber-600 dark:text-amber-400">${t.status === "OPEN" || m.isMissingExit ? "-" : formatINR(m.charges)}</td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-bold whitespace-nowrap ${netClass}">
            ${formatSignedINR(m.netPnL)}
            ${t.status === "OPEN" ? '<span class="text-[9px] font-normal block text-slate-500 dark:text-slate-400">(Unrealized)</span>' : ""}
          </td>
          <td class="px-2 py-2.5 text-center text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <span class="text-blue-600 dark:text-blue-400 font-semibold">${m.p1SharePct}%</span> / <span class="text-purple-600 dark:text-purple-400 font-semibold">${m.p2SharePct}%</span>
          </td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-medium whitespace-nowrap ${m.p1Share >= 0 ? "text-blue-600 dark:text-blue-400" : "text-rose-600 dark:text-rose-400"}">
            ${formatSignedINR(m.p1Share)}
          </td>
          <td class="px-2 py-2.5 text-[11px] text-right mono font-medium whitespace-nowrap ${m.p2Share >= 0 ? "text-purple-600 dark:text-purple-400" : "text-rose-600 dark:text-rose-400"}">
            ${formatSignedINR(m.p2Share)}
          </td>
          <td class="px-2 py-2.5 text-center whitespace-nowrap">
            ${statusBadge}
          </td>
          <td class="sticky-col-right no-print px-2.5 py-2.5 text-right bg-white dark:bg-[#0f172a] group-hover:bg-slate-50 dark:group-hover:bg-slate-800/90 z-10 whitespace-nowrap">
            <div class="flex items-center justify-end gap-1.5">
              ${t.status === "OPEN" ? `
                <button type="button" data-action="close" data-id="${safeId}" class="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] transition shadow-sm whitespace-nowrap" title="Square Off Position">
                  Square Off
                </button>
              ` : `
                <button type="button" data-action="reopen" data-id="${safeId}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition" title="Reopen Trade" aria-label="Reopen ${safeStock}">
                  <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                </button>
              `}
              <button type="button" data-action="edit" data-id="${safeId}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition" title="Edit ${safeStock}" aria-label="Edit ${safeStock}">
                <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
              </button>
              <button type="button" data-action="delete" data-id="${safeId}" class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition" title="Delete ${safeStock}" aria-label="Delete ${safeStock}">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
    tbody.innerHTML = rowsHtml;
  }

  // Footer Totals (explicitly reflecting filtered rows)
  setText("tfootTotalQty", formatQty(totalQty));
  setText("tfootTotalInvested", formatINR(totalInvested));

  const gElem = document.getElementById("tfootGrossPnL");
  if (gElem) {
    gElem.textContent = formatSignedINR(totalGross);
    gElem.className = `px-2 py-2.5 text-[11px] text-right mono font-bold whitespace-nowrap ${totalGross >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }

  setText("tfootTax", formatINR(totalTax));
  setText("tfootCharges", formatINR(totalCharges));

  const nElem = document.getElementById("tfootNetPnL");
  if (nElem) {
    nElem.textContent = formatSignedINR(totalNet);
    nElem.className = `px-2 py-2.5 text-[11px] text-right mono font-bold whitespace-nowrap ${totalNet >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }

  setText("tfootP1Share", formatSignedINR(totalP1Share));
  setText("tfootP2Share", formatSignedINR(totalP2Share));

  renderTradeCards(filteredItems);
}

// =================== RESPONSIVE TRADE CARDS ===================

function renderTradeCards(filteredItems) {
  const container = document.getElementById("tradeCardsContainer");
  if (!container) return;

  if (filteredItems.length === 0) {
    container.innerHTML = `
      <div class="col-span-full p-8 text-center text-slate-500 dark:text-slate-400 text-xs">
        ${appState.trades.length === 0 ? "No trades logged yet." : "No trades found matching current filter."}
      </div>
    `;
    return;
  }

  const p1Name = escapeHTML(appState.settings.partner1.name);
  const p2Name = escapeHTML(appState.settings.partner2.name);

  container.innerHTML = filteredItems.map(({ trade: t, metrics: m }) => {
    const isOpen = t.status === "OPEN";
    const statusPill = getStatusBadgeHTML(t, m);
    const safeId = escapeHTML(t.id);
    const safeStock = escapeHTML(t.stock);
    const safeStrategy = t.strategy ? escapeHTML(t.strategy) : "";
    const safeMistake = t.mistakeTag ? escapeHTML(t.mistakeTag) : "";
    const safeChartUrl = sanitizeHttpUrl(t.chartUrl);

    const days = calcHoldingDays(t.entryDate, t.exitDate, isOpen);
    const holdingDaysText = days !== null ? `${days}d holding` : "";

    let rrText = "";
    if (t.stopLoss > 0 && t.targetPrice > 0 && t.entryPrice > 0) {
      if (t.stopLoss < t.entryPrice && t.targetPrice > t.entryPrice) {
        const rr = (t.targetPrice - t.entryPrice) / (t.entryPrice - t.stopLoss);
        rrText = `R:R 1:${rr.toFixed(2)}`;
      } else {
        rrText = "R:R Invalid";
      }
    }

    const bannerTone = m.netPnL > 0
      ? "bg-emerald-500/10 border-emerald-500/25"
      : (m.netPnL < 0 ? "bg-rose-500/10 border-rose-500/25" : "bg-slate-500/10 border-slate-500/25");
    const bannerText = m.netPnL > 0
      ? "text-emerald-700 dark:text-emerald-400"
      : (m.netPnL < 0 ? "text-rose-700 dark:text-rose-400" : "text-slate-700 dark:text-slate-300");

    return `
      <div data-trade-id="${safeId}" class="trade-card cursor-pointer bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 hover:border-emerald-500/50 rounded-2xl p-4 shadow-sm dark:shadow-none flex flex-col justify-between transition-all group">
        <div>
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="flex items-center gap-2 min-w-0 flex-wrap">
              <span class="text-base font-extrabold text-slate-900 dark:text-white tracking-wide truncate">${safeStock}</span>
              ${statusPill}
            </div>
            ${holdingDaysText ? `<span class="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">${escapeHTML(holdingDaysText)}</span>` : ""}
          </div>

          <div class="flex items-center gap-1.5 flex-wrap mb-3">
            ${safeStrategy ? `<span class="text-[10px] px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/25 font-semibold">${safeStrategy}</span>` : ""}
            ${safeMistake ? `<span class="text-[10px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold">${safeMistake}</span>` : ""}
            ${rrText ? `<span class="text-[10px] px-2 py-0.5 rounded-md ${rrText === "R:R Invalid" ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25" : "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/25"} border font-mono font-semibold">${escapeHTML(rrText)}</span>` : ""}
          </div>

          <div class="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700/60 text-xs mb-3">
            <div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-medium">Entry Price</div>
              <div class="font-bold mono text-slate-800 dark:text-slate-200 mt-0.5">${formatINR(t.entryPrice)}</div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">${formatQty(t.qty)} shares (${formatINR(m.invested, 0)})</div>
            </div>
            <div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-medium">${isOpen ? (m.isLivePrice ? "Live CMP" : "Fallback (Entry)") : "Exit Price"}</div>
              <div class="font-bold mono ${isOpen && m.isLivePrice ? "text-emerald-600 dark:text-emerald-400" : "text-slate-800 dark:text-slate-200"} mt-0.5">
                ${m.isMissingExit ? "Missing" : formatINR(m.effectiveExitPrice)}
              </div>
              <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">${isOpen ? (m.isLivePrice ? "Current market" : "No live quote") : (t.exitDate ? escapeHTML(formatDateIN(t.exitDate)) : "-")}</div>
            </div>
          </div>

          <div class="p-3 rounded-xl ${bannerTone} border flex items-center justify-between gap-2 mb-3">
            <div>
              <div class="text-[10px] ${bannerText} font-semibold uppercase">
                ${isOpen ? "Unrealized P&L" : "Net Realized P&L"}
              </div>
              <div class="text-base font-extrabold mono ${bannerText} mt-0.5">
                ${formatSignedINR(m.netPnL)}
              </div>
            </div>
            <div class="text-right">
              <span class="text-xs font-bold mono px-2 py-0.5 rounded-full ${m.netPnlPercent >= 0 ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/20 text-rose-700 dark:text-rose-300"}">
                ${m.netPnlPercent >= 0 ? "+" : ""}${m.netPnlPercent.toFixed(2)}%
              </span>
              ${!isOpen && (m.charges > 0 || m.tax > 0) ? `
                <div class="text-[10px] text-slate-500 dark:text-slate-400 mt-1 font-mono">Tax+Charges: ${formatINR(m.tax + m.charges, 0)}</div>
              ` : ""}
            </div>
          </div>

          <div class="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2 mb-4 font-mono">
            <span class="truncate">${p1Name}: <strong class="${m.p1Share >= 0 ? "text-blue-600 dark:text-blue-400" : "text-rose-600 dark:text-rose-400"}">${formatSignedINR(m.p1Share, 0)}</strong> (${m.p1SharePct}%)</span>
            <span class="truncate">${p2Name}: <strong class="${m.p2Share >= 0 ? "text-purple-600 dark:text-purple-400" : "text-rose-600 dark:text-rose-400"}">${formatSignedINR(m.p2Share, 0)}</strong> (${m.p2SharePct}%)</span>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/60 text-xs">
          <div class="flex items-center gap-1.5">
            ${safeChartUrl ? `
              <a href="${escapeHTML(safeChartUrl)}" target="_blank" rel="noopener noreferrer" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition" title="Chart Link" aria-label="Open chart for ${safeStock}">
                <i data-lucide="image" class="w-3.5 h-3.5"></i>
              </a>
            ` : ""}
            <button type="button" data-action="edit" data-id="${safeId}" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition" title="Edit Trade" aria-label="Edit ${safeStock}">
              <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="delete" data-id="${safeId}" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-700/70 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition" title="Delete Trade" aria-label="Delete ${safeStock}">
              <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            </button>
          </div>

          ${isOpen ? `
            <button type="button" data-action="close" data-id="${safeId}" class="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1 shadow-sm transition active:scale-95">
              <i data-lucide="check" class="w-3.5 h-3.5"></i> Square Off
            </button>
          ` : `
            <button type="button" data-action="reopen" data-id="${safeId}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-700/70 hover:bg-amber-500/15 text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 font-semibold text-[11px] flex items-center gap-1 transition" title="Reopen Trade">
              <i data-lucide="rotate-ccw" class="w-3 h-3"></i> Reopen
            </button>
          `}
        </div>
      </div>
    `;
  }).join("");
}

// =================== CHARTS ===================

function renderCharts(taxMap = null) {
  const closedTrades = appState.trades
    .filter(t => t.status !== "OPEN")
    .filter(t => selectedMonth === "ALL" || getTradeYearMonth(t) === selectedMonth)
    .sort(compareClosedChronologically);

  const equityEmpty = document.getElementById("equityChartEmpty");
  const stockEmpty = document.getElementById("stockChartEmpty");
  const hasData = closedTrades.length > 0;
  if (equityEmpty) equityEmpty.classList.toggle("hidden", hasData);
  if (stockEmpty) stockEmpty.classList.toggle("hidden", hasData);

  if (typeof Chart === "undefined") {
    return;
  }

  const resolvedTaxMap = taxMap || buildTaxAllocationMap(appState.trades);
  const isDark = document.documentElement.classList.contains("dark");
  const tickColor = isDark ? "#94a3b8" : "#475569";
  const gridColor = isDark ? "rgba(51, 65, 85, 0.3)" : "rgba(203, 213, 225, 0.7)";
  const tooltipBg = isDark ? "#0f172a" : "#ffffff";
  const tooltipBorder = isDark ? "#334155" : "#e2e8f0";
  const tooltipTitle = isDark ? "#94a3b8" : "#475569";

  // 1. Cumulative Net P&L Growth Chart (chronological)
  const growthCanvas = document.getElementById("growthChart");
  if (growthCanvas) {
    const growthCtx = growthCanvas.getContext("2d");
    let runningPnL = 0;
    const growthLabels = ["Start"];
    const growthData = [0];

    closedTrades.forEach(t => {
      const m = calculateTradeMetrics(t, resolvedTaxMap);
      runningPnL += m.netPnL;
      growthLabels.push(t.stock);
      growthData.push(Number(runningPnL.toFixed(2)));
    });

    if (growthChartInstance) growthChartInstance.destroy();

    growthChartInstance = new Chart(growthCtx, {
      type: "line",
      data: {
        labels: growthLabels,
        datasets: [{
          label: "Cumulative Net P&L (₹)",
          data: growthData,
          borderColor: "#10b981",
          backgroundColor: "rgba(16, 185, 129, 0.1)",
          borderWidth: 2.5,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: "#10b981",
          pointRadius: 4,
          pointHoverRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipBg,
            titleColor: tooltipTitle,
            bodyColor: isDark ? "#34d399" : "#047857",
            borderColor: tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label: (ctx) => ` Net P&L: ${formatSignedINR(ctx.parsed.y)}`
            }
          }
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { color: tickColor, font: { size: 10 } }
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { size: 10 },
              callback: (v) => formatINR(v, 0)
            }
          }
        }
      }
    });
  }

  // 2. Stock-wise Net P&L Bar Chart (aggregated per symbol)
  const stockCanvas = document.getElementById("stockChart");
  if (stockCanvas) {
    const stockCtx = stockCanvas.getContext("2d");
    const bySymbol = new Map();

    closedTrades.forEach(t => {
      const m = calculateTradeMetrics(t, resolvedTaxMap);
      bySymbol.set(t.stock, (bySymbol.get(t.stock) || 0) + m.netPnL);
    });

    const stockLabels = Array.from(bySymbol.keys());
    const stockValues = Array.from(bySymbol.values()).map(v => Number(v.toFixed(2)));
    const stockColors = stockValues.map(v => v >= 0 ? "#10b981" : "#f43f5e");

    if (stockChartInstance) stockChartInstance.destroy();

    stockChartInstance = new Chart(stockCtx, {
      type: "bar",
      data: {
        labels: stockLabels,
        datasets: [{
          label: "Net P&L (₹)",
          data: stockValues,
          backgroundColor: stockColors,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: tooltipBg,
            titleColor: tooltipTitle,
            bodyColor: isDark ? "#ffffff" : "#0f172a",
            borderColor: tooltipBorder,
            borderWidth: 1,
            callbacks: {
              label: (ctx) => ` Net P&L: ${formatSignedINR(ctx.parsed.y)}`
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: tickColor, font: { size: 10 } }
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: { size: 10 },
              callback: (v) => formatINR(v, 0)
            }
          }
        }
      }
    });
  }
}

// =================== TRADING CALENDAR & HEATMAP ===================

function renderTradingCalendar(taxMap = null) {
  const label = document.getElementById("calendarMonthLabel");
  const grid = document.getElementById("calendarDaysGrid");
  const winDaysElem = document.getElementById("calWinDays");
  const lossDaysElem = document.getElementById("calLossDays");
  const monthNetElem = document.getElementById("calMonthNet");

  if (!grid) return;

  const resolvedTaxMap = taxMap || buildTaxAllocationMap(appState.trades);
  const year = calendarCurrentDate.getFullYear();
  const month = calendarCurrentDate.getMonth();

  if (label) {
    label.textContent = calendarCurrentDate.toLocaleString("en-IN", { month: "long", year: "numeric" });
  }

  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const targetYM = `${year}-${String(month + 1).padStart(2, "0")}`;
  const dayTradesMap = createEmptyMap();

  let winDays = 0;
  let lossDays = 0;
  let monthNet = 0;

  appState.trades.forEach(t => {
    if (t.status !== "OPEN") {
      const exitD = (t.exitDate || t.entryDate || "").split(/[ T]/)[0];
      if (exitD && exitD.startsWith(targetYM)) {
        if (!dayTradesMap[exitD]) dayTradesMap[exitD] = [];
        dayTradesMap[exitD].push(t);
      }
    }
  });

  Object.keys(dayTradesMap).forEach(d => {
    let dayNet = 0;
    dayTradesMap[d].forEach(t => {
      dayNet += calculateTradeMetrics(t, resolvedTaxMap).netPnL;
    });
    monthNet += dayNet;
    if (dayNet > 0) winDays++;
    else if (dayNet < 0) lossDays++;
  });

  if (winDaysElem) winDaysElem.textContent = String(winDays);
  if (lossDaysElem) lossDaysElem.textContent = String(lossDays);
  if (monthNetElem) {
    monthNetElem.textContent = formatSignedINR(monthNet);
    monthNetElem.className = `font-bold font-mono ${monthNet > 0 ? "text-emerald-600 dark:text-emerald-400" : (monthNet < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-700 dark:text-slate-300")}`;
  }

  grid.innerHTML = "";

  for (let i = 0; i < firstDayIndex; i++) {
    const empty = document.createElement("div");
    empty.className = "h-10 sm:h-11 rounded-lg bg-slate-50/20 dark:bg-slate-900/20 border border-transparent";
    grid.appendChild(empty);
  }

  const todayStr = getLocalISODate(new Date());

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayTrades = dayTradesMap[dateStr] || [];
    const isToday = dateStr === todayStr;

    let dayNet = 0;
    dayTrades.forEach(t => {
      dayNet += calculateTradeMetrics(t, resolvedTaxMap).netPnL;
    });

    const hasTrades = dayTrades.length > 0;
    let bgClass = "bg-slate-50/60 dark:bg-slate-800/30 border-slate-200/60 dark:border-slate-800/80 text-slate-600 dark:text-slate-400";
    let pnlClass = "text-slate-600 dark:text-slate-400";

    if (hasTrades) {
      if (dayNet > 0) {
        bgClass = "bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer shadow-sm active:scale-95";
        pnlClass = "text-emerald-700 dark:text-emerald-400";
      } else if (dayNet < 0) {
        bgClass = "bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer shadow-sm active:scale-95";
        pnlClass = "text-rose-700 dark:text-rose-400";
      } else {
        bgClass = "bg-slate-200/70 dark:bg-slate-700/50 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shadow-sm active:scale-95";
      }
    }

    const cell = document.createElement(hasTrades ? "button" : "div");
    if (hasTrades) cell.type = "button";
    cell.className = `h-10 sm:h-11 p-1 sm:p-1.5 rounded-lg border flex flex-col justify-between text-left transition-all ${bgClass} ${isToday ? "ring-2 ring-emerald-500" : ""}`;

    cell.innerHTML = `
      <div class="flex items-center justify-between w-full leading-none">
        <span class="text-[10px] sm:text-[11px] font-bold ${isToday ? "text-emerald-600 dark:text-emerald-400 underline" : (hasTrades ? "text-slate-900 dark:text-white font-extrabold" : "text-slate-500 dark:text-slate-400")}">${day}</span>
        ${hasTrades ? `<span class="text-[8px] px-1 rounded bg-black/10 dark:bg-black/40 font-bold font-mono">${dayTrades.length}t</span>` : ""}
      </div>
      ${hasTrades ? `
        <div class="mt-auto w-full leading-none text-right">
          <div class="text-[9px] sm:text-[10px] font-bold mono truncate ${pnlClass}">
            ${formatSignedINR(dayNet, 0)}
          </div>
        </div>
      ` : ""}
    `;

    if (hasTrades) {
      cell.title = `View ${dayTrades.length} ${pluralize(dayTrades.length, "trade")} closed on ${formatDateIN(dateStr)}`;
      cell.addEventListener("click", () => openDayTradesModal(dateStr, dayTrades));
    }

    grid.appendChild(cell);
  }
}

function openDayTradesModal(dateStr, trades) {
  const modal = document.getElementById("dayTradesModal");
  const title = document.getElementById("dayTradesModalTitle");
  const subtitle = document.getElementById("dayTradesModalSubtitle");
  const listContainer = document.getElementById("dayTradesListContainer");
  if (!modal || !listContainer) return;

  const taxMap = buildTaxAllocationMap(appState.trades);
  let totalDayNet = 0;
  trades.forEach(t => {
    totalDayNet += calculateTradeMetrics(t, taxMap).netPnL;
  });

  const formattedDate = formatDateIN(dateStr);
  if (title) {
    title.innerHTML = `<i data-lucide="calendar" class="w-4 h-4 text-emerald-500"></i> Trades on ${escapeHTML(formattedDate)}`;
  }
  if (subtitle) {
    subtitle.innerHTML = `${trades.length} ${pluralize(trades.length, "trade")} &bull; Net P&amp;L: <strong class="${totalDayNet >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"} font-mono">${formatSignedINR(totalDayNet)}</strong>`;
  }

  listContainer.innerHTML = trades.map(t => {
    const m = calculateTradeMetrics(t, taxMap);
    const safeChartUrl = sanitizeHttpUrl(t.chartUrl);
    return `
      <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-slate-900 dark:text-white text-sm">${escapeHTML(t.stock)}</span>
            ${t.strategy ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-700 dark:text-purple-300 font-semibold">${escapeHTML(t.strategy)}</span>` : ""}
            ${t.mistakeTag ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">${escapeHTML(t.mistakeTag)}</span>` : ""}
          </div>
          <span class="text-xs font-bold mono ${m.netPnL >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}">
            ${formatSignedINR(m.netPnL)}
          </span>
        </div>

        <div class="grid grid-cols-3 gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
          <div>Qty: <span class="text-slate-800 dark:text-slate-200 font-medium">${formatQty(t.qty)}</span></div>
          <div>Entry: <span class="text-slate-800 dark:text-slate-200 font-medium">${formatINR(t.entryPrice)}</span></div>
          <div>Exit: <span class="text-slate-800 dark:text-slate-200 font-medium">${m.isMissingExit ? "Missing" : formatINR(t.exitPrice)}</span></div>
        </div>

        ${safeChartUrl ? `
          <div class="pt-1 flex items-center justify-between text-[11px]">
            <a href="${escapeHTML(safeChartUrl)}" target="_blank" rel="noopener noreferrer" class="text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 font-semibold">
              <i data-lucide="external-link" class="w-3 h-3"></i> View Chart / Screenshot
            </a>
          </div>
        ` : ""}
      </div>
    `;
  }).join("");

  openModalElement(modal);
}

function closeDayTradesModal() {
  closeModalElement(document.getElementById("dayTradesModal"));
}

// =================== VIEW MODE (CARDS VS TABLE) ===================

function setViewMode(mode) {
  currentViewMode = mode === "cards" ? "cards" : "table";
  safeStorageSet(STORAGE_KEY_VIEW_MODE, currentViewMode);
  applyViewMode();
}

function applyViewMode() {
  const tableContainer = document.getElementById("tableContainer");
  const cardsContainer = document.getElementById("tradeCardsContainer");
  const btnCards = document.getElementById("btnViewCards");
  const btnTable = document.getElementById("btnViewTable");

  if (!tableContainer || !cardsContainer) return;

  const isCards = currentViewMode === "cards";
  tableContainer.classList.toggle("hidden", isCards);
  cardsContainer.classList.toggle("hidden", !isCards);

  if (btnCards) {
    btnCards.setAttribute("aria-pressed", String(isCards));
    btnCards.className = isCards
      ? "px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition flex items-center gap-1 bg-emerald-500 text-slate-950"
      : "px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
  }
  if (btnTable) {
    btnTable.setAttribute("aria-pressed", String(!isCards));
    btnTable.className = !isCards
      ? "px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition flex items-center gap-1 bg-emerald-500 text-slate-950"
      : "px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md transition flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
  }
}

// =================== STRATEGY MANAGEMENT ===================

function populateStrategyPresetDropdown(selectedVal = "") {
  const select = document.getElementById("tradeStrategyPreset");
  if (!select) return;

  const list = Array.isArray(appState.settings?.strategies) ? appState.settings.strategies : [];
  select.innerHTML = `<option value="">Select Preset...</option>` +
    list.map(s => {
      const safe = escapeHTML(s);
      return `<option value="${safe}" ${s === selectedVal ? "selected" : ""}>${safe}</option>`;
    }).join("") +
    `<option value="__MANAGE__">Add / Delete Strategies...</option>`;
}

function renderStrategyManagerList() {
  const container = document.getElementById("strategyListContainer");
  const countElem = document.getElementById("strategyCount");
  if (!container) return;

  const list = Array.isArray(appState.settings?.strategies) ? appState.settings.strategies : [];
  if (countElem) countElem.textContent = String(list.length);

  if (list.length === 0) {
    container.innerHTML = `<div class="p-3 text-center text-xs text-slate-500 dark:text-slate-400">No strategies yet. Add your first setup above.</div>`;
    return;
  }

  container.innerHTML = list.map((strat, idx) => {
    const safe = escapeHTML(strat);
    return `
      <div class="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60 transition group hover:border-slate-300 dark:hover:border-slate-600">
        <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">${safe}</span>
        <button type="button" data-action="delete-strategy" data-idx="${idx}" class="p-1.5 rounded text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition" title="Delete ${safe}" aria-label="Delete strategy ${safe}">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
        </button>
      </div>
    `;
  }).join("");
}

function addNewStrategy() {
  const input = document.getElementById("newStrategyInput");
  if (!input) return;
  const val = input.value.trim();
  if (!val) {
    showToast("Enter a strategy name first.", "warning");
    return;
  }

  if (!Array.isArray(appState.settings.strategies)) appState.settings.strategies = [];
  if (appState.settings.strategies.some(s => s.toLowerCase() === val.toLowerCase())) {
    showToast("This strategy already exists.", "warning");
    return;
  }

  appState.settings.strategies.push(val);
  saveState();
  input.value = "";
  renderStrategyManagerList();
  populateStrategyPresetDropdown(val);
  const tradeStrat = document.getElementById("tradeStrategy");
  if (tradeStrat) tradeStrat.value = val;
  showToast(`Added strategy "${val}".`, "success");
}

async function deleteStrategy(index) {
  if (!Array.isArray(appState.settings?.strategies)) return;
  const removed = appState.settings.strategies[index];
  if (removed === undefined) return;
  const ok = await showConfirmDialog({
    title: "Delete Strategy",
    message: `Remove "${removed}" from your preset list? Existing trades using this tag will keep their tag.`,
    confirmText: "Delete",
    danger: true
  });
  if (!ok) return;
  appState.settings.strategies.splice(index, 1);
  saveState();
  renderStrategyManagerList();
  populateStrategyPresetDropdown();
  showToast(`Deleted strategy "${removed}".`, "info");
}

function openStrategyModal() {
  const modal = document.getElementById("strategyModal");
  if (!modal) return;
  renderStrategyManagerList();
  const input = document.getElementById("newStrategyInput");
  if (input) input.value = "";
  openModalElement(modal, input);
}

function closeStrategyModal() {
  closeModalElement(document.getElementById("strategyModal"));
}

// =================== TRADE MODAL & FORM ===================

const tradeModal = document.getElementById("tradeModal");
const tradeForm = document.getElementById("tradeForm");
const tradeEditId = document.getElementById("tradeEditId");
const tradeStock = document.getElementById("tradeStock");
const tradeQty = document.getElementById("tradeQty");
const tradeEntryPrice = document.getElementById("tradeEntryPrice");
const tradeExitPrice = document.getElementById("tradeExitPrice");
const tradeEntryDate = document.getElementById("tradeEntryDate");
const tradeExitDate = document.getElementById("tradeExitDate");
const tradeStatusSelect = document.getElementById("tradeStatusSelect");
const tradeP1Share = document.getElementById("tradeP1Share");
const tradeP2Share = document.getElementById("tradeP2Share");
const modalEstPnL = document.getElementById("modalEstPnL");

function getDefaultNewTradeP1Pct() {
  const summary = calculateSummary();
  if (summary.totalCurrentCapital > 0) {
    return Math.min(100, Math.max(0, Math.round((summary.p1Current / summary.totalCurrentCapital) * 100)));
  }
  const initSum = (appState.settings.partner1.initialCapital || 0) + (appState.settings.partner2.initialCapital || 0);
  if (initSum > 0) {
    return Math.min(100, Math.max(0, Math.round(((appState.settings.partner1.initialCapital || 0) / initSum) * 100)));
  }
  return 100;
}

function syncTradeStatusFields() {
  if (!tradeStatusSelect) return;
  const isOpen = tradeStatusSelect.value === "OPEN";
  if (tradeExitPrice) {
    tradeExitPrice.disabled = isOpen;
    tradeExitPrice.required = !isOpen;
    tradeExitPrice.placeholder = isOpen ? "Live CMP (auto)" : "Enter exit price";
    if (isOpen) tradeExitPrice.value = "";
  }
  if (tradeExitDate) {
    tradeExitDate.disabled = isOpen;
    if (isOpen) tradeExitDate.value = "";
    else if (!tradeExitDate.value) tradeExitDate.value = getLocalISODate(new Date());
  }
  updateModalCalculation();
}

function openTradeModal(editId = null) {
  if (!tradeForm || !tradeModal) return;
  tradeForm.reset();
  if (tradeEditId) tradeEditId.value = "";

  const sizerFeedback = document.getElementById("sizerFeedback");
  if (sizerFeedback) {
    sizerFeedback.textContent = "";
    sizerFeedback.classList.add("hidden");
  }

  const tradeSL = document.getElementById("tradeStopLoss");
  const tradeTgt = document.getElementById("tradeTarget");
  const tradeMistake = document.getElementById("tradeMistakeTag");
  const tradeChart = document.getElementById("tradeChartUrl");
  const stratInput = document.getElementById("tradeStrategy");
  const moreDetails = document.getElementById("tradeMoreDetails");
  const titleEl = document.getElementById("tradeModalTitle");
  const submitBtn = tradeForm.querySelector('button[type="submit"]');

  if (editId) {
    const trade = appState.trades.find(t => t.id === editId);
    if (trade) {
      if (titleEl) titleEl.innerHTML = `<i data-lucide="edit-3" class="w-5 h-5 text-emerald-500 dark:text-emerald-400"></i> Edit Trade`;
      if (submitBtn) submitBtn.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i> Update Trade`;
      if (tradeEditId) tradeEditId.value = trade.id;
      if (tradeStock) tradeStock.value = trade.stock;
      if (tradeQty) tradeQty.value = trade.qty;
      if (tradeEntryPrice) tradeEntryPrice.value = trade.entryPrice;
      if (tradeStatusSelect) tradeStatusSelect.value = trade.status || "CLOSED";
      if (tradeExitPrice) tradeExitPrice.value = trade.status === "OPEN" ? "" : (trade.exitPrice || "");
      if (tradeEntryDate) tradeEntryDate.value = trade.entryDate || "";
      if (tradeExitDate) tradeExitDate.value = trade.status === "OPEN" ? "" : (trade.exitDate || "");

      const p1Val = trade.p1SharePct != null ? Number(trade.p1SharePct) : 100;
      if (tradeP1Share) tradeP1Share.value = String(p1Val);
      if (tradeP2Share) tradeP2Share.value = String(100 - p1Val);

      if (tradeSL) tradeSL.value = trade.stopLoss || "";
      if (tradeTgt) tradeTgt.value = trade.targetPrice || "";
      if (tradeMistake) tradeMistake.value = trade.mistakeTag || "";
      if (tradeChart) tradeChart.value = trade.chartUrl || "";
      if (stratInput) stratInput.value = trade.strategy || "";
      populateStrategyPresetDropdown(trade.strategy || "");

      const defaultP1 = getDefaultNewTradeP1Pct();
      const hasExtra = Boolean(trade.stopLoss || trade.targetPrice || trade.strategy || trade.mistakeTag || trade.chartUrl || p1Val !== defaultP1);
      if (moreDetails) moreDetails.open = hasExtra;
    }
  } else {
    if (titleEl) titleEl.innerHTML = `<i data-lucide="plus-circle" class="w-5 h-5 text-emerald-500 dark:text-emerald-400"></i> Add New Trade`;
    if (submitBtn) submitBtn.innerHTML = `<i data-lucide="check" class="w-4 h-4"></i> Save Trade`;
    const p1Pct = getDefaultNewTradeP1Pct();
    if (tradeP1Share) tradeP1Share.value = String(p1Pct);
    if (tradeP2Share) tradeP2Share.value = String(100 - p1Pct);
    if (tradeStatusSelect) tradeStatusSelect.value = "OPEN";
    if (tradeEntryDate) tradeEntryDate.value = getLocalISODate(new Date());
    if (tradeSL) tradeSL.value = "";
    if (tradeTgt) tradeTgt.value = "";
    if (tradeMistake) tradeMistake.value = "";
    if (tradeChart) tradeChart.value = "";
    if (stratInput) stratInput.value = "";
    if (moreDetails) moreDetails.open = false;
    populateStrategyPresetDropdown("");
  }

  syncTradeStatusFields();
  openModalElement(tradeModal, tradeStock);
}

function closeTradeModal() {
  closeModalElement(tradeModal);
}

function updateModalCalculation() {
  const qty = parseFloat(tradeQty?.value) || 0;
  const entry = parseFloat(tradeEntryPrice?.value) || 0;
  const exit = parseFloat(tradeExitPrice?.value) || 0;
  const sl = parseFloat(document.getElementById("tradeStopLoss")?.value) || 0;
  const target = parseFloat(document.getElementById("tradeTarget")?.value) || 0;
  const rrBadge = document.getElementById("modalRRBadge");
  const isOpen = tradeStatusSelect?.value === "OPEN";

  if (rrBadge) {
    if (entry > 0 && sl > 0) {
      if (sl >= entry) {
        rrBadge.textContent = "Invalid SL (>= Entry)";
        rrBadge.className = "text-[10px] px-2 py-0.5 rounded-full font-bold font-mono bg-rose-500/15 text-rose-700 dark:text-rose-300";
      } else if (target > 0 && target <= entry) {
        rrBadge.textContent = "Invalid Target (<= Entry)";
        rrBadge.className = "text-[10px] px-2 py-0.5 rounded-full font-bold font-mono bg-rose-500/15 text-rose-700 dark:text-rose-300";
      } else if (target > entry) {
        const risk = entry - sl;
        const reward = target - entry;
        const rr = reward / risk;
        rrBadge.textContent = `R:R 1 : ${rr.toFixed(2)}`;
        rrBadge.className = `text-[10px] px-2 py-0.5 rounded-full font-bold font-mono ${rr >= 2 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`;
      } else {
        rrBadge.textContent = `Risk: ${formatINR(entry - sl)}/sh`;
        rrBadge.className = "text-[10px] px-2 py-0.5 rounded-full font-bold font-mono bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300";
      }
    } else {
      rrBadge.textContent = "R:R --";
      rrBadge.className = "text-[10px] px-2 py-0.5 rounded-full font-bold font-mono bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300";
    }
  }

  if (!modalEstPnL) return;
  const invested = qty * entry;
  if (!isOpen && invested > 0 && exit > 0) {
    const exitValue = qty * exit;
    const gross = exitValue - invested;
    const charges = calculateZerodhaCharges(invested, exitValue);
    const estTax = gross > 0 ? gross * getTaxRate() : 0;
    const net = gross - charges - estTax;
    const pct = (net / invested) * 100;
    modalEstPnL.textContent = `Net ${formatSignedINR(net)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`;
    modalEstPnL.className = `font-bold mono ${net >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  } else if (isOpen) {
    modalEstPnL.textContent = "Live CMP calculates unrealized P&L automatically";
    modalEstPnL.className = "font-medium text-xs text-slate-500 dark:text-slate-400";
  } else {
    modalEstPnL.textContent = "Enter qty, entry & exit price to preview Net P&L";
    modalEstPnL.className = "font-medium text-xs text-slate-500 dark:text-slate-400";
  }
}

async function autoSizeQuantity(riskOption) {
  const entry = parseFloat(tradeEntryPrice?.value) || 0;
  const sl = parseFloat(document.getElementById("tradeStopLoss")?.value) || 0;
  const feedback = document.getElementById("sizerFeedback");

  if (!entry || entry <= 0 || !sl || sl <= 0) {
    showToast("Enter both Entry Price and Stop-Loss (SL) first.", "warning");
    return;
  }
  if (sl >= entry) {
    showToast("Stop-Loss must be lower than Entry Price for a long swing trade.", "warning");
    return;
  }

  const riskPerShare = entry - sl;
  const summary = calculateSummary();
  const totalCap = summary.totalCurrentCapital;
  let riskAmount = 0;

  if (riskOption === "custom") {
    const input = await showPromptDialog({
      title: "Custom Risk Sizing",
      message: "Enter maximum ₹ risk you are willing to take on this trade:",
      defaultValue: "2000",
      placeholder: "e.g. 2000",
      inputType: "number"
    });
    if (input === null) return;
    riskAmount = parseFloat(input);
  } else {
    if (totalCap <= 0) {
      showToast("Set Partner Capital (> ₹0) first, or use Custom ₹ risk.", "warning");
      return;
    }
    const pct = Number(riskOption) || 1;
    riskAmount = (totalCap * pct) / 100;
  }

  if (!Number.isFinite(riskAmount) || riskAmount <= 0) {
    showToast("Please enter a valid positive risk amount.", "warning");
    return;
  }

  const rawQty = Math.floor(riskAmount / riskPerShare);
  if (rawQty < 1) {
    if (feedback) {
      feedback.textContent = `1 share risks ${formatINR(riskPerShare)}, exceeding max risk (${formatINR(riskAmount, 0)}).`;
      feedback.className = "text-[10px] text-rose-600 dark:text-rose-400 font-mono font-medium";
    }
    showToast("1 share risk exceeds your max risk budget.", "warning");
    return;
  }

  if (tradeQty) tradeQty.value = String(rawQty);
  updateModalCalculation();

  if (feedback) {
    feedback.textContent = `Sized ${rawQty} ${pluralize(rawQty, "share")} (Max risk: ${formatINR(rawQty * riskPerShare, 0)} / budget ${formatINR(riskAmount, 0)})`;
    feedback.className = "text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-medium";
  }
}

function handleTradeFormSubmit(e) {
  e.preventDefault();

  const stock = (tradeStock?.value || "").trim().toUpperCase();
  const qty = parseFloat(tradeQty?.value);
  const entryPrice = parseFloat(tradeEntryPrice?.value);
  const status = tradeStatusSelect?.value === "OPEN" ? "OPEN" : "CLOSED";
  const exitVal = parseFloat(tradeExitPrice?.value);
  const entryDate = tradeEntryDate?.value || "";
  const exitDate = status === "OPEN" ? "" : (tradeExitDate?.value || "");

  if (!stock) {
    showToast("Stock symbol is required.", "warning");
    tradeStock?.focus();
    return;
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    showToast("Quantity must be greater than 0.", "warning");
    tradeQty?.focus();
    return;
  }
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    showToast("Entry Price must be greater than ₹0.", "warning");
    tradeEntryPrice?.focus();
    return;
  }
  if (status === "CLOSED" && (!Number.isFinite(exitVal) || exitVal <= 0)) {
    showToast("Closed trades require an Exit Price greater than ₹0.", "warning");
    tradeExitPrice?.focus();
    return;
  }

  const slVal = parseFloat(document.getElementById("tradeStopLoss")?.value);
  const tgtVal = parseFloat(document.getElementById("tradeTarget")?.value);
  const chartRaw = (document.getElementById("tradeChartUrl")?.value || "").trim();
  if (chartRaw && !sanitizeHttpUrl(chartRaw)) {
    showToast("Chart link must start with http:// or https://", "warning");
    document.getElementById("tradeChartUrl")?.focus();
    return;
  }

  const p1Raw = parseFloat(tradeP1Share?.value);
  const p1SharePct = Number.isFinite(p1Raw) ? Math.min(100, Math.max(0, p1Raw)) : 100;
  const p2SharePct = Number((100 - p1SharePct).toFixed(2));

  const strategyInput = document.getElementById("tradeStrategy");
  const mistakeInput = document.getElementById("tradeMistakeTag");

  const editId = tradeEditId?.value || "";
  const id = editId || generateId("trade");

  const updates = {
    id,
    stock,
    qty,
    entryPrice,
    exitPrice: status === "OPEN" ? 0 : exitVal,
    entryDate,
    exitDate,
    status,
    strategy: strategyInput ? strategyInput.value.trim() : "",
    stopLoss: Number.isFinite(slVal) && slVal >= 0 ? slVal : 0,
    targetPrice: Number.isFinite(tgtVal) && tgtVal >= 0 ? tgtVal : 0,
    mistakeTag: mistakeInput ? mistakeInput.value : "",
    chartUrl: chartRaw,
    p1SharePct,
    p2SharePct
  };

  // Mark sample portfolio as customized once user saves a real trade
  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;

  if (editId) {
    const idx = appState.trades.findIndex(t => t.id === editId);
    if (idx !== -1) {
      appState.trades[idx] = { ...appState.trades[idx], ...updates };
    }
  } else {
    appState.trades.push(updates);
  }

  saveState();
  closeTradeModal();
  showToast(editId ? `Updated ${stock}.` : `Added ${stock}.`, "success");

  if (status === "OPEN") {
    fetchLiveCMP(stock).then(res => {
      if (res) {
        lastCmpRefreshAt = Date.now();
        renderAll();
      }
    });
  }
}

// =================== QUICK CLOSE / SQUARE OFF & REOPEN ===================

const quickCloseModal = document.getElementById("quickCloseModal");
const qcExitPrice = document.getElementById("qcExitPrice");

function openQuickCloseModal(tradeId) {
  const trade = appState.trades.find(t => t.id === tradeId);
  if (!trade || !quickCloseModal) return;

  const idInput = document.getElementById("qcTradeId");
  if (idInput) idInput.value = trade.id;
  setText("qcStockSymbol", trade.stock);

  const invested = trade.qty * trade.entryPrice;
  setText("qcInvestedDetails", `${formatQty(trade.qty)} ${pluralize(trade.qty, "share")} @ ${formatINR(trade.entryPrice)} (${formatINR(invested)})`);

  const currentCMP = livePrices[trade.stock.toUpperCase()]?.price || trade.entryPrice;
  if (qcExitPrice) qcExitPrice.value = String(currentCMP);
  const qcDate = document.getElementById("qcExitDate");
  if (qcDate) qcDate.value = getLocalISODate(new Date());

  updateQuickCloseCalculation();
  openModalElement(quickCloseModal, qcExitPrice);
}

function closeQuickCloseModal() {
  closeModalElement(quickCloseModal);
}

function updateQuickCloseCalculation() {
  const tradeId = document.getElementById("qcTradeId")?.value;
  const trade = appState.trades.find(t => t.id === tradeId);
  if (!trade) return;

  const exitPrice = parseFloat(document.getElementById("qcExitPrice")?.value) || 0;
  const exitDate = document.getElementById("qcExitDate")?.value || getLocalISODate(new Date());

  const simulatedTrades = appState.trades.map(t =>
    t.id === trade.id ? { ...t, status: "CLOSED", exitPrice, exitDate } : t
  );
  const simTaxMap = buildTaxAllocationMap(simulatedTrades);
  const m = calculateTradeMetrics({ ...trade, status: "CLOSED", exitPrice, exitDate }, simTaxMap);

  const grossElem = document.getElementById("qcGrossPnL");
  if (grossElem) {
    grossElem.textContent = `${formatSignedINR(m.grossPnL)} (${m.pnlPercent >= 0 ? "+" : ""}${m.pnlPercent.toFixed(2)}%)`;
    grossElem.className = `font-bold mono ${m.grossPnL >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }

  setText("qcChargesTax", formatINR(m.tax + m.charges));

  const netElem = document.getElementById("qcNetPnL");
  if (netElem) {
    netElem.textContent = formatSignedINR(m.netPnL);
    netElem.className = `font-bold mono text-sm ${m.netPnL >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`;
  }
}

function confirmQuickClose() {
  const tradeId = document.getElementById("qcTradeId")?.value;
  const trade = appState.trades.find(t => t.id === tradeId);
  if (!trade) return;

  const exitVal = parseFloat(document.getElementById("qcExitPrice")?.value);
  const exitD = document.getElementById("qcExitDate")?.value;

  if (!Number.isFinite(exitVal) || exitVal <= 0) {
    showToast("Please enter a valid exit price greater than ₹0.", "warning");
    return;
  }

  trade.status = "CLOSED";
  trade.exitPrice = exitVal;
  trade.exitDate = exitD || getLocalISODate(new Date());
  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;

  saveState();
  closeQuickCloseModal();
  showToast(`Squared off ${trade.stock} @ ${formatINR(exitVal)}.`, "success");
}

function reopenTrade(tradeId) {
  const trade = appState.trades.find(t => t.id === tradeId);
  if (!trade) return;
  trade.status = "OPEN";
  trade.exitPrice = 0;
  trade.exitDate = "";
  saveState();
  showToast(`Reopened ${trade.stock}.`, "info");
  fetchLiveCMP(trade.stock).then(res => {
    if (res) {
      lastCmpRefreshAt = Date.now();
      renderAll();
    }
  });
}

// =================== DELETE WITH 5s UNDO (DEFERRED CLOUD PUSH) ===================

function flushPendingDelete() {
  if (!pendingDelete) return;
  clearTimeout(pendingDelete.timerId);
  pendingDelete = null;
  if (typeof pushStateToCloud === "function") {
    pushStateToCloud();
  }
}

function deleteTrade(id) {
  const idx = appState.trades.findIndex(t => t.id === id);
  if (idx === -1) return;

  // Flush any prior pending delete first so its cloud push isn't lost
  if (pendingDelete) {
    flushPendingDelete();
  }

  const [removed] = appState.trades.splice(idx, 1);
  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;

  // Save locally immediately, defer cloud push for 5s undo window
  saveState(true);

  const timerId = setTimeout(() => {
    pendingDelete = null;
    if (typeof pushStateToCloud === "function") {
      pushStateToCloud();
    }
  }, 5000);

  pendingDelete = { trade: removed, index: idx, timerId };

  showToast(`Deleted ${removed.stock}.`, "info", {
    duration: 5000,
    actionLabel: "Undo",
    onAction: () => {
      if (!pendingDelete || pendingDelete.trade.id !== removed.id) return;
      clearTimeout(pendingDelete.timerId);
      const restoreAt = Math.min(pendingDelete.index, appState.trades.length);
      appState.trades.splice(restoreAt, 0, pendingDelete.trade);
      pendingDelete = null;
      saveState(true);
      showToast(`Restored ${removed.stock}.`, "success");
    }
  });
}

window.openQuickCloseModal = openQuickCloseModal;
window.editTrade = (id) => openTradeModal(id);
window.deleteTrade = deleteTrade;

// =================== LIVE PRICE (YAHOO FINANCE) ===================

function updateCmpLastUpdatedUI() {
  const el = document.getElementById("cmpLastUpdated");
  if (!el) return;
  if (!lastCmpRefreshAt) {
    el.textContent = "";
    return;
  }
  const timeStr = new Date(lastCmpRefreshAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  el.textContent = `Updated ${timeStr}`;
}

async function fetchWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveCMP(symbol) {
  const cleanSymbol = String(symbol || "").trim().toUpperCase();
  if (!cleanSymbol) return null;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return null;

  const querySymbol = cleanSymbol.includes(".") ? cleanSymbol : `${cleanSymbol}.NS`;
  const targetUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(querySymbol)}?interval=1d&range=1d`;
  const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`;

  try {
    const response = await fetchWithTimeout(proxyUrl, 6000);
    if (!response.ok) return null;
    const data = await response.json();
    if (!data || !data.contents) return null;
    const parsed = JSON.parse(data.contents);
    const currentPrice = parsed?.chart?.result?.[0]?.meta?.regularMarketPrice;
    const priceNum = Number(currentPrice);

    if (Number.isFinite(priceNum) && priceNum > 0) {
      livePrices[cleanSymbol] = {
        price: priceNum,
        lastUpdated: Date.now()
      };
      return livePrices[cleanSymbol];
    }
  } catch (err) {
    console.warn(`CMP fetch failed for ${cleanSymbol}:`, err?.message || err);
  }
  return null;
}

async function refreshAllOpenPrices({ silent = false } = {}) {
  if (isFetchingLivePrices) {
    if (!silent) showToast("Live CMP refresh already in progress...", "info");
    return;
  }

  const openSymbols = Array.from(new Set(
    appState.trades
      .filter(t => t.status === "OPEN")
      .map(t => String(t.stock || "").trim().toUpperCase())
      .filter(Boolean)
  ));

  if (openSymbols.length === 0) {
    if (!silent) showToast("No OPEN trades to fetch live prices for.", "info");
    return;
  }

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    if (!silent) showToast("You appear to be offline — cannot fetch Live CMP.", "warning");
    return;
  }

  isFetchingLivePrices = true;
  const refreshIcon = document.getElementById("cmpRefreshIcon");
  const refreshBtn = document.getElementById("btnRefreshCMP");
  if (refreshIcon) refreshIcon.classList.add("animate-spin");
  if (refreshBtn) refreshBtn.disabled = true;

  try {
    const results = await Promise.allSettled(openSymbols.map(sym => fetchLiveCMP(sym)));
    const successCount = results.filter(r => r.status === "fulfilled" && r.value).length;
    if (successCount > 0) lastCmpRefreshAt = Date.now();
    renderAll();

    if (successCount === openSymbols.length) {
      if (!silent) showToast(`Live CMP updated (${successCount}/${openSymbols.length}).`, "success");
    } else if (successCount > 0) {
      showToast(`Live CMP partially updated (${successCount}/${openSymbols.length}). Check ticker suffixes (.NS/.BO).`, "warning");
    } else if (!silent) {
      showToast(`Could not fetch Live CMP (0/${openSymbols.length}). Price proxy may be rate-limited or offline.`, "error", { duration: 5000 });
    }
  } finally {
    isFetchingLivePrices = false;
    if (refreshIcon) refreshIcon.classList.remove("animate-spin");
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

// =================== CAPITAL & TAX SETTINGS MODAL ===================

const capitalModal = document.getElementById("capitalModal");
const capitalForm = document.getElementById("capitalForm");

function openCapitalModal() {
  if (!capitalModal) return;
  const p1Name = document.getElementById("capP1Name");
  const p1Init = document.getElementById("capP1Initial");
  const p2Name = document.getElementById("capP2Name");
  const p2Init = document.getElementById("capP2Initial");
  const taxInput = document.getElementById("capTaxRate");
  const fyCheck = document.getElementById("capFyNetStcg");

  if (p1Name) p1Name.value = appState.settings.partner1.name;
  if (p1Init) p1Init.value = String(appState.settings.partner1.initialCapital);
  if (p2Name) p2Name.value = appState.settings.partner2.name;
  if (p2Init) p2Init.value = String(appState.settings.partner2.initialCapital);
  if (taxInput) taxInput.value = String(Number((getTaxRate() * 100).toFixed(2)));
  if (fyCheck) fyCheck.checked = Boolean(appState.settings.fyNetStcg);

  openModalElement(capitalModal, p1Name);
}

function closeCapitalModal() {
  closeModalElement(capitalModal);
}

function handleCapitalFormSubmit(e) {
  e.preventDefault();
  const p1Init = parseFloat(document.getElementById("capP1Initial")?.value);
  const p2Init = parseFloat(document.getElementById("capP2Initial")?.value);
  if (Number.isFinite(p1Init) && p1Init < 0 || Number.isFinite(p2Init) && p2Init < 0) {
    showToast("Initial capital cannot be negative.", "warning");
    return;
  }

  const taxInput = document.getElementById("capTaxRate");
  if (taxInput) {
    const pct = parseFloat(taxInput.value);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      showToast("STCG Tax Rate must be between 0% and 100%.", "warning");
      return;
    }
    appState.settings.taxRate = pct / 100;
  }

  const fyCheck = document.getElementById("capFyNetStcg");
  if (fyCheck) {
    appState.settings.fyNetStcg = Boolean(fyCheck.checked);
  }

  appState.settings.partner1.name = document.getElementById("capP1Name")?.value.trim() || "Partner 1";
  appState.settings.partner1.initialCapital = Number.isFinite(p1Init) && p1Init >= 0 ? p1Init : 0;
  appState.settings.partner2.name = document.getElementById("capP2Name")?.value.trim() || "Partner 2";
  appState.settings.partner2.initialCapital = Number.isFinite(p2Init) && p2Init >= 0 ? p2Init : 0;
  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;

  saveState();
  closeCapitalModal();
  showToast("Partner capital & tax settings saved.", "success");
}

// =================== EXPORT & IMPORT ===================

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportJSON() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: "application/json" });
  downloadBlob(blob, `swing_trades_backup_${getLocalISODate()}.json`);
  showToast("Backup JSON exported.", "success");
}

function csvCell(val, isText = false) {
  let str = val === null || val === undefined ? "" : String(val);
  // Neutralize Excel formula injection on text columns only (keeps negative numbers numeric)
  if (isText && /^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  if (/[",\r\n]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportCSV() {
  const taxPct = Number((getTaxRate() * 100).toFixed(2));
  const headers = [
    "Stock", "Strategy", "Qty", "Entry Price", "Exit Price", "Invested (INR)",
    "Gross P&L (INR)", "P&L %", `Tax @${taxPct}% (INR)`, "Charges (INR)", "Net P&L (INR)",
    "P1 Share %", "P2 Share %", "P1 Share (INR)", "P2 Share (INR)",
    "Entry Date", "Exit Date", "Status",
    "Stop Loss", "Target", "Mistake Tag", "Chart URL"
  ];

  const taxMap = buildTaxAllocationMap(appState.trades);
  const rows = appState.trades.map(t => {
    const m = calculateTradeMetrics(t, taxMap);
    return [
      csvCell(t.stock, true),
      csvCell(t.strategy || "", true),
      csvCell(t.qty),
      csvCell(t.entryPrice),
      csvCell(m.isMissingExit ? "" : m.effectiveExitPrice),
      csvCell(m.invested.toFixed(2)),
      csvCell(m.grossPnL.toFixed(2)),
      csvCell(m.pnlPercent.toFixed(2) + "%"),
      csvCell(m.tax.toFixed(2)),
      csvCell(m.charges.toFixed(2)),
      csvCell(m.netPnL.toFixed(2)),
      csvCell(m.p1SharePct + "%"),
      csvCell(m.p2SharePct + "%"),
      csvCell(m.p1Share.toFixed(2)),
      csvCell(m.p2Share.toFixed(2)),
      csvCell(t.entryDate || "", true),
      csvCell(t.exitDate || "", true),
      csvCell(t.status || "CLOSED", true),
      csvCell(t.stopLoss || ""),
      csvCell(t.targetPrice || ""),
      csvCell(t.mistakeTag || "", true),
      csvCell(sanitizeHttpUrl(t.chartUrl), true)
    ].join(",");
  });

  // UTF-8 BOM for clean Excel rendering of ₹ and emojis
  const csvContent = "\uFEFF" + [headers.map(h => csvCell(h, true)).join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, `swing_trades_${getLocalISODate()}.csv`);
  showToast("CSV exported.", "success");
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.trades) || !parsed.settings || typeof parsed.settings !== "object") {
        showToast("Invalid backup format (expected JSON with trades array and settings object).", "error");
        return;
      }

      const normalized = normalizeState(parsed);
      const skipped = parsed.trades.length - normalized.trades.length;
      const ok = await showConfirmDialog({
        title: "Import Backup JSON",
        message: `Replace your current ${appState.trades.length} ${pluralize(appState.trades.length, "trade")} with ${normalized.trades.length} ${pluralize(normalized.trades.length, "trade")} from "${file.name}"?${skipped > 0 ? `\n(${skipped} invalid ${pluralize(skipped, "record")} will be skipped.)` : ""}${cloudSyncRef ? "\n\nThis will also update Firebase Cloud Sync." : ""}`,
        confirmText: "Replace Data",
        danger: true
      });
      if (!ok) return;

      flushPendingDelete();
      normalized.settings.sampleDataDismissed = true;
      normalized.settings.isSample = false;
      appState = normalized;
      selectedMonth = "ALL";
      calendarCurrentDate = getInitialCalendarDate();
      saveState();
      showToast(`Imported ${normalized.trades.length} ${pluralize(normalized.trades.length, "trade")}.`, "success");
    } catch (err) {
      showToast("Error reading backup file: " + err.message, "error");
    }
  };
  reader.readAsText(file);
}

// RFC-4180 compliant CSV line parser (handles escaped "" quotes)
function parseCSVLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  result.push(cur.trim());
  return result;
}

function parseNumericCSV(val) {
  if (val === null || val === undefined) return NaN;
  const cleaned = String(val).replace(/[₹,\s]/g, "");
  return parseFloat(cleaned);
}

// Normalize a Zerodha trade date cell (Date from SheetJS cellDates, Excel serial number, or date/time string)
function parseZerodhaTradeDate(rawDate) {
  let tradeDate = "";
  let timestampKey = "";

  if (rawDate instanceof Date && !isNaN(rawDate.getTime())) {
    const y = rawDate.getFullYear();
    const m = String(rawDate.getMonth() + 1).padStart(2, "0");
    const d = String(rawDate.getDate()).padStart(2, "0");
    const hh = String(rawDate.getHours()).padStart(2, "0");
    const mm = String(rawDate.getMinutes()).padStart(2, "0");
    const ss = String(rawDate.getSeconds()).padStart(2, "0");
    tradeDate = `${y}-${m}-${d}`;
    timestampKey = `${tradeDate}T${hh}:${mm}:${ss}`;
  } else if (typeof rawDate === "number" && Number.isFinite(rawDate) && rawDate > 0) {
    if (typeof XLSX !== "undefined" && XLSX.SSF && typeof XLSX.SSF.parse_date_code === "function") {
      const parsed = XLSX.SSF.parse_date_code(rawDate);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        tradeDate = `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
        const hh = String(parsed.H || 0).padStart(2, "0");
        const mm = String(parsed.M || 0).padStart(2, "0");
        const ss = String(Math.floor(parsed.S || 0)).padStart(2, "0");
        timestampKey = `${tradeDate}T${hh}:${mm}:${ss}`;
      }
    }
    if (!tradeDate) {
      const utcDate = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
      if (!isNaN(utcDate.getTime())) {
        const y = utcDate.getUTCFullYear();
        const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
        const d = String(utcDate.getUTCDate()).padStart(2, "0");
        const hh = String(utcDate.getUTCHours()).padStart(2, "0");
        const mm = String(utcDate.getUTCMinutes()).padStart(2, "0");
        const ss = String(utcDate.getUTCSeconds()).padStart(2, "0");
        tradeDate = `${y}-${m}-${d}`;
        timestampKey = `${tradeDate}T${hh}:${mm}:${ss}`;
      }
    }
  } else {
    const rawStr = String(rawDate ?? "").trim();
    if (rawStr) {
      const [dPart, tPart = ""] = rawStr.split(/[ T]/);
      if (dPart.includes("-")) {
        const parts = dPart.split("-");
        if (parts[0].length === 4) {
          tradeDate = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
        } else if (parts[2] && parts[2].length === 4) {
          tradeDate = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
        }
      } else if (dPart.includes("/")) {
        const parts = dPart.split("/");
        if (parts[0].length === 4) {
          tradeDate = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
        } else if (parts[2] && parts[2].length === 4) {
          tradeDate = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
        }
      }
      if (tradeDate) {
        timestampKey = `${tradeDate}T${tPart || "00:00:00"}`;
      }
    }
  }

  if (!tradeDate) {
    tradeDate = getLocalISODate(new Date());
    timestampKey = `${tradeDate}T00:00:00`;
  }
  return { tradeDate, timestampKey };
}

// Zerodha Tradebook (CSV / Excel) Row Processor & FIFO Swing Matcher
function processZerodhaTradebookRows(rows, sourceLabel = "Tradebook", saleDateBySymbol = {}) {
  if (!Array.isArray(rows) || rows.length < 2) {
    showToast(`The selected ${sourceLabel} file appears to be empty.`, "warning");
    return;
  }

  // Auto-scan first 50 non-empty rows to locate header row (Zerodha Excel has metadata rows at top)
  let headerLineIdx = -1;
  let colSymbol = -1, colQty = -1, colPrice = -1, colDate = -1, colType = -1;
  let isPnlStatement = false;
  let colBuyVal = -1, colSellVal = -1, colOpenQty = -1, colOpenVal = -1;
  let statementDate = new Date().toISOString().split("T")[0];

  for (let r = 0; r < Math.min(50, rows.length); r++) {
    const rowText = rows[r].map(h => String(h ?? "")).join(" ");
    const periodMatch = rowText.match(/to\s+(\d{4}-\d{2}-\d{2})/i);
    if (periodMatch) statementDate = periodMatch[1];

    const testHeaders = rows[r].map(h => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, ""));
    const s = testHeaders.findIndex(h => h === "symbol" || h === "stock" || h === "scrip" || h === "tradingsymbol");
    const q = testHeaders.findIndex(h => h === "quantity" || h === "qty") !== -1
      ? testHeaders.findIndex(h => h === "quantity" || h === "qty")
      : testHeaders.findIndex(h => h.includes("quantity") || h.includes("qty"));
    const pExact = testHeaders.findIndex(h => h === "price" || h === "tradeprice" || h === "averageprice" || h === "rate");
    const p = pExact !== -1 ? pExact : testHeaders.findIndex(h => (h.includes("price") || h.includes("rate")) && !h.includes("closing"));
    const bv = testHeaders.findIndex(h => h === "buyvalue");
    const sv = testHeaders.findIndex(h => h === "sellvalue");

    if (s !== -1 && q !== -1 && bv !== -1 && sv !== -1) {
      isPnlStatement = true;
      headerLineIdx = r;
      colSymbol = s;
      colQty = q;
      colBuyVal = bv;
      colSellVal = sv;
      colOpenQty = testHeaders.findIndex(h => h === "openquantity");
      colOpenVal = testHeaders.findIndex(h => h === "openvalue");
      break;
    } else if (s !== -1 && q !== -1 && p !== -1) {
      headerLineIdx = r;
      colSymbol = s;
      colQty = q;
      colPrice = p;
      const dExact = testHeaders.findIndex(h => h === "orderexecutiontime" || h === "tradedate" || h === "date");
      colDate = dExact !== -1 ? dExact : testHeaders.findIndex(h => h.includes("date") || h.includes("executiontime"));
      const tExact = testHeaders.findIndex(h => h === "tradetype" || h === "transactiontype" || h === "type");
      colType = tExact !== -1 ? tExact : testHeaders.findIndex(h => h.includes("tradetype") || h.includes("buysell"));
      break;
    }
  }

  if (isPnlStatement && headerLineIdx !== -1) {
    const defaultP1Pct = appState.settings.defaultP1Pct ?? 70;
    const pnlTrades = [];
    for (let r = headerLineIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      const sym = String(row[colSymbol] ?? "").trim().toUpperCase();
      if (!sym) continue;
      const qty = parseFloat(String(row[colQty] ?? "0").replace(/,/g, "")) || 0;
      const buyVal = parseFloat(String(row[colBuyVal] ?? "0").replace(/,/g, "")) || 0;
      const sellVal = parseFloat(String(row[colSellVal] ?? "0").replace(/,/g, "")) || 0;

      if (qty > 0 && buyVal > 0 && sellVal > 0) {
        const matchedDates = Array.isArray(saleDateBySymbol[sym]) && saleDateBySymbol[sym].length > 0
          ? saleDateBySymbol[sym]
          : [statementDate];
        const actualExitDate = matchedDates[0] || statementDate;
        pnlTrades.push({
          id: generateId("zerodha"),
          stock: sym,
          qty: Number(qty.toFixed(4)),
          entryPrice: Number((buyVal / qty).toFixed(2)),
          exitPrice: Number((sellVal / qty).toFixed(2)),
          entryDate: actualExitDate,
          exitDate: actualExitDate,
          status: "CLOSED",
          p1SharePct: defaultP1Pct,
          p2SharePct: 100 - defaultP1Pct,
          strategy: "Zerodha Import"
        });
      }
      if (colOpenQty !== -1 && colOpenVal !== -1) {
        const openQty = parseFloat(String(row[colOpenQty] ?? "0").replace(/,/g, "")) || 0;
        const openVal = parseFloat(String(row[colOpenVal] ?? "0").replace(/,/g, "")) || 0;
        if (openQty > 0 && openVal > 0) {
          pnlTrades.push({
            id: generateId("zerodha"),
            stock: sym,
            qty: Number(openQty.toFixed(4)),
            entryPrice: Number((openVal / openQty).toFixed(2)),
            exitPrice: 0,
            entryDate: statementDate,
            exitDate: "",
            status: "OPEN",
            p1SharePct: defaultP1Pct,
            p2SharePct: 100 - defaultP1Pct,
            strategy: "Zerodha Import"
          });
        }
      }
    }
    if (pnlTrades.length > 0) {
      if (!appState.settings.strategies.some(s => s.toLowerCase() === "zerodha import")) {
        appState.settings.strategies.push("Zerodha Import");
      }
      let addedCount = 0;
      let updatedDatesCount = 0;
      pnlTrades.forEach(nt => {
        const placeholder = appState.trades.find(existing =>
          existing.stock === nt.stock &&
          existing.status === nt.status &&
          Math.abs(existing.qty - nt.qty) < 0.0001 &&
          Math.abs(existing.entryPrice - nt.entryPrice) < 0.01 &&
          Math.abs((existing.exitPrice || 0) - (nt.exitPrice || 0)) < 0.01 &&
          existing.exitDate === statementDate &&
          nt.exitDate !== statementDate
        );
        if (placeholder) {
          placeholder.entryDate = nt.entryDate;
          placeholder.exitDate = nt.exitDate;
          updatedDatesCount++;
          return;
        }
        const exists = appState.trades.some(existing =>
          existing.stock === nt.stock &&
          existing.entryDate === nt.entryDate &&
          existing.exitDate === nt.exitDate &&
          Math.abs(existing.qty - nt.qty) < 0.0001 &&
          Math.abs(existing.entryPrice - nt.entryPrice) < 0.01 &&
          Math.abs((existing.exitPrice || 0) - (nt.exitPrice || 0)) < 0.01 &&
          existing.status === nt.status
        );
        if (!exists) {
          appState.trades.push(nt);
          addedCount++;
        }
      });
      appState.settings.sampleDataDismissed = true;
      appState.settings.isSample = false;
      calendarCurrentDate = getInitialCalendarDate();
      saveState();
      const dupCount = pnlTrades.length - addedCount - updatedDatesCount;
      const extraParts = [];
      if (updatedDatesCount > 0) extraParts.push(`${updatedDatesCount} month date(s) updated`);
      if (dupCount > 0) extraParts.push(`${dupCount} duplicate(s) skipped`);
      showToast(
        `Imported ${addedCount} ${pluralize(addedCount, "trade")} from Zerodha P&L (${sourceLabel})${extraParts.length ? ` (${extraParts.join(", ")})` : ""}.`,
        "success",
        { duration: 4500 }
      );
    } else {
      showToast(`No valid trade records found in this ${sourceLabel} file.`, "warning");
    }
    return;
  }

  if (headerLineIdx === -1) {
    showToast("Could not detect Zerodha Tradebook columns (need Symbol, Quantity, Price).", "error", { duration: 5000 });
    return;
  }

  const rawTrades = [];
  let skippedUnknownType = 0;

  for (let i = headerLineIdx + 1; i < rows.length; i++) {
    const cols = rows[i];
    if (!Array.isArray(cols) || cols.length < 3) continue;

    const symbol = String(cols[colSymbol] ?? "").toUpperCase().trim();
    if (!symbol) continue;

    const rawDate = colDate !== -1 ? cols[colDate] : "";
    const { tradeDate, timestampKey } = parseZerodhaTradeDate(rawDate);

    const typeStr = colType !== -1 ? String(cols[colType] ?? "").toLowerCase().trim() : "buy";
    let isBuy;
    if (typeStr === "buy" || typeStr === "b" || typeStr.includes("buy")) {
      isBuy = true;
    } else if (typeStr === "sell" || typeStr === "s" || typeStr.includes("sell")) {
      isBuy = false;
    } else {
      skippedUnknownType++;
      continue;
    }

    const qty = Math.abs(parseNumericCSV(cols[colQty]));
    const price = Math.abs(parseNumericCSV(cols[colPrice]));

    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price > 0) {
      rawTrades.push({ symbol, date: tradeDate, timestampKey, isBuy, qty, price });
    }
  }

  if (rawTrades.length === 0) {
    showToast(`No valid trade records found in this ${sourceLabel} file.`, "warning");
    return;
  }

  // Sort by timestamp, then buys before sells on equal timestamps
  rawTrades.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    if (a.isBuy !== b.isBuy) return a.isBuy ? -1 : 1;
    return a.timestampKey.localeCompare(b.timestampKey);
  });

  const buyQueues = createEmptyMap();
  const newImportedTrades = [];
  let unmatchedSellQtyCount = 0;

  const defaultP1Pct = getDefaultNewTradeP1Pct();

  rawTrades.forEach(t => {
    if (!buyQueues[t.symbol]) buyQueues[t.symbol] = [];

    if (t.isBuy) {
      buyQueues[t.symbol].push({ ...t, remQty: t.qty });
    } else {
      let sellRem = t.qty;
      while (sellRem > 0.0001 && buyQueues[t.symbol].length > 0) {
        const earliestBuy = buyQueues[t.symbol][0];
        const matchedQty = Math.min(sellRem, earliestBuy.remQty);

        newImportedTrades.push({
          id: generateId("zerodha"),
          stock: t.symbol,
          qty: Number(matchedQty.toFixed(4)),
          entryPrice: earliestBuy.price,
          exitPrice: t.price,
          entryDate: earliestBuy.date,
          exitDate: t.date,
          status: "CLOSED",
          p1SharePct: defaultP1Pct,
          p2SharePct: 100 - defaultP1Pct,
          strategy: "Zerodha Import"
        });

        earliestBuy.remQty -= matchedQty;
        sellRem -= matchedQty;
        if (earliestBuy.remQty <= 0.0001) buyQueues[t.symbol].shift();
      }
      if (sellRem > 0.0001) unmatchedSellQtyCount++;
    }
  });

  Object.keys(buyQueues).forEach(symbol => {
    buyQueues[symbol].forEach(openBuy => {
      if (openBuy.remQty > 0.0001) {
        newImportedTrades.push({
          id: generateId("zerodha"),
          stock: symbol,
          qty: Number(openBuy.remQty.toFixed(4)),
          entryPrice: openBuy.price,
          exitPrice: 0,
          entryDate: openBuy.date,
          exitDate: "",
          status: "OPEN",
          p1SharePct: defaultP1Pct,
          p2SharePct: 100 - defaultP1Pct,
          strategy: "Zerodha Import"
        });
      }
    });
  });

  if (newImportedTrades.length === 0) {
    showToast(`Could not generate any swing trades from the ${sourceLabel} file.`, "warning");
    return;
  }

  if (!appState.settings.strategies.some(s => s.toLowerCase() === "zerodha import")) {
    appState.settings.strategies.push("Zerodha Import");
  }

  let addedCount = 0;
  newImportedTrades.forEach(nt => {
    const exists = appState.trades.some(existing =>
      existing.stock === nt.stock &&
      existing.entryDate === nt.entryDate &&
      existing.exitDate === nt.exitDate &&
      Math.abs(existing.qty - nt.qty) < 0.0001 &&
      Math.abs(existing.entryPrice - nt.entryPrice) < 0.01 &&
      Math.abs((existing.exitPrice || 0) - (nt.exitPrice || 0)) < 0.01 &&
      existing.status === nt.status
    );
    if (!exists) {
      appState.trades.push(nt);
      addedCount++;
    }
  });

  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;
  calendarCurrentDate = getInitialCalendarDate();
  saveState();

  const notes = [];
  if (newImportedTrades.length - addedCount > 0) {
    notes.push(`${newImportedTrades.length - addedCount} duplicate(s) skipped`);
  }
  if (unmatchedSellQtyCount > 0) {
    notes.push(`${unmatchedSellQtyCount} unmatched sell(s) skipped (prior buys missing)`);
  }
  if (skippedUnknownType > 0) {
    notes.push(`${skippedUnknownType} non buy/sell row(s) ignored`);
  }

  showToast(
    `Imported ${addedCount} ${pluralize(addedCount, "trade")} from Zerodha ${sourceLabel}${notes.length ? ` (${notes.join(", ")})` : ""}.`,
    unmatchedSellQtyCount > 0 ? "warning" : "success",
    { duration: unmatchedSellQtyCount > 0 ? 7000 : 4500 }
  );
}

// Zerodha Tradebook Importer (.csv / .xlsx / .xls)
function importZerodhaCSV(file) {
  const fileName = (file?.name || "").toLowerCase();
  const isExcel = fileName.endsWith(".xlsx") || fileName.endsWith(".xls");

  if (isExcel) {
    if (typeof XLSX === "undefined") {
      showToast("Excel parser (SheetJS) is not loaded. Check your connection or import as .csv.", "error", { duration: 5000 });
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: "array", cellDates: true });
        const firstSheetName = workbook.SheetNames[0];
        if (!firstSheetName) {
          showToast("The selected Excel file contains no sheets.", "warning");
          return;
        }
        const sheet = workbook.Sheets[firstSheetName];
        const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: true });
        const rows = rawRows.filter(row =>
          Array.isArray(row) && row.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== "")
        );

        // Extract per-symbol sale dates from "Other Debits and Credits" sheet (DP Charges) if present
        const saleDateBySymbol = {};
        const dpSheetName = workbook.SheetNames.find(n => /other\s*debit/i.test(n));
        if (dpSheetName && workbook.Sheets[dpSheetName]) {
          const dpRows = XLSX.utils.sheet_to_json(workbook.Sheets[dpSheetName], { header: 1, defval: "", raw: true });
          dpRows.forEach(r => {
            if (!Array.isArray(r)) return;
            const partCell = r.find(c => typeof c === "string" && /DP Charges for Sale of\s+/i.test(c));
            if (!partCell) return;
            const symMatch = partCell.match(/DP Charges for Sale of\s+([A-Z0-9._-]+)\s+on\s+/i);
            if (!symMatch) return;
            const sym = symMatch[1].trim().toUpperCase();
            const partIdx = r.indexOf(partCell);
            const rawPostDate = r[partIdx + 1];
            const parsed = parseZerodhaTradeDate(rawPostDate);
            if (parsed && parsed.tradeDate) {
              if (!saleDateBySymbol[sym]) saleDateBySymbol[sym] = [];
              saleDateBySymbol[sym].push(parsed.tradeDate);
            }
          });
          Object.keys(saleDateBySymbol).forEach(sym => saleDateBySymbol[sym].sort().reverse());
        }

        processZerodhaTradebookRows(rows, "Excel", saleDateBySymbol);
      } catch (err) {
        console.error(err);
        showToast("Error parsing Zerodha Excel: " + err.message, "error");
      }
    };
    reader.readAsArrayBuffer(file);
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const text = String(e.target.result || "").replace(/^\uFEFF/, "");
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
      const rows = lines.map(l => parseCSVLine(l));
      processZerodhaTradebookRows(rows, "CSV");
    } catch (err) {
      console.error(err);
      showToast("Error parsing Zerodha CSV: " + err.message, "error");
    }
  };
  reader.readAsText(file);
}

// =================== THEME MANAGEMENT (LIGHT / DARK) ===================

function initTheme() {
  const savedTheme = safeStorageGet(STORAGE_KEY_THEME) || "dark";
  applyTheme(savedTheme);

  const toggleBtn = document.getElementById("themeToggleBtn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const isCurrentlyDark = document.documentElement.classList.contains("dark");
      applyTheme(isCurrentlyDark ? "light" : "dark");
      renderCharts();
    });
  }
}

function applyTheme(theme) {
  const sunIcon = document.getElementById("themeIconSun");
  const moonIcon = document.getElementById("themeIconMoon");

  if (theme === "dark") {
    document.documentElement.classList.add("dark");
    if (sunIcon) sunIcon.classList.remove("hidden");
    if (moonIcon) moonIcon.classList.add("hidden");
  } else {
    document.documentElement.classList.remove("dark");
    if (sunIcon) sunIcon.classList.add("hidden");
    if (moonIcon) moonIcon.classList.remove("hidden");
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", theme === "dark" ? "#0b0f17" : "#ffffff");
  }
  safeStorageSet(STORAGE_KEY_THEME, theme);
}

// =================== CROSS-DEVICE CLOUD SYNC MODULE (FIREBASE) ===================

const cloudSyncModal = document.getElementById("cloudSyncModal");
const cloudSyncForm = document.getElementById("cloudSyncForm");
const cloudFirebaseDbUrl = document.getElementById("cloudFirebaseDbUrl");
const cloudSyncStatusDot = document.getElementById("cloudSyncStatusDot");
const cloudSyncMenuDotMobile = document.getElementById("cloudSyncMenuDotMobile");
const cloudSyncMenuBadge = document.getElementById("cloudSyncMenuBadge");
const cloudModalStatusBadge = document.getElementById("cloudModalStatusBadge");
const cloudLiveDot = document.getElementById("cloudLiveDot");
const cloudLiveTitle = document.getElementById("cloudLiveTitle");
const cloudLiveSubtitle = document.getElementById("cloudLiveSubtitle");
const btnDisconnectCloud = document.getElementById("btnDisconnectCloud");
const btnPushToCloudNow = document.getElementById("btnPushToCloudNow");

let cloudDbInstance = null;
let cloudSyncRef = null;
let cloudConnRef = null;
let currentCloudUrl = "";
let isApplyingCloudUpdate = false;
let lastSyncedTimestamp = 0;
let lastAppliedRemoteKey = "";

function loadCloudConfig() {
  try {
    const raw = safeStorageGet(STORAGE_KEY_CLOUD_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { dbUrl: typeof parsed?.dbUrl === "string" ? parsed.dbUrl.trim() : "" };
    }
  } catch (e) {
    console.warn("Failed to load cloud config:", e);
  }
  return { dbUrl: "" };
}

function saveCloudConfig(cfg) {
  safeStorageSet(STORAGE_KEY_CLOUD_CONFIG, JSON.stringify({ dbUrl: cfg.dbUrl || "" }));
}

function isValidFirebaseDbUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith(".firebaseio.com") || host.endsWith(".firebasedatabase.app");
  } catch {
    return false;
  }
}

function getOrCreateDeviceId() {
  let id = safeStorageGet(STORAGE_KEY_DEVICE_ID);
  if (!id) {
    id = generateId("dev");
    safeStorageSet(STORAGE_KEY_DEVICE_ID, id);
  }
  return id;
}

function updateCloudDisconnectVisibility() {
  if (!btnDisconnectCloud) return;
  const cfg = loadCloudConfig();
  btnDisconnectCloud.classList.toggle("hidden", !cfg.dbUrl && !cloudSyncRef);
}

function updateCloudUIStatus(status, text) {
  if (status === "connected") {
    if (cloudSyncStatusDot) cloudSyncStatusDot.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
    if (cloudSyncMenuDotMobile) cloudSyncMenuDotMobile.className = "w-2 h-2 rounded-full bg-emerald-500 animate-pulse absolute top-1 right-1 md:hidden";
    if (cloudSyncMenuBadge) {
      cloudSyncMenuBadge.className = "text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-semibold";
      cloudSyncMenuBadge.textContent = "Live";
    }
    if (cloudModalStatusBadge) {
      cloudModalStatusBadge.className = "text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-semibold";
      cloudModalStatusBadge.textContent = "Live Cloud Connected";
    }
    if (cloudLiveDot) cloudLiveDot.className = "w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse";
    if (cloudLiveTitle) cloudLiveTitle.textContent = "Real-Time Cloud Sync Active";
    if (cloudLiveSubtitle) cloudLiveSubtitle.textContent = text || "Devices sync automatically on trade changes";
    if (btnPushToCloudNow) btnPushToCloudNow.classList.remove("hidden");
  } else if (status === "connecting") {
    if (cloudSyncStatusDot) cloudSyncStatusDot.className = "w-2 h-2 rounded-full bg-amber-400";
    if (cloudSyncMenuDotMobile) cloudSyncMenuDotMobile.className = "w-2 h-2 rounded-full bg-amber-400 absolute top-1 right-1 md:hidden";
    if (cloudSyncMenuBadge) {
      cloudSyncMenuBadge.className = "text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400 font-mono";
      cloudSyncMenuBadge.textContent = "Connecting";
    }
    if (cloudModalStatusBadge) {
      cloudModalStatusBadge.className = "text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 font-mono";
      cloudModalStatusBadge.textContent = "Connecting...";
    }
    if (cloudLiveDot) cloudLiveDot.className = "w-2.5 h-2.5 rounded-full bg-amber-400";
    if (cloudLiveTitle) cloudLiveTitle.textContent = "Connecting to Firebase...";
    if (cloudLiveSubtitle) cloudLiveSubtitle.textContent = text || "Establishing connection...";
    if (btnPushToCloudNow) btnPushToCloudNow.classList.add("hidden");
  } else {
    if (cloudSyncStatusDot) cloudSyncStatusDot.className = "w-2 h-2 rounded-full bg-slate-400";
    if (cloudSyncMenuDotMobile) cloudSyncMenuDotMobile.className = "w-2 h-2 rounded-full bg-slate-400 absolute top-1 right-1 md:hidden";
    if (cloudSyncMenuBadge) {
      cloudSyncMenuBadge.className = "text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400 font-mono";
      cloudSyncMenuBadge.textContent = "Offline";
    }
    if (cloudModalStatusBadge) {
      cloudModalStatusBadge.className = "text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono";
      cloudModalStatusBadge.textContent = "Offline";
    }
    if (cloudLiveDot) cloudLiveDot.className = "w-2.5 h-2.5 rounded-full bg-slate-400";
    if (cloudLiveTitle) cloudLiveTitle.textContent = "Device Offline / Local Only";
    if (cloudLiveSubtitle) cloudLiveSubtitle.textContent = text || "Connect a Firebase Realtime Database to auto-sync";
    if (btnPushToCloudNow) btnPushToCloudNow.classList.add("hidden");
  }
  updateCloudDisconnectVisibility();
}

function openCloudSyncModal() {
  const cfg = loadCloudConfig();
  if (cloudFirebaseDbUrl) cloudFirebaseDbUrl.value = cfg.dbUrl || "";
  updateCloudDisconnectVisibility();
  openModalElement(cloudSyncModal, cloudFirebaseDbUrl);
}

function closeCloudSyncModal() {
  closeModalElement(cloudSyncModal);
}

async function detachCloudSync({ clearApp = false } = {}) {
  if (cloudSyncRef) {
    cloudSyncRef.off();
    cloudSyncRef = null;
  }
  if (cloudConnRef) {
    cloudConnRef.off();
    cloudConnRef = null;
  }
  cloudDbInstance = null;
  lastSyncedTimestamp = 0;
  lastAppliedRemoteKey = "";

  if (clearApp && typeof firebase !== "undefined") {
    const existing = firebase.apps.find(a => a.name === "SwinglyticsSyncApp");
    if (existing) {
      try {
        await existing.delete();
      } catch (e) {
        console.warn("Could not delete Firebase app:", e);
      }
    }
    currentCloudUrl = "";
  }
}

async function pushStateToCloud() {
  if (!cloudSyncRef || isApplyingCloudUpdate) return false;
  try {
    const payload = {
      appState,
      updatedAt: Date.now(),
      clientDeviceId: getOrCreateDeviceId()
    };
    lastSyncedTimestamp = payload.updatedAt;
    await cloudSyncRef.set(payload);
    return true;
  } catch (err) {
    console.error("Cloud push failed:", err);
    showToast("Cloud sync push failed: " + (err?.message || "network error"), "error");
    return false;
  }
}

function applyIncomingCloudData(data) {
  const incomingRaw = data?.appState;
  if (!incomingRaw || typeof incomingRaw !== "object") return false;

  // Firebase strips empty arrays, so normalize missing trades to []
  const normalized = normalizeState({
    settings: incomingRaw.settings || {},
    trades: Array.isArray(incomingRaw.trades) ? incomingRaw.trades : []
  });

  isApplyingCloudUpdate = true;
  try {
    appState = normalized;
    lastSyncedTimestamp = data.updatedAt || Date.now();
    lastAppliedRemoteKey = `${data.updatedAt || ""}_${data.clientDeviceId || ""}`;
    saveState(true);
  } finally {
    isApplyingCloudUpdate = false;
  }

  const timeStr = new Date(lastSyncedTimestamp).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  updateCloudUIStatus("connected", `Synced at ${timeStr}`);

  if (appState.trades.some(t => t.status === "OPEN")) {
    refreshAllOpenPrices({ silent: true });
  }
  return true;
}

async function initCloudSync({ isUserInitiated = false } = {}) {
  const cfg = loadCloudConfig();
  if (!cfg.dbUrl) {
    updateCloudUIStatus("offline");
    return false;
  }

  if (!isValidFirebaseDbUrl(cfg.dbUrl)) {
    updateCloudUIStatus("offline", "Invalid Firebase Database URL");
    if (isUserInitiated) {
      showToast("URL must be https://*.firebaseio.com or https://*.firebasedatabase.app", "error");
    }
    return false;
  }

  if (typeof firebase === "undefined") {
    updateCloudUIStatus("offline", "Firebase SDK not available (offline?)");
    return false;
  }

  try {
    updateCloudUIStatus("connecting");
    const appName = "SwinglyticsSyncApp";
    const urlChanged = currentCloudUrl && currentCloudUrl !== cfg.dbUrl;
    await detachCloudSync({ clearApp: urlChanged });

    let app = firebase.apps.find(a => a.name === appName);
    if (!app) {
      app = firebase.initializeApp({ databaseURL: cfg.dbUrl }, appName);
    }
    currentCloudUrl = cfg.dbUrl;
    cloudDbInstance = app.database();
    cloudSyncRef = cloudDbInstance.ref("swinglytics/shared_state");

    // Step 1: Pull existing snapshot FIRST before deciding to push or pull
    const snapshot = await cloudSyncRef.once("value");
    const remoteData = snapshot.val();
    const myDeviceId = getOrCreateDeviceId();

    if (!remoteData || !remoteData.appState) {
      // Remote node is empty — safe to seed with local state
      const pushed = await pushStateToCloud();
      if (!pushed) {
        updateCloudUIStatus("offline", "Could not initialize remote DB");
        return false;
      }
      updateCloudUIStatus("connected", "Initialized cloud backup with local data");
    } else if (isUserInitiated && !isSamplePortfolio(appState)) {
      const remoteCount = Array.isArray(remoteData.appState.trades) ? remoteData.appState.trades.length : 0;
      const localCount = appState.trades.length;
      const useCloud = await showConfirmDialog({
        title: "Existing Cloud Data Found",
        message: `Cloud has ${remoteCount} ${pluralize(remoteCount, "trade")} and this device has ${localCount} ${pluralize(localCount, "trade")}.\n\nClick "Use Cloud Data" to pull cloud trades here, or "Keep Local" to overwrite cloud.`,
        confirmText: "Use Cloud Data",
        cancelText: "Keep Local"
      });
      if (useCloud) {
        applyIncomingCloudData(remoteData);
      } else {
        await pushStateToCloud();
      }
    } else {
      // Fresh/sample device or auto-boot: pull cloud state instead of overwriting
      applyIncomingCloudData(remoteData);
    }

    // Step 2: Monitor real connection status via .info/connected
    cloudConnRef = cloudDbInstance.ref(".info/connected");
    cloudConnRef.on("value", (connSnap) => {
      if (connSnap.val() === true) {
        updateCloudUIStatus("connected");
      } else {
        updateCloudUIStatus("offline", "Disconnected — waiting for network...");
      }
    });

    // Step 3: Attach live realtime listener
    cloudSyncRef.on("value", (snap) => {
      const data = snap.val();
      if (!data || !data.appState) return;
      const remoteKey = `${data.updatedAt || ""}_${data.clientDeviceId || ""}`;
      if (remoteKey && remoteKey === lastAppliedRemoteKey) return;
      if (data.updatedAt && data.updatedAt === lastSyncedTimestamp && data.clientDeviceId === myDeviceId) {
        return;
      }
      if (data.updatedAt && data.updatedAt < lastSyncedTimestamp) {
        return;
      }
      applyIncomingCloudData(data);
    }, (error) => {
      console.error("Firebase Realtime listener error:", error);
      updateCloudUIStatus("offline", "Sync error: " + error.message);
      showToast("Cloud sync error: " + error.message, "error");
    });

    return true;
  } catch (err) {
    console.error("Firebase init failed:", err);
    updateCloudUIStatus("offline", "Connection error: " + err.message);
    if (isUserInitiated) {
      showToast("Could not connect to Firebase: " + err.message, "error");
    }
    return false;
  }
}

async function handleCloudSave(e) {
  if (e) e.preventDefault();
  const dbUrl = (cloudFirebaseDbUrl?.value || "").trim().replace(/\/+$/, "");
  if (!isValidFirebaseDbUrl(dbUrl)) {
    showToast("Enter a valid Firebase RTDB URL (https://*.firebaseio.com or *.firebasedatabase.app).", "error", { duration: 5000 });
    cloudFirebaseDbUrl?.focus();
    return;
  }
  saveCloudConfig({ dbUrl });
  const ok = await initCloudSync({ isUserInitiated: true });
  if (ok) {
    closeCloudSyncModal();
    showToast("Realtime Cloud Sync connected.", "success");
  }
}

async function handleCloudDisconnect() {
  const ok = await showConfirmDialog({
    title: "Disconnect Cloud Sync",
    message: "Your trades stay safely saved locally on this device.",
    confirmText: "Disconnect",
    danger: true
  });
  if (!ok) return;
  await detachCloudSync({ clearApp: true });
  saveCloudConfig({ dbUrl: "" });
  updateCloudUIStatus("offline");
  closeCloudSyncModal();
  showToast("Cloud Sync disconnected (local offline mode).", "info");
}

// =================== FILTER & SORT CONTROLS ===================

function setFilter(filter, activeBtn) {
  activeFilter = filter;
  const tabs = [
    document.getElementById("tabAll"),
    document.getElementById("tabOpen"),
    document.getElementById("tabProfit"),
    document.getElementById("tabLoss")
  ];

  tabs.forEach(btn => {
    if (!btn) return;
    const isActive = btn === activeBtn;
    btn.setAttribute("aria-pressed", String(isActive));
    btn.classList.toggle("bg-emerald-500", isActive);
    btn.classList.toggle("text-slate-950", isActive);
    btn.classList.toggle("font-semibold", isActive);
    btn.classList.toggle("text-slate-600", !isActive);
    btn.classList.toggle("dark:text-slate-400", !isActive);
    btn.classList.toggle("hover:text-slate-900", !isActive);
    btn.classList.toggle("dark:hover:text-white", !isActive);
  });

  renderTable(calculateSummary());
}

// =================== EVENT LISTENERS & DELEGATION ===================

function wireEventListeners() {
  const on = (id, event, handler) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
  };

  // Logo click resets filters to ALL
  on("navBrandLogo", "click", () => {
    selectedMonth = "ALL";
    selectedStrategy = "ALL";
    selectedPartner = "ALL";
    activeFilter = "ALL";
    const sInput = document.getElementById("searchTradeInput");
    if (sInput) sInput.value = "";
    renderAll();
  });

  // Sample banner & empty state CTAs
  on("btnDismissSampleBanner", "click", () => {
    appState.settings.sampleDataDismissed = true;
    appState.settings.isSample = false;
    saveState();
  });
  on("btnSampleStartFresh", "click", clearAllTrades);
  on("btnClearAllTrades", "click", () => {
    closeDataMenu();
    clearAllTrades();
  });
  on("btnMenuManageStrategies", "click", () => {
    closeDataMenu();
    openStrategyModal();
  });
  on("btnEmptyAddTrade", "click", () => openTradeModal());
  on("btnEmptyImportZerodha", "click", () => {
    document.getElementById("importZerodhaInput")?.click();
  });
  on("btnEmptyLoadSample", "click", () => {
    appState = cloneDefaultState();
    selectedMonth = "ALL";
    calendarCurrentDate = getInitialCalendarDate();
    saveState();
    showToast("Sample trades loaded.", "success");
  });

  // Trade modal
  on("btnOpenTradeModal", "click", () => openTradeModal());
  on("btnQuickAddTrade", "click", () => openTradeModal());
  on("btnCloseTradeModal", "click", closeTradeModal);
  on("btnCancelTradeModal", "click", closeTradeModal);
  if (tradeForm) tradeForm.addEventListener("submit", handleTradeFormSubmit);
  if (tradeStatusSelect) tradeStatusSelect.addEventListener("change", syncTradeStatusFields);

  ["tradeQty", "tradeEntryPrice", "tradeExitPrice", "tradeStopLoss", "tradeTarget"].forEach(id => {
    on(id, "input", updateModalCalculation);
  });

  on("btnSizeRisk1", "click", () => autoSizeQuantity(1));
  on("btnSizeRisk2", "click", () => autoSizeQuantity(2));
  on("btnSizeRiskCustom", "click", () => autoSizeQuantity("custom"));

  if (tradeP1Share) {
    tradeP1Share.addEventListener("input", () => {
      const val = parseFloat(tradeP1Share.value);
      if (Number.isFinite(val) && tradeP2Share) {
        const clamped = Math.min(100, Math.max(0, val));
        tradeP2Share.value = String(Number((100 - clamped).toFixed(2)));
      }
    });
    tradeP1Share.addEventListener("blur", () => {
      const val = parseFloat(tradeP1Share.value);
      const clamped = Number.isFinite(val) ? Math.min(100, Math.max(0, val)) : 100;
      tradeP1Share.value = String(clamped);
      if (tradeP2Share) tradeP2Share.value = String(Number((100 - clamped).toFixed(2)));
    });
  }

  const presetElem = document.getElementById("tradeStrategyPreset");
  const stratElem = document.getElementById("tradeStrategy");
  if (presetElem && stratElem) {
    presetElem.addEventListener("change", (e) => {
      if (e.target.value === "__MANAGE__") {
        openStrategyModal();
        presetElem.value = stratElem.value || "";
      } else if (e.target.value) {
        stratElem.value = e.target.value;
      }
    });
  }

  // Strategy modal
  on("btnOpenStrategyModal", "click", openStrategyModal);
  on("btnCloseStrategyModal", "click", closeStrategyModal);
  on("btnDoneStrategyModal", "click", closeStrategyModal);
  on("btnAddStrategy", "click", addNewStrategy);
  on("newStrategyInput", "keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addNewStrategy();
    }
  });
  const stratList = document.getElementById("strategyListContainer");
  if (stratList) {
    stratList.addEventListener("click", (e) => {
      const btn = e.target.closest('button[data-action="delete-strategy"]');
      if (!btn) return;
      const idx = parseInt(btn.getAttribute("data-idx"), 10);
      if (!isNaN(idx)) deleteStrategy(idx);
    });
  }

  // Capital modal
  on("btnOpenCapitalModal", "click", openCapitalModal);
  on("btnCloseCapitalModal", "click", closeCapitalModal);
  on("btnCancelCapitalModal", "click", closeCapitalModal);
  on("btnOpenCapitalMobile", "click", () => {
    closeDataMenu();
    openCapitalModal();
  });
  if (capitalForm) capitalForm.addEventListener("submit", handleCapitalFormSubmit);

  // Quick Close modal
  on("btnCloseQuickCloseModal", "click", closeQuickCloseModal);
  on("btnCancelQuickClose", "click", closeQuickCloseModal);
  on("qcExitPrice", "input", updateQuickCloseCalculation);
  on("qcExitDate", "input", updateQuickCloseCalculation);
  const qcForm = document.getElementById("quickCloseForm");
  if (qcForm) {
    qcForm.addEventListener("submit", (e) => {
      e.preventDefault();
      confirmQuickClose();
    });
  } else {
    on("btnConfirmQuickClose", "click", confirmQuickClose);
  }

  // Day trades modal
  on("btnCloseDayTradesModal", "click", closeDayTradesModal);
  on("btnDoneDayTradesModal", "click", closeDayTradesModal);

  // Help modal (optional if added in index.html)
  on("btnOpenHelpModal", "click", () => openModalElement(document.getElementById("helpModal")));
  on("btnCloseHelpModal", "click", () => closeModalElement(document.getElementById("helpModal")));
  on("btnDoneHelpModal", "click", () => closeModalElement(document.getElementById("helpModal")));

  // Calendar navigation (setDate(1) prevents 31st-of-month rollover)
  on("btnCalPrevMonth", "click", () => {
    calendarCurrentDate.setDate(1);
    calendarCurrentDate.setMonth(calendarCurrentDate.getMonth() - 1);
    renderTradingCalendar();
  });
  on("btnCalNextMonth", "click", () => {
    calendarCurrentDate.setDate(1);
    calendarCurrentDate.setMonth(calendarCurrentDate.getMonth() + 1);
    renderTradingCalendar();
  });
  on("btnCalToday", "click", () => {
    const now = new Date();
    calendarCurrentDate = new Date(now.getFullYear(), now.getMonth(), 1);
    renderTradingCalendar();
  });

  // View mode toggle
  on("btnViewCards", "click", () => setViewMode("cards"));
  on("btnViewTable", "click", () => setViewMode("table"));

  // Month dropdown + delegation
  on("monthDropdownBtn", "click", (e) => {
    e.stopPropagation();
    toggleMonthDropdown();
    if (typeof lucide !== "undefined") lucide.createIcons();
  });
  const monthMenu = document.getElementById("monthDropdownMenu");
  if (monthMenu) {
    monthMenu.addEventListener("click", (e) => {
      const btn = e.target.closest(".month-option-btn");
      if (!btn) return;
      selectedMonth = btn.getAttribute("data-value") || "ALL";
      if (selectedMonth !== "ALL") {
        const [y, m] = selectedMonth.split("-").map(Number);
        if (y && m) calendarCurrentDate = new Date(y, m - 1, 1);
      }
      closeMonthDropdown();
      renderAll();
    });
  }
  on("monthFilterSelect", "change", (e) => {
    selectedMonth = e.target.value;
    renderAll();
  });

  // Search, clear search, Strategy/Partner filters
  on("searchTradeInput", "input", () => renderTable(calculateSummary()));
  on("btnClearSearch", "click", () => {
    const sInput = document.getElementById("searchTradeInput");
    if (sInput) {
      sInput.value = "";
      sInput.focus();
    }
    renderTable(calculateSummary());
  });
  on("filterStrategySelect", "change", (e) => {
    selectedStrategy = e.target.value || "ALL";
    renderTable(calculateSummary());
  });
  on("filterPartnerSelect", "change", (e) => {
    selectedPartner = e.target.value || "ALL";
    renderTable(calculateSummary());
  });

  // Status filter tabs
  on("tabAll", "click", () => setFilter("ALL", document.getElementById("tabAll")));
  on("tabOpen", "click", () => setFilter("OPEN", document.getElementById("tabOpen")));
  on("tabProfit", "click", () => setFilter("PROFIT", document.getElementById("tabProfit")));
  on("tabLoss", "click", () => setFilter("LOSS", document.getElementById("tabLoss")));

  // Sortable table headers
  document.querySelectorAll("th[data-sort]").forEach(th => {
    th.classList.add("cursor-pointer", "select-none", "hover:text-emerald-600", "dark:hover:text-emerald-400");
    th.addEventListener("click", () => {
      const key = th.getAttribute("data-sort");
      if (!key) return;
      if (sortState.key !== key) {
        sortState = { key, dir: "asc" };
      } else if (sortState.dir === "asc") {
        sortState = { key, dir: "desc" };
      } else {
        sortState = { key: null, dir: "asc" };
      }
      renderTable(calculateSummary());
    });
  });

  // Delegated actions + click-to-edit on Table & Cards
  const handleTradeListClick = (e) => {
    if (e.target.closest("a")) return;
    const actionBtn = e.target.closest("button[data-action]");
    if (actionBtn) {
      const action = actionBtn.getAttribute("data-action");
      const id = actionBtn.getAttribute("data-id");
      if (!id) return;
      if (action === "close") openQuickCloseModal(id);
      else if (action === "edit") openTradeModal(id);
      else if (action === "delete") deleteTrade(id);
      else if (action === "reopen") reopenTrade(id);
      return;
    }
    const rowOrCard = e.target.closest("[data-trade-id]");
    if (rowOrCard) {
      openTradeModal(rowOrCard.getAttribute("data-trade-id"));
    }
  };
  const tbody = document.getElementById("tradeTableBody");
  if (tbody) tbody.addEventListener("click", handleTradeListClick);
  const cardsContainer = document.getElementById("tradeCardsContainer");
  if (cardsContainer) cardsContainer.addEventListener("click", handleTradeListClick);

  // Live CMP refresh
  on("btnRefreshCMP", "click", () => refreshAllOpenPrices());

  // Data menu dropdown
  on("btnDataMenu", "click", (e) => {
    e.stopPropagation();
    closeMonthDropdown();
    const dd = document.getElementById("dataMenuDropdown");
    const btn = document.getElementById("btnDataMenu");
    if (!dd) return;
    const open = dd.classList.contains("hidden");
    dd.classList.toggle("hidden", !open);
    if (btn) btn.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("click", (e) => {
    const monthContainer = document.getElementById("monthDropdownContainer");
    if (monthContainer && !monthContainer.contains(e.target)) closeMonthDropdown();
    const dd = document.getElementById("dataMenuDropdown");
    const ddBtn = document.getElementById("btnDataMenu");
    if (dd && ddBtn && !dd.contains(e.target) && !ddBtn.contains(e.target)) closeDataMenu();
  });

  // Export / Import / Reset
  on("btnExportJSON", "click", () => {
    closeDataMenu();
    exportJSON();
  });
  on("btnExportCSV", "click", () => {
    closeDataMenu();
    exportCSV();
  });
  on("importFileInput", "change", (e) => {
    closeDataMenu();
    if (e.target.files.length > 0) {
      importJSON(e.target.files[0]);
      e.target.value = "";
    }
  });
  on("importZerodhaInput", "change", (e) => {
    closeDataMenu();
    if (e.target.files.length > 0) {
      importZerodhaCSV(e.target.files[0]);
      e.target.value = "";
    }
  });
  on("btnResetData", "click", async () => {
    closeDataMenu();
    const ok = await showConfirmDialog({
      title: "Reset to Sample Data",
      message: `Replace all current trades and settings with the default sample portfolio?${cloudSyncRef ? "\n\nThis will also overwrite Firebase Cloud Sync." : ""}`,
      confirmText: "Reset",
      danger: true
    });
    if (!ok) return;
    flushPendingDelete();
    appState = cloneDefaultState();
    livePrices = createEmptyMap();
    lastCmpRefreshAt = null;
    selectedMonth = "ALL";
    selectedStrategy = "ALL";
    selectedPartner = "ALL";
    calendarCurrentDate = getInitialCalendarDate();
    saveState();
    showToast("Reset to sample data.", "info");
  });

  // Cloud Sync listeners
  on("btnOpenCloudSync", "click", openCloudSyncModal);
  on("btnCloudSyncMenuItem", "click", () => {
    closeDataMenu();
    openCloudSyncModal();
  });
  on("btnCloseCloudSyncModal", "click", closeCloudSyncModal);
  on("btnCancelCloudSync", "click", closeCloudSyncModal);
  if (cloudSyncForm) {
    cloudSyncForm.addEventListener("submit", handleCloudSave);
  } else {
    on("btnSaveCloudSync", "click", handleCloudSave);
  }
  on("btnDisconnectCloud", "click", handleCloudDisconnect);
  on("btnPushToCloudNow", "click", async () => {
    const pushed = await pushStateToCloud();
    if (pushed) showToast("All latest data synced to cloud.", "success");
  });

  // Global keyboard shortcuts (when not typing or inside a modal)
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || modalStack.length > 0) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      openTradeModal();
    } else if (e.key === "/") {
      const searchEl = document.getElementById("searchTradeInput");
      if (searchEl) {
        e.preventDefault();
        searchEl.focus();
      }
    } else if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      refreshAllOpenPrices();
    }
  });

  // Flush deferred cloud delete if tab closes/hides
  window.addEventListener("beforeunload", flushPendingDelete);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingDelete();
  });

  wireModalBackdropAndTrap();
}

async function clearAllTrades() {
  const ok = await showConfirmDialog({
    title: "Clear All Trades",
    message: `Remove all ${appState.trades.length} ${pluralize(appState.trades.length, "trade")} and start with a blank portfolio? Your partner profiles and strategies will be kept.${cloudSyncRef ? "\n\nThis will also update Firebase Cloud Sync." : ""}`,
    confirmText: "Clear All Trades",
    danger: true
  });
  if (!ok) return;
  flushPendingDelete();
  appState.trades = [];
  appState.settings.sampleDataDismissed = true;
  appState.settings.isSample = false;
  livePrices = createEmptyMap();
  lastCmpRefreshAt = null;
  selectedMonth = "ALL";
  selectedStrategy = "ALL";
  selectedPartner = "ALL";
  saveState();
  showToast("All trades cleared. Ready to start fresh!", "success");
}

// =================== BOOTSTRAP & PWA ===================

let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

window.addEventListener("DOMContentLoaded", () => {
  initTheme();
  wireEventListeners();
  renderAll();
  if (appState.trades.some(t => t.status === "OPEN")) {
    refreshAllOpenPrices({ silent: true });
  }
  initCloudSync();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.log("Service Worker notice:", err);
    });
  }
});
