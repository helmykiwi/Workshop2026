import React, { useEffect, useState } from "react";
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
import { changeOrder } from "./workshop-data";

const money = (n) =>
  `RM ${Number(n || 0).toLocaleString("en-MY", { minimumFractionDigits: 2 })}`;
const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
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
      <Head title="Map & communication">
        Publish a pickup location and send listing enquiries. Published business
        addresses are visible to visitors.
      </Head>
      <div className="filters workspace-filters">
        {["Map", "Inbox", "Sent"].map((x) => (
          <button
            key={x}
            className={tab === x ? "active" : ""}
            onClick={() => setTab(x)}
          >
            {x}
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

