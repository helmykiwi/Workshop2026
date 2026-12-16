import BuyerDetails from "./buyer-details";
import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { changeOrder, summarizeReport } from "./workshop-data";
import { recommendBuyers } from "./ai";

const money = (n) =>
  `RM ${Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const rows = (s) => s.docs.map((d) => ({ ...d.data(), id: d.id }));
const Field = ({ label, children }) => {
  const id = React.useId();
  return (
    <label className="field">
      <span id={id}>{label}</span>
      {React.cloneElement(children, { "aria-labelledby": id })}
    </label>
  );
};
const Head = ({ title, children }) => (
  <div className="page-head">
    <div>
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  </div>
);

function useRecords(name, constraints = [], enabled = true) {
  const [data, setData] = useState([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const key = JSON.stringify(constraints);
  useEffect(() => {
    setData([]);
    setError("");
    setLoading(enabled);
    if (!enabled) return;
    return onSnapshot(
      query(
        collection(db, name),
        ...constraints.map(([field, value]) => where(field, "==", value)),
      ),
      (s) => {
        setData(rows(s));
        setLoading(false);
      },
      () => {
        setError(
          `Could not load ${name}. Check your connection and try reopening this page.`,
        );
        setLoading(false);
      },
    );
  }, [name, key, enabled]);
  return { data, error, loading };
}
const Notice = ({ error }) =>
  error ? (
    <p role="alert" className="workspace-notice">
      {error}
    </p>
  ) : null;

export function OrderDesk({ user, ping }) {
  const purchases = useRecords("orders", [["buyerId", user.uid]]),
    sales = useRecords("orders", [["sellerId", user.uid]]);
  const [mode, setMode] = useState("purchases"),
    [busy, setBusy] = useState(""),
    [quantities, setQuantities] = useState({});
  const source = mode === "purchases" ? purchases : sales;
  async function change(order, next) {
    if (
      next.status === "cancelled" &&
      !confirm("Cancel this order and release its reserved stock?")
    )
      return;
    setBusy(order.id);
    try {
      await changeOrder(db, order.id, next);
      ping("Order updated.");
    } catch (e) {
      ping(
        e.code
          ? "Order could not be updated. Refresh and try again."
          : e.message,
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <main className="workspace-page">
      <Head title="Orders">
        Manage purchases and customer orders. Completed orders record
        collection; payment is handled separately.
      </Head>
      <div className="filters workspace-filters">
        {["purchases", "sales"].map((x) => (
          <button
            key={x}
            className={mode === x ? "active" : ""}
            onClick={() => setMode(x)}
          >
            {x === "purchases" ? "My purchases" : "Customer orders"}
          </button>
        ))}
      </div>
      <Notice error={source.error} />
      {source.loading ? (
        <p role="status">Loading orders…</p>
      ) : !source.data.length ? (
        <p>No orders yet. Reserve stock from Browse to begin.</p>
      ) : (
        <div className="module-list">
          {[...source.data]
            .sort(
              (a, b) =>
                (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0),
            )
            .map((o) => (
              <article className="module-record" key={o.id}>
                <div>
                  <h2>{o.itemName}</h2>
                  <p>
                    {mode === "purchases" ? o.sellerName : o.buyerName} ·{" "}
                    {o.quantity} {o.unit} · {money(o.total)}
                  </p>
                  <span className="chip soft">{o.status}</span>
                  {mode === "sales" && <BuyerDetails order={o} />}
                </div>
                {o.status === "confirmed" && (
                  <div className="module-actions">
                    {mode === "purchases" && (
                      <>
                        <Field label={`Quantity (${o.unit})`}>
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={quantities[o.id] ?? o.quantity}
                            onChange={(e) =>
                              setQuantities({
                                ...quantities,
                                [o.id]: e.target.value,
                              })
                            }
                          />
                        </Field>
                        <button
                          className="button ink small"
                          disabled={!!busy}
                          onClick={() =>
                            change(o, {
                              quantity: quantities[o.id] ?? o.quantity,
                            })
                          }
                        >
                          Update quantity
                        </button>
                      </>
                    )}
                    {mode === "sales" && (
                      <button
                        className="button ink small"
                        disabled={!!busy}
                        onClick={() => change(o, { status: "completed" })}
                      >
                        Mark collected
                      </button>
                    )}
                    <button
                      className="button small"
                      disabled={!!busy}
                      onClick={() => change(o, { status: "cancelled" })}
                    >
                      {busy === o.id ? "Saving…" : "Cancel order"}
                    </button>
                  </div>
                )}
              </article>
            ))}
        </div>
      )}
    </main>
  );
}

export function Connections({ user, profile, items, ping }) {
  const locations = useRecords("businessLocations"),
    inbox = useRecords("enquiries", [["recipientId", user.uid]]),
    sent = useRecords("enquiries", [["senderId", user.uid]]);
  const [tab, setTab] = useState("Map"),
    [selected, setSelected] = useState(""),
    [location, setLocation] = useState({
      business: profile.businessName || profile.name || "",
      area: profile.region || "",
      address: "",
      lat: "",
      lng: "",
    });
  const [listingId, setListingId] = useState(""),
    [text, setText] = useState(""),
    [edit, setEdit] = useState(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const own = locations.data.find((l) => l.id === user.uid);
    if (own) setLocation(own);
  }, [locations.data, user.uid]);
  const pin =
    locations.data.find((l) => l.id === selected) || locations.data[0];
  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      ping(message);
    } catch {
      ping("Could not save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  const send = (e) => {
    e.preventDefault();
    const item = items.find((l) => l.id === listingId);
    if (!item || item.sellerId === user.uid) return;
    run(async () => {
      await addDoc(collection(db, "enquiries"), {
        listingId,
        itemName: item.name,
        recipientId: item.sellerId,
        senderId: user.uid,
        senderName: profile.businessName || profile.name || "Member",
        text: text.trim(),
        read: false,
        createdAt: serverTimestamp(),
      });
      setText("");
    }, "Enquiry sent.");
  };
  return (
    <main className="workspace-page">
      <Head title="Pickup locations & enquiries">
        Find a business pickup point or ask a seller about a listing before ordering. Add your own location below to help buyers collect their items. Published addresses are public.
      </Head>
      <div className="filters workspace-filters">
        {["Map", "Inbox", "Sent"].map((x) => (
          <button
            key={x}
            className={tab === x ? "active" : ""}
            onClick={() => setTab(x)}
          >
            {x === "Map" ? "Pickup locations" : x === "Inbox" ? "Received enquiries" : "Sent enquiries"}
          </button>
        ))}
      </div>
      <Notice error={locations.error || inbox.error || sent.error} />
      {tab === "Map" ? (
        <>
          <div className="module-map-layout">
            <section>
              <h2>Business locations</h2>
              <label className="field">
                <span>Show on map</span>
                <select
                  value={pin?.id || ""}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="" disabled>
                    Select a business
                  </option>
                  {locations.data.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.business} — {l.area}
                    </option>
                  ))}
                </select>
              </label>
              {pin ? (
                <>
                  <p>
                    {pin.address} · {pin.area}
                  </p>
                  <iframe
                    title={`Map for ${pin.business}`}
                    className="business-map"
                    loading="lazy"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(pin.lng) - 0.025}%2C${Number(pin.lat) - 0.015}%2C${Number(pin.lng) + 0.025}%2C${Number(pin.lat) + 0.015}&layer=mapnik&marker=${Number(pin.lat)}%2C${Number(pin.lng)}`}
                  />
                  <a
                    className="text-link"
                    href={`https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=16/${pin.lat}/${pin.lng}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open larger map
                  </a>
                </>
              ) : (
                <p>No published locations yet. Add yours below.</p>
              )}
            </section>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  () =>
                    setDoc(doc(db, "businessLocations", user.uid), {
                      business: location.business.trim(),
                      area: location.area.trim(),
                      address: location.address.trim(),
                      lat: Number(location.lat),
                      lng: Number(location.lng),
                      updatedAt: serverTimestamp(),
                    }),
                  "Location published.",
                );
              }}
              className="module-form"
            >
              <h2>Your pickup location</h2>
              {[
                ["business", "Business name"],
                ["area", "Area"],
                ["address", "Pickup address"],
              ].map(([key, label]) => (
                <Field label={label} key={key}>
                  <input
                    required
                    maxLength="200"
                    value={location[key]}
                    onChange={(e) =>
                      setLocation({ ...location, [key]: e.target.value })
                    }
                  />
                </Field>
              ))}
              <div className="form-grid two">
                {[
                  ["lat", "Latitude", -90, 90],
                  ["lng", "Longitude", -180, 180],
                ].map(([key, label, min, max]) => (
                  <Field label={label} key={key}>
                    <input
                      required
                      type="number"
                      step="any"
                      min={min}
                      max={max}
                      value={location[key]}
                      onChange={(e) =>
                        setLocation({ ...location, [key]: e.target.value })
                      }
                    />
                  </Field>
                ))}
              </div>
              <p>Use the coordinates of your business pickup point.</p>
              <button className="button ink" disabled={busy}>
                Publish location
              </button>
              {locations.data.some((l) => l.id === user.uid) && (
                <button
                  type="button"
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm("Remove your public pickup location?"))
                      run(
                        () => deleteDoc(doc(db, "businessLocations", user.uid)),
                        "Location removed.",
                      );
                  }}
                >
                  Remove location
                </button>
              )}
            </form>
          </div>
          <form className="module-form" onSubmit={send}>
            <h2>Send a listing enquiry</h2>
            <Field label="Listing">
              <select
                required
                value={listingId}
                onChange={(e) => setListingId(e.target.value)}
              >
                <option value="">Choose a listing</option>
                {items
                  .filter((l) => l.sellerId !== user.uid)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} — {l.business}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Message">
              <textarea
                required
                maxLength="2000"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            <button className="button ink" disabled={busy || !text.trim()}>
              Send enquiry
            </button>
          </form>
        </>
      ) : (
        <section className="module-list">
          {(tab === "Inbox" ? inbox : sent).loading ? (
            <p>Loading messages…</p>
          ) : !(tab === "Inbox" ? inbox : sent).data.length ? (
            <p>No messages yet.</p>
          ) : (
            (tab === "Inbox" ? inbox : sent).data.map((m) => (
              <article className="module-record" key={m.id}>
                <div>
                  <h2>{m.itemName}</h2>
                  <p>
                    From {m.senderName} · {m.read ? "Read" : "Unread"}
                  </p>
                  {edit?.id === m.id ? (
                    <form
                      className="module-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        run(async () => {
                          await updateDoc(doc(db, "enquiries", m.id), {
                            text: edit.text.trim(),
                            read: false,
                            updatedAt: serverTimestamp(),
                          });
                          setEdit(null);
                        }, "Message updated.");
                      }}
                    >
                      <Field label="Edit message">
                        <textarea
                          required
                          maxLength="2000"
                          value={edit.text}
                          onChange={(e) =>
                            setEdit({ ...edit, text: e.target.value })
                          }
                        />
                      </Field>
                      <button
                        className="button ink"
                        disabled={busy || !edit.text.trim()}
                      >
                        Save message
                      </button>
                      <button
                        type="button"
                        className="button"
                        onClick={() => setEdit(null)}
                      >
                        Cancel edit
                      </button>
                    </form>
                  ) : (
                    <p className="message-body">{m.text}</p>
                  )}
                </div>
                <div className="module-actions">
                  {m.senderId === user.uid && (
                    <button className="button small" onClick={() => setEdit(m)}>
                      Edit message
                    </button>
                  )}
                  {m.recipientId === user.uid && !m.read && (
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () =>
                            updateDoc(doc(db, "enquiries", m.id), {
                              read: true,
                            }),
                          "Marked as read.",
                        )
                      }
                    >
                      Mark as read
                    </button>
                  )}
                  <button
                    className="button small"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Delete this enquiry for both participants?"))
                        run(
                          () => deleteDoc(doc(db, "enquiries", m.id)),
                          "Enquiry deleted.",
                        );
                    }}
                  >
                    Delete enquiry
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      )}
    </main>
  );
}

export function BuyerPreferences({ user, profile, ping }) {
  const own = useRecords("buyerPreferences", [["ownerId", user.uid]]);
  const [needs, setNeeds] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (own.data[0]) setNeeds(own.data[0].needs);
  }, [own.data]);
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await setDoc(doc(db, "buyerPreferences", user.uid), {
        ownerId: user.uid,
        business: profile.businessName || profile.name || "Member",
        area: profile.region || "",
        needs: needs.trim(),
      });
      ping("Buyer preferences published to signed-in sellers.");
    } catch {
      ping("Preferences could not be published.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="module-form">
      <h2>Let sellers find your business</h2>
      <p>
        Opt in to buyer recommendations. Only your business name, area and the
        needs below are shared with signed-in members.
      </p>
      <Notice error={own.error} />
      <form onSubmit={save}>
        <Field label="Materials you want to buy">
          <textarea
            required
            maxLength="500"
            value={needs}
            onChange={(e) => setNeeds(e.target.value)}
          />
        </Field>
        <div className="module-actions">
          <button className="button ink" disabled={busy || !needs.trim()}>
            Publish buyer preferences
          </button>
          {own.data.length > 0 && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await deleteDoc(doc(db, "buyerPreferences", user.uid));
                  setNeeds("");
                  ping("Buyer preferences removed.");
                } catch {
                  ping("Could not remove preferences.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Stop sharing
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

export function BuyerMatches({ user, ping }) {
  const candidates = useRecords("buyerPreferences"),
    listings = useRecords("listings", [["sellerId", user.uid]]);
  const [listingId, setListingId] = useState(""),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false);
  const available = listings.data.filter((l) => l.status === "available");
  return (
    <section className="module-form">
      <h2>Recommended buyers</h2>
      <p>
        AI matches your listing to businesses that opted in to share their
        buying needs. Suggestions do not guarantee demand.
      </p>
      <Notice error={candidates.error || listings.error} />
      <Field label="Your listing">
        <select
          value={listingId}
          onChange={(e) => {
            setListingId(e.target.value);
            setResult(null);
          }}
        >
          <option value="">Choose a listing</option>
          {available.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Field>
      <button
        className="button ink"
        disabled={
          busy || !listingId || candidates.loading || !!candidates.error
        }
        onClick={async () => {
          setBusy(true);
          try {
            setResult(
              await recommendBuyers(
                available.find((l) => l.id === listingId),
                candidates.data.filter((c) => c.id !== user.uid),
              ),
            );
          } catch {
            ping("Buyer recommendations are unavailable. Try again later.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Finding buyers…" : "Find suitable buyers"}
      </button>
      {result && (
        <div aria-live="polite">
          <p>{result.note}</p>
          {!result.recommendations.length && (
            <p>No suitable opted-in buyers found.</p>
          )}
          {result.recommendations.map((r) => {
            const c = candidates.data.find((b) => b.id === r.id);
            return (
              c && (
                <div key={r.id}>
                  <h3>
                    {c.business} · {c.area}
                  </h3>
                  <p>{r.reason}</p>
                  <p>Looking for: {c.needs}</p>
                </div>
              )
            );
          })}
        </div>
      )}
    </section>
  );
}

const emptyFilters = { category: "", status: "", from: "", to: "" };
export function Reports({ user, profile, categories, ping }) {
  const admin = profile.role === "admin";
  const listings = useRecords(
    "listings",
    admin ? [] : [["sellerId", user.uid]],
  );
  const purchases = useRecords("orders", admin ? [] : [["buyerId", user.uid]]);
  const sales = useRecords("orders", [["sellerId", user.uid]], !admin);
  const enquiries = useRecords(
    "enquiries",
    admin ? [] : [["recipientId", user.uid]],
  );
  const saved = useRecords("savedReports", [["ownerId", user.uid]]);
  const [filters, setFilters] = useState(emptyFilters),
    [name, setName] = useState(""),
    [selected, setSelected] = useState(""),
    [busy, setBusy] = useState(false);
  const orders = useMemo(
    () => [
      ...new Map(
        [...purchases.data, ...sales.data].map((o) => [o.id, o]),
      ).values(),
    ],
    [purchases.data, sales.data],
  );
  const report = summarizeReport(listings.data, orders, filters, admin ? null : user.uid);
  const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const areas = report.inventory.reduce(
    (out, l) => ({
      ...out,
      [l.location || "Unspecified"]:
        (out[l.location || "Unspecified"] || 0) + 1,
    }),
    {},
  );
  const loading =
    listings.loading || purchases.loading || sales.loading || enquiries.loading;
  const error =
    listings.error || purchases.error || sales.error || enquiries.error;
  async function save(e) {
    e.preventDefault();
    if (invalidDates || !name.trim()) return;
    setBusy(true);
    try {
      const data = {
        ownerId: user.uid,
        name: name.trim(),
        filters,
        updatedAt: serverTimestamp(),
      };
      if (selected) await setDoc(doc(db, "savedReports", selected), data);
      else {
        const s = await addDoc(collection(db, "savedReports"), data);
        setSelected(s.id);
      }
      ping("Report filters saved. Figures refresh from current records.");
    } catch {
      ping("Report could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="workspace-page report-page">
      <Head title="Reports & impact">
        {admin ? "Platform-wide records" : "Your listings, purchases and sales"}
        . Values are reservations, not payment receipts. Saved reports store
        filters and refresh live figures.
      </Head>
      <Notice error={error || saved.error} />
      <form className="module-form report-controls" onSubmit={save}>
        <div className="form-grid two">
          <Field label="Saved report">
            <select
              value={selected}
              onChange={(e) => {
                const r = saved.data.find((s) => s.id === e.target.value);
                setSelected(r?.id || "");
                setName(r?.name || "");
                setFilters(r?.filters || emptyFilters);
              }}
            >
              <option value="">New report</option>
              {saved.data.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Report name">
            <input
              required
              maxLength="100"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Material category">
            <select
              value={filters.category}
              onChange={(e) =>
                setFilters({ ...filters, category: e.target.value })
              }
            >
              <option value="">All categories</option>
              {[
                ...new Set([
                  ...categories.map((c) => c.name),
                  ...listings.data.map((l) => l.category),
                ]),
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Order status">
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
            >
              <option value="">All statuses</option>
              {["confirmed", "completed", "cancelled"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
          {["from", "to"].map((key) => (
            <Field
              key={key}
              label={
                key === "from" ? "Created from (UTC)" : "Created through (UTC)"
              }
            >
              <input
                type="date"
                value={filters[key]}
                onChange={(e) =>
                  setFilters({ ...filters, [key]: e.target.value })
                }
              />
            </Field>
          ))}
        </div>
        <div className="module-actions">
          <button
            className="button ink"
            disabled={
              busy ||
              !name.trim() ||
              invalidDates
            }
          >
            Save report
          </button>
          <button
            type="button"
            className="button"
            disabled={loading || !!error || invalidDates}
            onClick={() => window.print()}
          >
            Print / save PDF
          </button>
          {selected && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={async () => {
                if (!confirm("Delete this saved report?")) return;
                setBusy(true);
                try {
                  await deleteDoc(doc(db, "savedReports", selected));
                  setSelected("");
                  setName("");
                  ping("Saved report deleted.");
                } catch {
                  ping("Could not delete report.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete saved report
            </button>
          )}
        </div>
      </form>
      {invalidDates ? <p role="alert">Choose an end date on or after the start date.</p> : loading ? (
        <p role="status">Loading report records…</p>
      ) : (
        !error && (
          <section className="report-output">
            <h2>{name || "Current report"}</h2>
            <p>
              Category: {filters.category || "All"} · Status:{" "}
              {filters.status || "All"} · Created: {filters.from || "Start"} to{" "}
              {filters.to || "Today"} (UTC)
            </p>
            <dl className="report-totals">
              <div>
                <dt>Completed sales</dt>
                <dd>{money(report.completedSales)}</dd>
              </div>
              <div>
                <dt>Non-cancelled order value</dt>
                <dd>{money(report.sales)}</dd>
              </div>
              <div>
                <dt>Completed material reused</dt>
                <dd>{report.kg.toLocaleString()} kg</dd>
              </div>
              <div>
                <dt>Listings with completed exchanges</dt>
                <dd>{report.soldListings}</dd>
              </div>
              <div>
                <dt>Estimated waste saved</dt>
                <dd>{report.kg.toLocaleString()} kg</dd>
              </div>
            </dl>
            <p>
              Waste saved is a proxy equal to completed kilogram exchanges,
              assuming the material would otherwise be discarded. It is not
              audited disposal avoidance. {report.excludedMass} completed orders
              in other units are excluded; no conversion is assumed.
            </p>
            <h2>Orders by status</h2>
            <ReportTable
              headings={["Status", "Orders"]}
              entries={Object.entries(report.byStatus)}
            />
            <h2>Stock by category and unit</h2>
            <ReportTable
              headings={["Category / unit", "Remaining quantity"]}
              entries={Object.entries(report.stock)}
            />
            <h2>AI category agreement</h2>
            <p>
              {report.agreement === null
                ? "No AI-labelled listings in this selection."
                : `${report.agreement}% of ${report.reviewed} AI-labelled listings retain the suggested category.`}{" "}
              Agreement with the saved category is not independently verified AI
              accuracy.
            </p>
            <h2>Listings per area</h2>
            <ReportTable
              headings={["Area", "Listings"]}
              entries={Object.entries(areas)}
            />
            <h2>Enquiries per listing</h2>
            <ReportTable
              headings={["Listing", "Enquiries"]}
              entries={Object.entries(
                enquiries.data
                  .filter((m) =>
                    report.inventory.some((l) => l.id === m.listingId),
                  )
                  .reduce(
                    (out, m) => ({
                      ...out,
                      [m.listingId]: (out[m.listingId] || 0) + 1,
                    }),
                    {},
                  ),
              ).map(([id, count]) => [
                `${report.inventory.find((l) => l.id === id)?.name || "Listing"} (${id})`,
                count,
              ])}
            />
            <p>
              Stock and location counts cover listings created in the selected
              date range. Order totals use order creation dates. Enquiries cover
              the selected listings. Historical categories are included when
              recorded on the order.
            </p>
          </section>
        )
      )}
    </main>
  );
}
function ReportTable({ headings, entries }) {
  return entries.length ? (
    <div className="module-table-wrap">
      <table className="module-table">
        <thead>
          <tr>
            {headings.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key}>
              <th scope="row">{key}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>No matching records.</p>
  );
}
