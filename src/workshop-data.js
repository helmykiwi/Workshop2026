import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

// Re-read both records so simultaneous edits never oversell or restore stock twice.
export async function changeOrder(db, orderId, change) {
  return runTransaction(db, async (tx) => {
    const orderRef = doc(db, "orders", orderId);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw Error("Order no longer exists.");
    const order = orderSnap.data();
    if (order.status !== "confirmed")
      throw Error("Only confirmed orders can be changed.");
    const listingRef = doc(db, "listings", order.listingId);
    const listingSnap = await tx.get(listingRef);
    const status = change.status || "confirmed";
    const quantity =
      status === "cancelled"
        ? order.quantity
        : Number(change.quantity ?? order.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0)
      throw Error("Enter a positive quantity.");
    const delta =
      status === "cancelled" ? order.quantity : order.quantity - quantity;
    if (delta !== 0) {
      if (!listingSnap.exists() && status !== "cancelled")
        throw Error("Listing no longer exists. Cancel this order instead.");
      if (listingSnap.exists()) {
        const remainingQuantity = listingSnap.data().remainingQuantity + delta;
        if (remainingQuantity < 0) throw Error("Not enough stock available.");
        tx.update(listingRef, {
          remainingQuantity,
          status: remainingQuantity > 0 ? "available" : "sold",
          lastAdjustmentId: orderId,
          lastAdjustmentAt: serverTimestamp(),
        });
      }
    }
    tx.update(orderRef, {
      quantity,
      total: quantity * order.unitPrice,
      status,
      updatedAt: serverTimestamp(),
    });
  });
}

