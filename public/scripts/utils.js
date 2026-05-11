export function showToast(message, options = {}) {
  const toastStack = ensureToastStack();
  const toast = document.createElement("div");
  const title = document.createElement("div");
  const body = document.createElement("div");
  const variant = options.variant || "default";

  toast.className = `toast ${variant}`.trim();
  title.className = "toast-title";
  body.className = "toast-message";

  title.textContent = options.title || inferToastTitle(variant);
  body.textContent = message;

  toast.append(title, body);
  toastStack.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(12px)";
    toast.style.transition = "opacity 180ms ease, transform 180ms ease";
  }, options.duration ? Math.max(1200, options.duration - 180) : 3820);

  window.setTimeout(() => {
    toast.remove();
  }, options.duration || 4000);
}

function ensureToastStack() {
  let container = document.querySelector(".toast-stack");
  if (container) {
    return container;
  }

  container = document.createElement("div");
  container.className = "toast-stack";
  document.body.appendChild(container);
  return container;
}

function inferToastTitle(variant) {
  if (variant === "error") {
    return "Something needs attention";
  }
  if (variant === "success") {
    return "Done";
  }
  return "Notice";
}

export function normalizeCode(value) {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function buildLoginCodeCandidates(value) {
  const normalized = normalizeCode(value);
  const stripped = normalized.replace(/[^A-Z0-9]/g, "");
  const candidates = new Set();

  if (normalized) {
    candidates.add(normalized);
  }

  if (stripped) {
    candidates.add(stripped);
  }

  if (stripped.length > 4) {
    const prefix = stripped.slice(0, -4);
    const digits = stripped.slice(-4);
    candidates.add(`${prefix}-${digits}`);
  }

  return [...candidates];
}

export function buildEntryCode(prefix = "MEM") {
  const cleanPrefix = (prefix || "MEM").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase() || "MEM";
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `${cleanPrefix}-${digits}`;
}

export function sortEntriesByNumber(entries) {
  return [...entries].sort((a, b) => {
    const aValue = Number.isInteger(a.pickedNumber) ? a.pickedNumber : Number.MAX_SAFE_INTEGER;
    const bValue = Number.isInteger(b.pickedNumber) ? b.pickedNumber : Number.MAX_SAFE_INTEGER;
    return aValue - bValue;
  });
}

export function formatSlotLabel(slotLabel) {
  return slotLabel?.trim() || "Main Slot";
}
