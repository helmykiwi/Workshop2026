import {write} from "./backend";
export function changeOrder(db,id,change){return write({kind:"orders",id},"change",change)}

export function summarizeReport(listings, orders, filters = {}, sellerId = null) {
  const eligible = (record) => {
    const date = record.createdAt?.toDate?.()?.toISOString().slice(0, 10) || "";
    return (
      (!filters.from || (date && date >= filters.from)) &&
      (!filters.to || (date && date <= filters.to))
    );
  };
  const inventory = listings.filter(
    (l) =>
      eligible(l) && (!filters.category || l.category === filters.category),
  );
  const selected = orders.filter(
    (o) =>
      eligible(o) &&
      (!filters.status || o.status === filters.status) &&
      (!filters.category ||
        (o.category || listings.find((l) => l.id === o.listingId)?.category) ===
          filters.category),
  );
  const completed = selected.filter((o) => o.status === "completed");
  const kg = completed
    .filter((o) => o.unit === "kg")
    .reduce((n, o) => n + Number(o.quantity || 0), 0);
  const byStatus = selected.reduce(
    (out, o) => ({ ...out, [o.status]: (out[o.status] || 0) + 1 }),
    {},
  );
  const stock = {};
  for (const l of inventory) {
    const key = `${l.category} / ${l.unit}`;
    stock[key] = (stock[key] || 0) + Number(l.remainingQuantity || 0);
  }
  const reviewed = inventory.filter((l) => l.aiCategory);
  return {
    selected,
    inventory,
    stock,
    byStatus,
    completedSales: completed
      .filter(o => !sellerId || o.sellerId === sellerId)
      .reduce((sum, o) => sum + Number(o.total || 0), 0),
    sales: selected
      .filter((o) => o.status !== "cancelled")
      .reduce((n, o) => n + Number(o.total || 0), 0),
    kg,
    soldListings: new Set(completed.map((o) => o.listingId)).size,
    excludedMass: completed.filter((o) => o.unit !== "kg").length,
    reviewed: reviewed.length,
    agreement: reviewed.length
      ? Math.round(
          (100 * reviewed.filter((l) => l.category === l.aiCategory).length) /
            reviewed.length,
        )
      : null,
  };
}
