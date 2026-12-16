export function mayViewBuyer(actor, order, profile) {
 return (profile.status || "active")==="active" &&
   (order.sellerId===actor || profile.role==="admin");
}
