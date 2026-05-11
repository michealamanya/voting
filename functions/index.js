const admin = require("firebase-admin");
const { randomInt } = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");

admin.initializeApp();

const db = admin.firestore();

exports.spinMember = onCall(
  {
    region: "us-central1",
    cors: true
  },
  async (request) => {
    const loginCode = String(request.data?.loginCode || "").trim().toUpperCase();

    if (!loginCode) {
      throw new HttpsError("invalid-argument", "A member login code is required.");
    }

    const entryRef = db.collection("entries").doc(loginCode);
    const settingsRef = db.collection("settings").doc("currentCycle");

    const pickedNumber = await db.runTransaction(async (transaction) => {
      const [entrySnap, settingsSnap] = await Promise.all([
        transaction.get(entryRef),
        transaction.get(settingsRef)
      ]);

      if (!entrySnap.exists) {
        throw new HttpsError("not-found", "This member code does not exist.");
      }

      const entry = entrySnap.data();

      if (entry.hasSpun && Number.isInteger(entry.pickedNumber)) {
        return entry.pickedNumber;
      }

      if (!settingsSnap.exists) {
        throw new HttpsError("failed-precondition", "Cycle settings have not been created yet.");
      }

      const settings = settingsSnap.data();
      if (settings.spinStatus !== "open") {
        throw new HttpsError("failed-precondition", "Spin is currently closed.");
      }

      const maxNumber = Number(settings.maxNumber || 0);
      if (!Number.isInteger(maxNumber) || maxNumber < 1) {
        throw new HttpsError("failed-precondition", "The maximum number is not configured.");
      }

      const numberRefs = Array.from({ length: maxNumber }, (_, index) =>
        db.collection("numbers").doc(String(index + 1))
      );

      const numberSnapshots = await Promise.all(
        numberRefs.map((ref) => transaction.get(ref))
      );

      const available = numberSnapshots
        .filter((snapshot) => snapshot.exists)
        .map((snapshot) => ({ ref: snapshot.ref, ...snapshot.data() }))
        .filter((item) => item.assignedTo == null);

      if (!available.length) {
        throw new HttpsError(
          "resource-exhausted",
          "No available numbers remain for this cycle."
        );
      }

      const chosen = available[randomInt(available.length)];
      const now = admin.firestore.FieldValue.serverTimestamp();

      transaction.update(chosen.ref, {
        assignedTo: loginCode,
        updatedAt: now
      });

      transaction.update(entryRef, {
        hasSpun: true,
        pickedNumber: chosen.number,
        spinOrderLocked: true,
        updatedAt: now
      });

      transaction.set(
        db.collection("publicResults").doc(loginCode),
        {
          loginCode,
          memberName: entry.memberName,
          slotLabel: entry.slotLabel || "Main Slot",
          pickedNumber: chosen.number,
          updatedAt: now
        },
        { merge: true }
      );

      return chosen.number;
    });

    return { pickedNumber };
  }
);
