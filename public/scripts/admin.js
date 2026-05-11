import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { auth, db } from "./firebase.js";
import { buildEntryCode, formatSlotLabel, showToast, sortEntriesByNumber } from "./utils.js";

const SUPER_ADMIN_EMAIL = "amanyamicheal770@gmail.com";

const adminAuthCard = document.querySelector("#adminAuthCard");
const adminApp = document.querySelector("#adminApp");
const adminLoginForm = document.querySelector("#adminLoginForm");
const adminSignOutBtn = document.querySelector("#adminSignOutBtn");
const adminRoleText = document.querySelector("#adminRoleText");
const settingsForm = document.querySelector("#settingsForm");
const entryForm = document.querySelector("#entryForm");
const entriesTableBody = document.querySelector("#entriesTableBody");
const exportCsvBtn = document.querySelector("#exportCsvBtn");
const entryDialog = document.querySelector("#entryDialog");
const entryEditForm = document.querySelector("#entryEditForm");
const cancelEditBtn = document.querySelector("#cancelEditBtn");
const entryManagementPanel = document.querySelector("#entryManagementPanel");
const adminAccessPanel = document.querySelector("#adminAccessPanel");
const adminAccessForm = document.querySelector("#adminAccessForm");
const adminAccessTableBody = document.querySelector("#adminAccessTableBody");
const auditLogsPanel = document.querySelector("#auditLogsPanel");
const auditLogsTableBody = document.querySelector("#auditLogsTableBody");
const entriesCardList = document.querySelector("#entriesCardList");
const auditLogsCardList = document.querySelector("#auditLogsCardList");

const statTotalEntries = document.querySelector("#statTotalEntries");
const statSpunEntries = document.querySelector("#statSpunEntries");
const statSpinStatus = document.querySelector("#statSpinStatus");
const statMaxNumbers = document.querySelector("#statMaxNumbers");
const overviewCycleName = document.querySelector("#overviewCycleName");
const overviewCycleMeta = document.querySelector("#overviewCycleMeta");
const overviewSpinBadge = document.querySelector("#overviewSpinBadge");
const overviewCurrencyBadge = document.querySelector("#overviewCurrencyBadge");

const cycleNameInput = document.querySelector("#cycleName");
const monthlyContributionInput = document.querySelector("#monthlyContribution");
const currencyInput = document.querySelector("#currency");
const maxNumberInput = document.querySelector("#maxNumber");
const spinStatusInput = document.querySelector("#spinStatus");
const resultsVisibilityInput = document.querySelector("#resultsVisibility");
const editMemberNameInput = document.querySelector("#editMemberName");
const editSlotLabelInput = document.querySelector("#editSlotLabel");
const editPhoneInput = document.querySelector("#editPhone");
const adminAccessNameInput = document.querySelector("#adminAccessName");
const adminAccessEmailInput = document.querySelector("#adminAccessEmail");
const adminAccessUidInput = document.querySelector("#adminAccessUid");
const adminAccessRoleInput = document.querySelector("#adminAccessRole");

let entriesCache = [];
let adminUsersCache = [];
let auditLogsCache = [];
let settingsCache = {
  cycleName: "Current Cycle",
  currency: "UGX",
  monthlyContribution: 10000,
  maxNumber: 13,
  spinStatus: "closed",
  resultsVisibility: "visible"
};
let editingEntryCode = "";
let currentAdminUser = null;
let currentAdminRole = "viewer";
let currentAdminPermissions = {
  manageEntries: false,
  manageSettings: false
};

adminLoginForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = document.querySelector("#adminEmail").value.trim();
  const password = document.querySelector("#adminPassword").value;

  try {
    await setPersistence(auth, browserLocalPersistence);
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    showToast(error.message, { variant: "error" });
  }
});

adminSignOutBtn?.addEventListener("click", async () => {
  await signOut(auth);
});

cancelEditBtn?.addEventListener("click", () => {
  entryDialog.close();
  editingEntryCode = "";
});

exportCsvBtn?.addEventListener("click", () => {
  if (!entriesCache.length) {
    showToast("There are no entries to export yet.", { variant: "error" });
    return;
  }

  const rows = [
    ["Member Name", "Slot Label", "Phone", "Login Code", "Spin Status", "Picked Number"]
  ];

  for (const entry of sortEntriesByNumber(entriesCache)) {
    rows.push([
      entry.memberName || "",
      entry.slotLabel || "Main Slot",
      entry.phone || "",
      entry.loginCode || "",
      entry.hasSpun ? "Completed" : "Pending",
      entry.pickedNumber ?? ""
    ]);
  }

  const csv = rows
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeCycleName = (settingsCache.cycleName || "circle-spin-results")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();

  link.href = url;
  link.download = `${safeCycleName || "circle-spin-results"}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast("CSV export is ready.", { variant: "success" });
});

adminAccessForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!isSuperAdmin()) {
    showToast("Only the super admin can add another admin.", { variant: "error" });
    return;
  }

  const uid = adminAccessUidInput.value.trim();
  const email = adminAccessEmailInput.value.trim().toLowerCase();
  const name = adminAccessNameInput.value.trim();
  const role = adminAccessRoleInput.value;

  if (!uid || !email) {
    showToast("Admin UID and email are required.", { variant: "error" });
    return;
  }

  try {
    await setDoc(doc(db, "adminUsers", uid), {
      uid,
      email,
      name,
      role,
      permissions: {
        manageEntries: false,
        manageSettings: false
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }, { merge: true });
    await writeAuditLog("admin_access_saved", uid, `Granted ${role} access to ${email}.`);
    adminAccessForm.reset();
    showToast("Admin access saved.", { variant: "success" });
  } catch (error) {
    showToast(error.message, { variant: "error" });
  }
});

adminAccessTableBody?.addEventListener("click", async (event) => {
  const control = event.target.closest("[data-admin-action]");
  if (!control) {
    return;
  }

  if (!isSuperAdmin()) {
    showToast("Only the super admin can manage admin access.", { variant: "error" });
    return;
  }

  const uid = control.dataset.uid;
  const action = control.dataset.adminAction;
  const targetAdmin = adminUsersCache.find((item) => item.uid === uid);

  if (!targetAdmin) {
    showToast("Admin record not found.", { variant: "error" });
    return;
  }

  if (targetAdmin.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()) {
    showToast("The bootstrap super admin cannot be removed here.", { variant: "error" });
    return;
  }

  if (action === "remove") {
    const confirmed = window.confirm(`Remove admin access for ${targetAdmin.email}?`);
    if (!confirmed) {
      return;
    }

    try {
      await deleteDoc(doc(db, "adminUsers", uid));
      await writeAuditLog("admin_access_removed", uid, `Removed admin access from ${targetAdmin.email}.`);
      showToast("Admin access removed.", { variant: "success" });
    } catch (error) {
      showToast(error.message, { variant: "error" });
    }
    return;
  }

  if (action === "toggle-entry") {
    const nextValue = !(targetAdmin.permissions?.manageEntries === true);
    try {
      await updateDoc(doc(db, "adminUsers", uid), {
        "permissions.manageEntries": nextValue,
        updatedAt: serverTimestamp()
      });
      await writeAuditLog(
        "admin_entry_permission_changed",
        uid,
        `${nextValue ? "Granted" : "Revoked"} participant entry access for ${targetAdmin.email}.`
      );
      showToast(`Participant entry access ${nextValue ? "granted" : "revoked"}.`, { variant: "success" });
    } catch (error) {
      showToast(error.message, { variant: "error" });
    }
    return;
  }

  if (action === "toggle-settings") {
    const nextValue = !(targetAdmin.permissions?.manageSettings === true);
    try {
      await updateDoc(doc(db, "adminUsers", uid), {
        "permissions.manageSettings": nextValue,
        updatedAt: serverTimestamp()
      });
      await writeAuditLog(
        "admin_settings_permission_changed",
        uid,
        `${nextValue ? "Granted" : "Revoked"} cycle settings access for ${targetAdmin.email}.`
      );
      showToast(`Cycle settings access ${nextValue ? "granted" : "revoked"}.`, { variant: "success" });
    } catch (error) {
      showToast(error.message, { variant: "error" });
    }
  }
});

entryEditForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!isSuperAdmin()) {
    showToast("Only the super admin can edit entries.", { variant: "error" });
    return;
  }

  if (!editingEntryCode) {
    showToast("No entry selected.", { variant: "error" });
    return;
  }

  try {
    await updateDoc(doc(db, "entries", editingEntryCode), {
      memberName: editMemberNameInput.value.trim(),
      slotLabel: formatSlotLabel(editSlotLabelInput.value),
      phone: editPhoneInput.value.trim(),
      updatedAt: serverTimestamp()
    });
    const editedEntry = entriesCache.find((item) => item.loginCode === editingEntryCode);
    if (editedEntry?.hasSpun) {
      await setDoc(
        doc(db, "publicResults", editingEntryCode),
        {
          loginCode: editingEntryCode,
          memberName: editMemberNameInput.value.trim(),
          slotLabel: formatSlotLabel(editSlotLabelInput.value),
          pickedNumber: editedEntry.pickedNumber,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
    await writeAuditLog("entry_updated", editingEntryCode, `Updated member details for ${editMemberNameInput.value.trim()}.`);
    entryDialog.close();
    editingEntryCode = "";
    showToast("Entry updated.", { variant: "success" });
  } catch (error) {
    showToast(error.message, { variant: "error" });
  }
});

settingsForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!canCurrentAdminManageSettings()) {
    showToast("You do not have permission to change cycle settings.", { variant: "error" });
    return;
  }
  const typedMaxNumber = Number(maxNumberInput.value || 1);
  const minimumAllowed = Math.max(1, entriesCache.length);
  const desiredMaxNumber = Math.max(typedMaxNumber, minimumAllowed);

  if (desiredMaxNumber !== typedMaxNumber) {
    maxNumberInput.value = String(desiredMaxNumber);
  }

  const payload = {
    cycleName: cycleNameInput.value.trim() || "Current Cycle",
    monthlyContribution: Number(monthlyContributionInput.value || 0),
    currency: currencyInput.value.trim() || "UGX",
    maxNumber: desiredMaxNumber,
    spinStatus: spinStatusInput.value,
    resultsVisibility: resultsVisibilityInput.value,
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, "settings", "currentCycle"), payload, { merge: true });
    await syncNumberPool(desiredMaxNumber);
    await writeAuditLog(
      "settings_updated",
      "currentCycle",
      `Spin status set to ${payload.spinStatus}, receiving order ${payload.resultsVisibility}, and maximum number set to ${desiredMaxNumber}.`
    );
    if (desiredMaxNumber !== typedMaxNumber) {
      showToast(`Cycle settings saved. Maximum number was adjusted to ${desiredMaxNumber} to match active entries.`, { variant: "success" });
    } else {
      showToast("Cycle settings saved.", { variant: "success" });
    }
  } catch (error) {
    showToast(error.message, { variant: "error" });
  }
});

entryForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!canCurrentAdminManageEntries()) {
    showToast("You do not have permission to add participant entries.", { variant: "error" });
    return;
  }

  const memberName = document.querySelector("#memberName").value.trim();
  const slotLabel = formatSlotLabel(document.querySelector("#slotLabel").value);
  const phone = document.querySelector("#memberPhone").value.trim();
  const prefix = document.querySelector("#codePrefix").value.trim() || memberName.slice(0, 3);

  if (!memberName) {
    showToast("Member name is required.", { variant: "error" });
    return;
  }

  let loginCode = buildEntryCode(prefix);
  while (entriesCache.some((entry) => entry.loginCode === loginCode)) {
    loginCode = buildEntryCode(prefix);
  }

  const payload = {
    loginCode,
    memberName,
    slotLabel,
    phone,
    hasSpun: false,
    pickedNumber: null,
    spinOrderLocked: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, "entries", loginCode), payload);
    entryForm.reset();

    const suggestedMax = Math.max(entriesCache.length + 1, Number(maxNumberInput.value || settingsCache.maxNumber || 1));
    if (Number(maxNumberInput.value || 0) < suggestedMax) {
      maxNumberInput.value = String(suggestedMax);
    }

    if (suggestedMax > Number(settingsCache.maxNumber || 0) && canCurrentAdminManageSettings()) {
      await setDoc(
        doc(db, "settings", "currentCycle"),
        {
          maxNumber: suggestedMax,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      await syncNumberPool(suggestedMax);
    }

    if (suggestedMax > Number(settingsCache.maxNumber || 0) && !canCurrentAdminManageSettings()) {
      showToast(
        `Entry saved. A super admin should increase maximum numbers to at least ${suggestedMax} before more spins happen.`,
        { variant: "success" }
      );
      return;
    }

    await writeAuditLog("entry_created", loginCode, `Created entry for ${memberName}.`);
    showToast(`Entry saved. Login code: ${loginCode}`, { variant: "success" });
  } catch (error) {
    showToast(error.message, { variant: "error" });
  }
});

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    adminAuthCard.classList.remove("hidden");
    adminApp.classList.add("hidden");
    adminSignOutBtn.classList.add("hidden");
    adminRoleText.classList.add("hidden");
    return;
  }

  currentAdminUser = user;
  adminAuthCard.classList.add("hidden");
  adminApp.classList.remove("hidden");
  adminSignOutBtn.classList.remove("hidden");
  currentAdminRole = isBootstrapSuperAdmin(user) ? "super_admin" : "viewer";
  renderAdminAccessState();

  try {
    await ensureBootstrapSuperAdmin(user);
  } catch (error) {
    console.error("Bootstrap super admin sync failed:", error);
    if (isBootstrapSuperAdmin(user)) {
      showToast("Signed in, but admin profile sync had a problem. Core access is still available.", { variant: "error" });
    }
  }

  subscribeToAdminData();
});

function subscribeToAdminData() {
  onSnapshot(doc(db, "adminUsers", currentAdminUser.uid), (snapshot) => {
    const data = snapshot.exists() ? snapshot.data() : null;
    currentAdminRole = isBootstrapSuperAdmin(currentAdminUser) ? "super_admin" : data?.role || "viewer";
    currentAdminPermissions = isBootstrapSuperAdmin(currentAdminUser)
      ? { manageEntries: true, manageSettings: true }
      : {
          manageEntries: data?.permissions?.manageEntries === true,
          manageSettings: data?.permissions?.manageSettings === true
        };
    renderAdminAccessState();
  });

  if (isBootstrapSuperAdmin(currentAdminUser)) {
    onSnapshot(query(collection(db, "adminUsers"), orderBy("email")), (snapshot) => {
      adminUsersCache = snapshot.docs.map((item) => item.data());
      renderAdminUsers();
    });

    onSnapshot(query(collection(db, "auditLogs"), orderBy("createdAt", "desc")), (snapshot) => {
      auditLogsCache = snapshot.docs.map((item) => item.data());
      renderAuditLogs();
    });
  }

  onSnapshot(doc(db, "settings", "currentCycle"), (snapshot) => {
    if (snapshot.exists()) {
      settingsCache = { ...settingsCache, ...snapshot.data() };
    }
    renderSettings();
    renderStats();
  });

  onSnapshot(query(collection(db, "entries"), orderBy("memberName")), (snapshot) => {
    entriesCache = snapshot.docs.map((item) => item.data());
    renderEntries();
    renderStats();
  });
}

function renderSettings() {
  cycleNameInput.value = settingsCache.cycleName || "";
  monthlyContributionInput.value = settingsCache.monthlyContribution || "";
  currencyInput.value = settingsCache.currency || "UGX";
  maxNumberInput.value = settingsCache.maxNumber || entriesCache.length || 1;
  spinStatusInput.value = settingsCache.spinStatus || "closed";
  resultsVisibilityInput.value = settingsCache.resultsVisibility || "visible";

  if (overviewCycleName) {
    overviewCycleName.textContent = settingsCache.cycleName || "Current Cycle";
  }
  if (overviewCycleMeta) {
    overviewCycleMeta.textContent = `${entriesCache.length} active entries, contribution ${settingsCache.currency || "UGX"} ${Number(settingsCache.monthlyContribution || 0).toLocaleString()}, results ${settingsCache.resultsVisibility === "hidden" ? "admin only" : "member visible"}.`;
  }
  if (overviewSpinBadge) {
    overviewSpinBadge.textContent = settingsCache.spinStatus === "open" ? "Spin Open" : "Spin Closed";
    overviewSpinBadge.classList.toggle("open", settingsCache.spinStatus === "open");
    overviewSpinBadge.classList.toggle("closed", settingsCache.spinStatus !== "open");
  }
  if (overviewCurrencyBadge) {
    overviewCurrencyBadge.textContent = `${settingsCache.currency || "UGX"} - Max ${settingsCache.maxNumber || 0}`;
  }
}

function renderStats() {
  statTotalEntries.textContent = String(entriesCache.length);
  statSpunEntries.textContent = String(entriesCache.filter((entry) => entry.hasSpun).length);
  statSpinStatus.textContent = settingsCache.spinStatus === "open" ? "Open" : "Closed";
  statMaxNumbers.textContent = String(settingsCache.maxNumber || 0);
}

function renderEntries() {
  const sorted = sortEntriesByNumber(entriesCache);

  if (!sorted.length) {
    entriesTableBody.innerHTML = `<tr><td colspan="7">No entries added yet.</td></tr>`;
    if (entriesCardList) {
      entriesCardList.innerHTML = `<article class="responsive-card"><div class="responsive-card-title">No entries added yet.</div><div class="responsive-card-meta">Create participant slots and the generated access codes will appear here.</div></article>`;
    }
    return;
  }

  entriesTableBody.innerHTML = sorted
    .map((entry) => `
      <tr>
        <td>${entry.memberName}</td>
        <td>${entry.slotLabel || "Main Slot"}</td>
        <td>${entry.phone || "-"}</td>
        <td><code>${entry.loginCode}</code></td>
        <td>${entry.hasSpun ? "Completed" : "Pending"}</td>
        <td>${entry.pickedNumber ?? "-"}</td>
        <td>
          <div class="inline-actions">
            <button class="button secondary small" type="button" data-action="copy-code" data-code="${entry.loginCode}">Copy Code</button>
          </div>
          ${isSuperAdmin() ? `
            <div class="inline-actions">
              <button class="button secondary small" type="button" data-action="edit" data-code="${entry.loginCode}">Edit</button>
              <button class="button ghost small" type="button" data-action="reset" data-code="${entry.loginCode}">Reset Spin</button>
              <button class="button danger small" type="button" data-action="delete" data-code="${entry.loginCode}">Delete</button>
            </div>
          ` : `<span class="muted">View only</span>`}
        </td>
      </tr>
    `)
    .join("");

  if (entriesCardList) {
    entriesCardList.innerHTML = sorted.map((entry) => renderEntryCard(entry)).join("");
  }
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

entriesTableBody?.addEventListener("click", handleEntryAction);
entriesCardList?.addEventListener("click", handleEntryAction);

async function handleEntryAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const code = button.dataset.code;
  const action = button.dataset.action;
  const entry = entriesCache.find((item) => item.loginCode === code);

  if (!entry) {
    showToast("Entry not found.", { variant: "error" });
    return;
  }

  if (action === "copy-code") {
    copyText(entry.loginCode, "Login code copied.");
    return;
  }

  if (action === "edit") {
    if (!isSuperAdmin()) {
      showToast("Viewer admins cannot edit entries.", { variant: "error" });
      return;
    }
    openEditDialog(entry);
    return;
  }

  if (action === "reset") {
    if (!isSuperAdmin()) {
      showToast("Viewer admins cannot reset spins.", { variant: "error" });
      return;
    }
    const confirmed = window.confirm(`Reset the spin for ${entry.memberName}?`);
    if (!confirmed) {
      return;
    }

    try {
      await releaseAssignedNumber(entry.pickedNumber);
      await deleteDoc(doc(db, "publicResults", code));
      await updateDoc(doc(db, "entries", code), {
        hasSpun: false,
        pickedNumber: null,
        spinOrderLocked: false,
        updatedAt: serverTimestamp()
      });
      await writeAuditLog("spin_reset", code, `Reset spin for ${entry.memberName}.`);
      showToast("Spin reset.", { variant: "success" });
    } catch (error) {
      showToast(error.message, { variant: "error" });
    }
    return;
  }

  if (action === "delete") {
    if (!isSuperAdmin()) {
      showToast("Viewer admins cannot delete entries.", { variant: "error" });
      return;
    }
    const confirmed = window.confirm(`Delete entry ${entry.memberName} (${entry.loginCode})?`);
    if (!confirmed) {
      return;
    }

    try {
      await releaseAssignedNumber(entry.pickedNumber);
      await deleteDoc(doc(db, "publicResults", code));
      await deleteDoc(doc(db, "entries", code));
      await writeAuditLog("entry_deleted", code, `Deleted entry for ${entry.memberName}.`);
      showToast("Entry deleted.", { variant: "success" });
    } catch (error) {
      showToast(error.message, { variant: "error" });
    }
  }
}

function openEditDialog(entry) {
  editingEntryCode = entry.loginCode;
  editMemberNameInput.value = entry.memberName || "";
  editSlotLabelInput.value = entry.slotLabel || "";
  editPhoneInput.value = entry.phone || "";
  entryDialog.showModal();
}

async function syncNumberPool(maxNumber) {
  const numberSnapshot = await getDocs(collection(db, "numbers"));
  const existing = new Map(
    numberSnapshot.docs.map((item) => [Number(item.id), item.data()])
  );
  const batch = writeBatch(db);

  for (let value = 1; value <= maxNumber; value += 1) {
    if (!existing.has(value)) {
      batch.set(doc(db, "numbers", String(value)), {
        number: value,
        assignedTo: null,
        updatedAt: serverTimestamp()
      });
    }
  }

  for (const [value, data] of existing.entries()) {
    if (value > maxNumber && !data.assignedTo) {
      batch.delete(doc(db, "numbers", String(value)));
    }
  }

  await batch.commit();
}

async function releaseAssignedNumber(pickedNumber) {
  if (!Number.isInteger(pickedNumber)) {
    return;
  }

  const numberRef = doc(db, "numbers", String(pickedNumber));
  const numberSnapshot = await getDoc(numberRef);
  if (!numberSnapshot.exists()) {
    return;
  }

  await updateDoc(numberRef, {
    assignedTo: null,
    updatedAt: serverTimestamp()
  });
}

function renderAdminAccessState() {
  adminRoleText.classList.remove("hidden");
  adminRoleText.textContent = isSuperAdmin()
    ? "Signed in as Super Admin"
    : `Signed in as Viewer Admin${buildPermissionSuffix()}`;

  const settingsDisabled = !canCurrentAdminManageSettings();
  settingsForm.querySelectorAll("input, select, button").forEach((item) => {
    item.disabled = settingsDisabled;
  });

  const entryDisabled = !canCurrentAdminManageEntries();
  entryForm.querySelectorAll("input, button").forEach((item) => {
    item.disabled = entryDisabled;
  });

  adminAccessPanel.classList.toggle("hidden", !isSuperAdmin());
  auditLogsPanel.classList.toggle("hidden", !isSuperAdmin());
  entryManagementPanel.classList.toggle("hidden", !isSuperAdmin() && !canCurrentAdminManageEntries());
}

function renderAdminUsers() {
  if (!adminUsersCache.length) {
    adminAccessTableBody.innerHTML = `<tr><td colspan="6">No extra admin access assigned yet.</td></tr>`;
    return;
  }

  adminAccessTableBody.innerHTML = adminUsersCache
    .map((item) => `
      <tr>
        <td>${item.name || "-"}</td>
        <td>${item.email || "-"}</td>
        <td>${item.role || "-"}</td>
        <td>${renderPermissionSummary(item.permissions)}</td>
        <td><code>${item.uid || "-"}</code></td>
        <td>
          ${item.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
            ? `<span class="muted">Protected</span>`
            : `
              <div class="permission-controls">
                <div class="toggle-row">
                  <div class="toggle-copy">
                    <strong>Participant Entry</strong>
                    <span>Allow adding new participant slots</span>
                  </div>
                  <label class="switch">
                    <input
                      type="checkbox"
                      data-admin-action="toggle-entry"
                      data-uid="${item.uid}"
                      ${item.permissions?.manageEntries ? "checked" : ""}
                    />
                    <span class="switch-slider"></span>
                  </label>
                </div>
                <div class="toggle-row">
                  <div class="toggle-copy">
                    <strong>Cycle Settings</strong>
                    <span>Allow opening spin and adjusting maximum numbers</span>
                  </div>
                  <label class="switch">
                    <input
                      type="checkbox"
                      data-admin-action="toggle-settings"
                      data-uid="${item.uid}"
                      ${item.permissions?.manageSettings ? "checked" : ""}
                    />
                    <span class="switch-slider"></span>
                  </label>
                </div>
                <div class="inline-actions compact">
                  <button class="button danger small" type="button" data-admin-action="remove" data-uid="${item.uid}">Remove Access</button>
                </div>
              </div>
            `}
        </td>
      </tr>
    `)
    .join("");
}

function renderAuditLogs() {
  if (!auditLogsCache.length) {
    auditLogsTableBody.innerHTML = `<tr><td colspan="5">No audit logs yet.</td></tr>`;
    if (auditLogsCardList) {
      auditLogsCardList.innerHTML = `<article class="responsive-card"><div class="responsive-card-title">No audit logs yet.</div><div class="responsive-card-meta">Important admin actions will appear here for the super admin.</div></article>`;
    }
    return;
  }

  auditLogsTableBody.innerHTML = auditLogsCache
    .map((item) => `
      <tr>
        <td>${formatAuditTime(item.createdAt)}</td>
        <td>${item.action || "-"}</td>
        <td>${item.actorEmail || "-"}</td>
        <td>${item.target || "-"}</td>
        <td>${item.details || "-"}</td>
      </tr>
    `)
    .join("");

  if (auditLogsCardList) {
    auditLogsCardList.innerHTML = auditLogsCache
      .map((item) => `
        <article class="responsive-card">
          <div class="responsive-card-header">
            <div>
              <div class="responsive-card-title">${item.action || "-"}</div>
              <div class="responsive-card-meta">${formatAuditTime(item.createdAt)}</div>
            </div>
            <span class="status-badge subtle">${item.actorEmail || "-"}</span>
          </div>
          <div class="responsive-card-grid">
            <div><span>Target</span><strong>${item.target || "-"}</strong></div>
            <div><span>Details</span><strong>${item.details || "-"}</strong></div>
          </div>
        </article>
      `)
      .join("");
  }
}

async function writeAuditLog(action, target, details) {
  if (!isSuperAdmin() || !currentAdminUser) {
    return;
  }

  await addDoc(collection(db, "auditLogs"), {
    action,
    target,
    details,
    actorUid: currentAdminUser.uid,
    actorEmail: currentAdminUser.email || "",
    createdAt: serverTimestamp()
  });
}

async function ensureBootstrapSuperAdmin(user) {
  if (!isBootstrapSuperAdmin(user)) {
    return;
  }

  await setDoc(
    doc(db, "adminUsers", user.uid),
    {
      uid: user.uid,
      email: user.email || "",
      name: "Super Admin",
      role: "super_admin",
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

function isBootstrapSuperAdmin(user) {
  return user?.email?.toLowerCase() === SUPER_ADMIN_EMAIL;
}

function isSuperAdmin() {
  return currentAdminRole === "super_admin" || isBootstrapSuperAdmin(currentAdminUser);
}

function canCurrentAdminManageEntries() {
  return isSuperAdmin() || currentAdminPermissions.manageEntries === true;
}

function canCurrentAdminManageSettings() {
  return isSuperAdmin() || currentAdminPermissions.manageSettings === true;
}

function formatAuditTime(value) {
  if (!value?.seconds) {
    return "-";
  }

  return new Date(value.seconds * 1000).toLocaleString();
}

function renderPermissionSummary(permissions) {
  const items = [];
  items.push(
    `<span class="permission-chip ${permissions?.manageEntries ? "enabled" : ""}">Entry ${permissions?.manageEntries ? "enabled" : "off"}</span>`
  );
  items.push(
    `<span class="permission-chip ${permissions?.manageSettings ? "enabled" : ""}">Cycle ${permissions?.manageSettings ? "enabled" : "off"}</span>`
  );
  return `<div class="permission-stack">${items.join("")}</div>`;
}

function buildPermissionSuffix() {
  const items = [];
  if (currentAdminPermissions.manageEntries) {
    items.push("entries");
  }
  if (currentAdminPermissions.manageSettings) {
    items.push("cycle settings");
  }
  return items.length ? ` with ${items.join(" and ")} access` : "";
}

function renderEntryCard(entry) {
  const status = entry.hasSpun ? "Completed" : "Pending";
  const actions = isSuperAdmin()
    ? `
      <div class="inline-actions">
        <button class="button secondary small" type="button" data-action="edit" data-code="${entry.loginCode}">Edit</button>
        <button class="button ghost small" type="button" data-action="reset" data-code="${entry.loginCode}">Reset</button>
        <button class="button danger small" type="button" data-action="delete" data-code="${entry.loginCode}">Delete</button>
      </div>
    `
    : `<span class="muted">View only</span>`;

  return `
    <article class="responsive-card">
      <div class="responsive-card-header">
        <div>
          <div class="responsive-card-title">${entry.memberName}</div>
          <div class="responsive-card-meta">${entry.slotLabel || "Main Slot"}</div>
        </div>
        <span class="status-badge ${entry.hasSpun ? "open" : "subtle"}">${status}</span>
      </div>
      <div class="responsive-card-grid">
        <div><span>Phone</span><strong>${entry.phone || "-"}</strong></div>
        <div><span>Login Code</span><code>${entry.loginCode}</code></div>
        <div><span>Picked Number</span><strong>${entry.pickedNumber ?? "-"}</strong></div>
      </div>
      <div class="inline-actions responsive-card-actions">
        <button class="button secondary small" type="button" data-action="copy-code" data-code="${entry.loginCode}">Copy Code</button>
      </div>
      <div class="responsive-card-actions">${actions}</div>
    </article>
  `;
}

async function copyText(value, successMessage) {
  try {
    await navigator.clipboard.writeText(value);
    showToast(successMessage, { variant: "success" });
  } catch (error) {
    showToast("Copy failed on this device. You can still copy it manually.", { variant: "error" });
  }
}
