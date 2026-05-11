import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";

import { db, functions } from "./firebase.js";
import { buildLoginCodeCandidates, showToast, sortEntriesByNumber } from "./utils.js";

const memberCodeForm = document.querySelector("#memberCodeForm");
const memberLoginCard = document.querySelector("#memberLoginCard");
const memberApp = document.querySelector("#memberApp");
const spinBtn = document.querySelector("#spinBtn");
const wheel = document.querySelector("#wheel");
const welcomeName = document.querySelector("#welcomeName");
const welcomeMeta = document.querySelector("#welcomeMeta");
const memberPickedNumber = document.querySelector("#memberPickedNumber");
const memberSpinStatusLabel = document.querySelector("#memberSpinStatusLabel");
const memberStatusMessage = document.querySelector("#memberStatusMessage");
const memberCodeBadge = document.querySelector("#memberCodeBadge");
const memberMaxNumberBadge = document.querySelector("#memberMaxNumberBadge");
const memberSlotBadge = document.querySelector("#memberSlotBadge");
const resultsTableBody = document.querySelector("#resultsTableBody");
const resultsCardList = document.querySelector("#resultsCardList");
const resultsPanel = document.querySelector("#resultsPanel");
const resultsAccessNote = document.querySelector("#resultsAccessNote");
const spinHint = document.querySelector("#spinHint");
const spinProgressNode = document.querySelector("#spinProgressNode");
const resultProgressNode = document.querySelector("#resultProgressNode");
const resultPill = document.querySelector(".result-pill");

const spinMember = httpsCallable(functions, "spinMember");

let currentCode = "";
let currentEntry = null;
let settingsCache = {
  maxNumber: 13,
  spinStatus: "closed",
  resultsVisibility: "visible"
};
let unsubscribeResults = null;

memberCodeForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const rawCode = document.querySelector("#memberCode").value;
  const candidates = buildLoginCodeCandidates(rawCode);

  try {
    let matchedCode = "";
    let matchedSnapshot = null;

    for (const candidate of candidates) {
      const snapshot = await getDoc(doc(db, "entries", candidate));
      if (snapshot.exists()) {
        matchedCode = candidate;
        matchedSnapshot = snapshot;
        break;
      }
    }

    if (!matchedSnapshot) {
      showToast("Login code not found. Check the code and try again.", { variant: "error" });
      return;
    }

    currentCode = matchedCode;
    currentEntry = matchedSnapshot.data();

    memberLoginCard.classList.add("hidden");
    memberApp.classList.remove("hidden");
    showToast("Member access confirmed. You can now view your slot details.", { variant: "success" });

    subscribeToMemberData();
  } catch (error) {
    showToast(error.message || "Member login failed. Please try again.", { variant: "error" });
  }
});

spinBtn?.addEventListener("click", async () => {
  if (!currentEntry) {
    return;
  }

  if (settingsCache.spinStatus !== "open") {
    showToast("Spin is currently closed.", { variant: "error" });
    return;
  }

  if (currentEntry.hasSpun) {
    showToast(`You already spun. Your number is ${currentEntry.pickedNumber}.`, { variant: "success" });
    return;
  }

  wheel.classList.remove("spin");
  wheel.classList.remove("locked");
  void wheel.offsetWidth;
  spinBtn.disabled = true;
  spinBtn.textContent = "Drawing Securely...";
  spinHint.textContent = "Securing your slot and drawing your number...";
  setText(memberSpinStatusLabel, "Locking");
  setText(
    memberStatusMessage,
    "The system is using a secure backend draw so no two members can receive the same number."
  );
  setProgressState("drawing");

  try {
    const response = await spinMember({ loginCode: currentCode });
    const pickedNumber = response.data?.pickedNumber;

    wheel.classList.add("spin");
    wheel.textContent = pickedNumber ? `#${pickedNumber}` : "DONE";
    window.setTimeout(() => {
      wheel.classList.add("locked");
      animateResultReveal();
      showToast(`Spin complete. Your number is ${pickedNumber}.`, { variant: "success" });
      spinBtn.disabled = false;
      spinBtn.textContent = "Spin Completed";
    }, 2800);
  } catch (error) {
    spinBtn.disabled = false;
    spinBtn.textContent = "Spin Now";
    wheel.textContent = "SPIN";
    setText(memberSpinStatusLabel, "Error");
    setText(memberStatusMessage, "The draw could not finish. Please try again.");
    setProgressState("ready");
    showToast(error.message || "Spin failed.", { variant: "error" });
  }
});

function subscribeToMemberData() {
  onSnapshot(doc(db, "settings", "currentCycle"), (snapshot) => {
    if (snapshot.exists()) {
      settingsCache = { ...settingsCache, ...snapshot.data() };
    }
    syncResultsSubscription();
    renderMember();
  });

  onSnapshot(doc(db, "entries", currentCode), (snapshot) => {
    if (snapshot.exists()) {
      currentEntry = snapshot.data();
      renderMember();
    }
  });

  syncResultsSubscription();
}

function renderMember() {
  if (!currentEntry) {
    return;
  }

  welcomeName.textContent = `Welcome, ${currentEntry.memberName}`;
  welcomeMeta.textContent = `${currentEntry.slotLabel || "Main Slot"} | Code ${currentEntry.loginCode}`;
  memberPickedNumber.textContent = currentEntry.pickedNumber ?? "-";
  setText(memberCodeBadge, currentEntry.loginCode || "-");
  setText(memberMaxNumberBadge, String(settingsCache.maxNumber || "-"));
  setText(memberSlotBadge, currentEntry.slotLabel || "Main Slot");
  renderResultsVisibilityState();

  if (currentEntry.hasSpun) {
    spinBtn.disabled = true;
    spinBtn.textContent = "Spin Completed";
    spinHint.textContent = `You already spun. Your receiving position is ${currentEntry.pickedNumber}.`;
    setText(memberSpinStatusLabel, "Completed");
    setText(
      memberStatusMessage,
      "Your slot is locked in and visible in the live receiving order below."
    );
    wheel.classList.add("locked");
    wheel.textContent = `#${currentEntry.pickedNumber}`;
    setProgressState("done");
  } else if (settingsCache.spinStatus !== "open") {
    spinBtn.disabled = true;
    spinBtn.textContent = "Waiting for Admin";
    spinHint.textContent = "Spin is currently closed. Wait for the admin to open it.";
    setText(memberSpinStatusLabel, "Closed");
    setText(
      memberStatusMessage,
      "Check back when the admin opens the draw window for this cycle."
    );
    wheel.classList.remove("locked");
    wheel.textContent = "WAIT";
    setProgressState("closed");
  } else {
    spinBtn.disabled = false;
    spinBtn.textContent = "Spin Now";
    spinHint.textContent = `Spin is open. The highest number in this cycle is ${settingsCache.maxNumber}.`;
    setText(memberSpinStatusLabel, "Open");
    setText(
      memberStatusMessage,
      "When you tap spin, the backend immediately reserves one free number for your code."
    );
    wheel.classList.remove("locked");
    wheel.textContent = "SPIN";
    setProgressState("ready");
  }
}

function renderResults(entries) {
  const sorted = sortEntriesByNumber(entries).filter((entry) => Number.isInteger(entry.pickedNumber));

  if (!sorted.length) {
    resultsTableBody.innerHTML = `<tr><td colspan="3">No spin results yet.</td></tr>`;
    if (resultsCardList) {
      resultsCardList.innerHTML = `<article class="responsive-card"><div class="responsive-card-title">No spin results yet.</div><div class="responsive-card-meta">The live receiving order will appear here as members finish their draws.</div></article>`;
    }
    return;
  }

  resultsTableBody.innerHTML = sorted
    .map((entry) => `
      <tr>
        <td>#${entry.pickedNumber}</td>
        <td>${entry.memberName}</td>
        <td>${entry.slotLabel || "Main Slot"}</td>
      </tr>
    `)
    .join("");

  if (resultsCardList) {
    resultsCardList.innerHTML = sorted
      .map((entry) => `
        <article class="responsive-card">
          <div class="responsive-card-header">
            <div>
              <div class="responsive-card-title">#${entry.pickedNumber}</div>
              <div class="responsive-card-meta">${entry.memberName}</div>
            </div>
            <span class="status-badge subtle">${entry.slotLabel || "Main Slot"}</span>
          </div>
        </article>
      `)
      .join("");
  }
}

function syncResultsSubscription() {
  if (settingsCache.resultsVisibility === "hidden") {
    if (unsubscribeResults) {
      unsubscribeResults();
      unsubscribeResults = null;
    }
    renderResults([]);
    return;
  }

  if (unsubscribeResults) {
    return;
  }

  unsubscribeResults = onSnapshot(
    query(collection(db, "publicResults"), orderBy("pickedNumber")),
    (snapshot) => {
      const entries = snapshot.docs.map((item) => item.data());
      renderResults(entries);
    },
    () => {
      renderResults([]);
      showToast("Receiving order is not available right now.", { variant: "error" });
    }
  );
}

function renderResultsVisibilityState() {
  if (!resultsPanel || !resultsAccessNote) {
    return;
  }

  const visible = settingsCache.resultsVisibility !== "hidden";
  resultsPanel.classList.toggle("results-locked", !visible);
  resultsTableBody.innerHTML = visible ? resultsTableBody.innerHTML : `<tr><td colspan="3">The admin has hidden the receiving order for members.</td></tr>`;
  if (resultsCardList && !visible) {
    resultsCardList.innerHTML = `<article class="responsive-card"><div class="responsive-card-title">Receiving order hidden</div><div class="responsive-card-meta">The admin has currently restricted members from viewing the live order.</div></article>`;
  }
  resultsAccessNote.textContent = visible
    ? "Visible after members start spinning."
    : "The admin has currently hidden the receiving order from members.";
}

function setText(element, value) {
  if (element) {
    element.textContent = value;
  }
}

function setProgressState(state) {
  spinProgressNode?.classList.remove("is-active", "is-complete");
  resultProgressNode?.classList.remove("is-active", "is-complete");

  if (state === "drawing") {
    spinProgressNode?.classList.add("is-active");
    setNodeLabel(spinProgressNode, "Drawing Number");
    setNodeLabel(resultProgressNode, "Awaiting Result");
    return;
  }

  if (state === "done") {
    spinProgressNode?.classList.add("is-complete");
    resultProgressNode?.classList.add("is-complete");
    setNodeLabel(spinProgressNode, "Spin Completed");
    setNodeLabel(resultProgressNode, "Position Locked");
    return;
  }

  if (state === "closed") {
    setNodeLabel(spinProgressNode, "Waiting to Spin");
    setNodeLabel(resultProgressNode, "Position Locked");
    return;
  }

  spinProgressNode?.classList.add("is-active");
  setNodeLabel(spinProgressNode, "Ready to Spin");
  setNodeLabel(resultProgressNode, "Position Locked");
}

function setNodeLabel(node, text) {
  const label = node?.querySelector("strong");
  if (label) {
    label.textContent = text;
  }
}

function animateResultReveal() {
  if (!resultPill) {
    return;
  }

  resultPill.classList.remove("reveal");
  void resultPill.offsetWidth;
  resultPill.classList.add("reveal");
}
