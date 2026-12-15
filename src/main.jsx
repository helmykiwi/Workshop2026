import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/800.css";
import "@fontsource/ibm-plex-mono/400.css";
import Admin from "./admin-console";
import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from "firebase/storage";
import {
  ArrowRight,
  Bell,
  Box,
  Boxes,
  Building2,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  Gauge,
  Home,
  Leaf,
  LogOut,
  MapPin,
  Menu,
  Package,
  Plus,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingDown,
  Truck,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { auth, db, storage } from "./firebase";
import { analyseListingImage, analyseSearchImage, recommendSupplies, suggestListingPrice } from "./ai";
import { CONDITIONS } from "./pricing";
import "./styles.css";
import { OrderDesk, Connections, Reports, BuyerPreferences, BuyerMatches } from "./workshop-modules";

// Used until an admin adds categories in Firestore (Admin > Categories).
const defaultCats = [
  "Food surplus",
  "Raw material",
  "By-product",
  "Industrial waste",
  "Packaging",
];
const CategoriesContext = React.createContext(defaultCats);
const useCats = () => React.useContext(CategoriesContext);
function useCategories() {
  const [list, setList] = useState([]);
  useEffect(
    () =>
      onSnapshot(
        collection(db, "categories"),
        (s) => setList(s.docs.map((d) => ({ ...d.data(), id: d.id }))),
        () => setList([]),
      ),
    [],
  );
  return list;
}
const units = ["kg", "L", "packs", "units"];
const conditionLabel = { new: "New", used: "Used", damaged: "Damaged / seconds" };
// Live price records for the price suggestion model (signed-in users only).

const regions = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Perak",
  "Perlis",
  "Pulau Pinang",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
  "W.P. Kuala Lumpur",
  "W.P. Labuan",
  "W.P. Putrajaya",
];
const normalizeRegion = (value) =>
  value === "Kuala Lumpur" ? "W.P. Kuala Lumpur" : value;
const supplyChoices = [
  "Fresh produce",
  "Dry goods",
  "Packaging",
  "Cooking oil",
  "Coffee grounds & by-products",
  "Industrial materials",
  "Recyclables",
  "Other surplus",
];
const nav = [
  ["Dashboard", "home", Gauge],
  ["Browse", "market", Store],
  ["Sales", "my-listings", CircleDollarSign],
  ["Group buys", "group", UsersRound],
  ["Orders", "savings", CircleDollarSign],
  ["Map & messages", "connections", MapPin],
  ["Reports & impact", "reports", Leaf],
];
const money = (v) => {
  const amount = Number(v);
  if (!Number.isFinite(amount)) return "Price on request";
  return amount === 0 ? "Free" : `RM ${amount.toLocaleString("en-MY")}`;
};
function useMarketplace() {
  const [remote, setRemote] = useState([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "listings")),
        (s) => {
          setRemote(
            s.docs
              .map((d) => {
                const x = d.data();
                return {
                  ...x,
                  id: d.id,
                  qty: x.quantity,
                  place: x.location,
                  seller: x.business,
                  tone: x.category === "Food surplus" ? "tomato" : "green",
                  demo: false,
                };
              })
              .filter((listing) => listing.status === "available"),
          );
          setLoading(false);
          setError("");
        },
        () => {
          setLoading(false);
          setError(
            "Live inventory is temporarily unavailable. Please try again shortly.",
          );
        },
      ),
    [],
  );
  return {
    items: remote,
    liveCount: remote.length,
    loading,
    error,
  };
}

function App() {
  const [user, setUser] = useState(),
    [profile, setProfile] = useState(),
    [profileError, setProfileError] = useState(false),
    [authReady, setAuthReady] = useState(false),
    [authOpen, setAuthOpen] = useState(false),
    [authMode, setAuthMode] = useState("login"),
    [needsOnboarding, setNeedsOnboarding] = useState(false),
    [toast, setToast] = useState(""),
    [busy, setBusy] = useState(false),
    market = useMarketplace(),
    categories = useCategories();
  const catNames = useMemo(() => {
    const active = categories
      .filter((c) => c.active !== false)
      .map((c) => c.name)
      .sort();
    return categories.length ? active : defaultCats;
  }, [categories]);
  const ping = (t) => {
    setToast(t);
    clearTimeout(window.__toast);
    window.__toast = setTimeout(() => setToast(""), 3200);
  };
  useEffect(() => {
    let stopProfile;
    const stopAuth = onAuthStateChanged(auth, (u) => {
      stopProfile?.();
      setUser(u);
      setAuthReady(true);
      setProfile(null);
      setProfileError(false);
      setNeedsOnboarding(false);
      if (!u) return;
      stopProfile = onSnapshot(doc(db, "users", u.uid), { includeMetadataChanges: true }, (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) return;
        const next = {
          name: u.displayName || "",
          photoURL: u.photoURL || "",
          businessName: "",
          region: "W.P. Kuala Lumpur",
          category: "Food & Beverage",
          phone: "",
          lookingFor: "",
          email: u.email || "",
          ...snapshot.data(),
        };
        next.region = normalizeRegion(next.region);
        setProfile(next);
        setNeedsOnboarding(!next.onboarded && !["deactivated","deleted"].includes(next.status));
      }, () => setProfileError(true));
    });
    return () => {
      stopAuth();
      stopProfile?.();
    };
  }, []);
  async function login() {
    setBusy(true);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      setAuthOpen(false);
    } catch (e) {
      if (e.code !== "auth/popup-closed-by-user")
        ping("Google sign-in could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function emailAuth(email, password, isSignup) {
    setBusy(true);
    try {
      if (isSignup) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      setAuthOpen(false);
      return null;
    } catch (error) {
      if (error.code === "auth/email-already-in-use") {
        return "That email already has an account. Try logging in instead.";
      }
      if (error.code === "auth/invalid-credential") {
        return "That email or password does not match our records.";
      }
      if (error.code === "auth/weak-password") {
        return "Use a password with at least 6 characters.";
      }
      if (error.code === "auth/operation-not-allowed") {
        return "Email sign-up is not enabled yet. Please use Google for now.";
      }
      return "We could not continue with that email. Please try again.";
    } finally {
      setBusy(false);
    }
  }
  const openAuth = (mode = "login") => {
    setAuthMode(mode);
    setAuthOpen(true);
  };
  async function completeOnboarding(nextProfile) {
    try {
      await setDoc(
        doc(db, "users", user.uid),
        {
          ...nextProfile,
          email: user.email || "",
          onboarded: true,
          createdAt: profile?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );

      ping("Your Sisaniaga business profile is ready.");
    } catch {
      ping("Your profile could not be saved. Please try again.");
      throw Error("profile-save-failed");
    }
  }
  return (
    <CategoriesContext.Provider value={catNames}>
      {toast && <Toast text={toast} />}{" "}
      {user && profileError ? (
        <main className="auth-loading" role="alert">
          <Brand />
          <p>Unable to load your profile. Check your connection.</p>
          <button className="button ink" onClick={() => window.location.reload()}>Retry</button>
          <button className="text-link" onClick={() => signOut(auth)}>Sign out</button>
        </main>
      ) : !authReady || (user && !profile) ? (
        <main className="auth-loading" role="status" aria-live="polite">
          <Brand />
          <span>Preparing Sisaniaga…</span>
        </main>
      ) : user && needsOnboarding ? (
        <Onboarding
          user={user}
          profile={profile}
          complete={completeOnboarding}
        />
      ) : user && ["deactivated","deleted"].includes(profile?.status) ? (
        <main className="auth-loading" role="alert">
          <Brand />
          <span>
            This account has been deactivated by an administrator. Contact the
            Sisaniaga admin team to restore access.
          </span>
          <button className="button ink small" onClick={() => signOut(auth)}>
            <LogOut /> Sign out
          </button>
        </main>
      ) : user ? (
        <Workspace
          {...{ user, profile, market, ping, categories }}
        />
      ) : (
        <Landing market={market} openAuth={openAuth} />
      )}
      {!user && authOpen && (
        <AuthModal
          mode={authMode}
          setMode={setAuthMode}
          googleLogin={login}
          emailAuth={emailAuth}
          busy={busy}
          close={() => setAuthOpen(false)}
        />
      )}
    </CategoriesContext.Provider>
  );
}

function AuthModal({ mode, setMode, googleLogin, emailAuth, busy, close }) {
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  const isSignup = mode === "signup";
  const [method, setMethod] = useState("google"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    setError("");
    setPassword("");
    setConfirmPassword("");
  }, [mode, method]);
  async function submitManual(event) {
    event.preventDefault();
    if (isSignup && password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }
    const message = await emailAuth(email, password, isSignup);
    setError(message || "");
  }
  return (
    <div
      className="auth-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        className="auth-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
      >
        <button
          aria-label="Close sign in"
          className="icon-btn auth-close"
          onClick={close}
        >
          <X />
        </button>
        <Brand />
        <div className="auth-switch" role="tablist" aria-label="Account action">
          <button
            role="tab"
            aria-selected={!isSignup}
            className={!isSignup ? "active" : ""}
            onClick={() => setMode("login")}
          >
            Log in
          </button>
          <button
            role="tab"
            aria-selected={isSignup}
            className={isSignup ? "active" : ""}
            onClick={() => setMode("signup")}
          >
            Sign up
          </button>
        </div>
        <span className="auth-kicker">SISANIAGA NETWORK</span>
        <h1 id="auth-title">
          {isSignup ? "Build your business profile." : "Welcome back."}
        </h1>
        <p>
          {isSignup
            ? "Choose Google or email, then tell the network what your business needs."
            : "Use Google or your Sisaniaga email to open the command centre."}
        </p>
        <div
          className="auth-methods"
          role="tablist"
          aria-label="Sign-in method"
        >
          <button
            role="tab"
            aria-selected={method === "google"}
            className={method === "google" ? "active" : ""}
            onClick={() => setMethod("google")}
          >
            Google
          </button>
          <button
            role="tab"
            aria-selected={method === "manual"}
            className={method === "manual" ? "active" : ""}
            onClick={() => setMethod("manual")}
          >
            Email
          </button>
        </div>
        {method === "google" ? (
          <button
            className="google-button"
            onClick={googleLogin}
            disabled={busy}
          >
            <span className="google-mark">G</span>
            {busy ? "Opening Google…" : "Continue with Google"}
            <ArrowRight />
          </button>
        ) : (
          <form className="manual-auth-form" onSubmit={submitManual}>
            <Field label="Email address">
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@business.com"
              />
            </Field>
            <Field label="Password">
              <input
                required
                type="password"
                minLength="6"
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
              />
            </Field>
            {isSignup && (
              <Field label="Confirm password">
                <input
                  required
                  type="password"
                  minLength="6"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Repeat your password"
                />
              </Field>
            )}
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button className="button ink full" disabled={busy}>
              {busy
                ? "Checking details…"
                : isSignup
                  ? "Create with email"
                  : "Log in with email"}{" "}
              <ArrowRight />
            </button>
          </form>
        )}
        <small>
          {isSignup
            ? "After sign-up, we will ask for your business details."
            : "New to Sisaniaga? Choose Sign up above."}
        </small>
      </section>
    </div>
  );
}

function Onboarding({ user, profile, complete }) {
  const [form, setForm] = useState(() => ({
      name: profile?.name || user.displayName || "",
      businessName: profile?.businessName || "",
      category: profile?.category || "Food & Beverage",
      region: regions.includes(profile?.region) ? profile.region : "Selangor",
      phone: profile?.phone || "",
      lookingFor: profile?.lookingFor || "",
      photoURL: profile?.photoURL || user.photoURL || "",
    })),
    [selectedSupplies, setSelectedSupplies] = useState(() =>
      String(profile?.lookingFor || "")
        .split(",")
        .map((item) => item.trim())
        .filter((item) => supplyChoices.includes(item)),
    ),
    [photoFile, setPhotoFile] = useState(null),
    [photoPreview, setPhotoPreview] = useState(
      profile?.photoURL || user.photoURL || "",
    ),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const update = (key) => (event) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));
  const toggleSupply = (supply) => {
    setSelectedSupplies((current) =>
      current.includes(supply)
        ? current.filter((item) => item !== supply)
        : [...current, supply],
    );
  };
  const choosePhoto = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file for your profile photo.");
      return;
    }
    if (file.size >= 5 * 1024 * 1024) {
      setError("Your profile photo must be 5 MB or smaller.");
      return;
    }
    setError("");
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };
  async function submit(event) {
    event.preventDefault();
    if (!selectedSupplies.length) {
      setError("Choose at least one type of supply you are looking for.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let photoURL = form.photoURL;
      if (photoFile) {
        const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const imageRef = storageRef(
          storage,
          `profilePhotos/${user.uid}/${Date.now()}-${safeName}`,
        );
        await uploadBytes(imageRef, photoFile, { contentType: photoFile.type });
        photoURL = await getDownloadURL(imageRef);
      }
      await complete({
        ...form,
        photoURL,
        lookingFor: selectedSupplies.join(", "),
      });
    } catch {
      setError("We could not save your profile or photo. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="onboarding-shell">
      <header className="onboarding-header">
        <Brand />
        <span>SETUP / 01 OF 01</span>
      </header>
      <form className="onboarding-card" onSubmit={submit}>
        <div className="onboarding-intro">
          <span>YOUR BUSINESS PROFILE</span>
          <h1>Tell the network what helps your business move.</h1>
          <p>
            These details help Sisaniaga surface nearby supply. You can edit
            them later.
          </p>
        </div>
        <section className="onboarding-photo">
          <Avatar profile={{ ...form, photoURL: photoPreview }} />
          <div>
            <b>Profile photo</b>
            <p>
              Upload a clear business or personal photo. JPG, PNG or WebP, up to
              5 MB.
            </p>
            <label className="photo-upload">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={choosePhoto}
              />
              <span>
                {photoFile ? "Choose a different photo" : "Upload your photo"}
              </span>
            </label>
            {photoFile && (
              <small className="photo-file-name">
                {photoFile.name} ready to upload
              </small>
            )}
          </div>
        </section>
        <div className="onboarding-grid">
          <Field label="Your name">
            <input required value={form.name} onChange={update("name")} />
          </Field>
          <Field label="Business name">
            <input
              required
              value={form.businessName}
              onChange={update("businessName")}
              placeholder="e.g. Aina Bakery"
            />
          </Field>
          <Field label="Business type">
            <select value={form.category} onChange={update("category")}>
              {[
                "Food & Beverage",
                "Retail",
                "Agriculture",
                "Manufacturing",
                "Hospitality",
                "Recycling",
                "Other",
              ].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Operating area">
            <select value={form.region} onChange={update("region")}>
              {regions.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Phone number">
            <input
              required
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={update("phone")}
              placeholder="e.g. 012-345 6789"
            />
          </Field>
          <div className="onboarding-wide">
            <fieldset className="supply-picker">
              <legend>What supplies are you looking for?</legend>
              <p>Select all that apply so Sisaniaga can match you properly.</p>
              <div className="supply-options">
                {supplyChoices.map((supply) => {
                  const selected = selectedSupplies.includes(supply);
                  return (
                    <label className={selected ? "selected" : ""} key={supply}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleSupply(supply)}
                      />
                      <span>{supply}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <button className="button lime onboarding-submit" disabled={saving}>
          {saving ? "Saving profile…" : "Enter Sisaniaga"} <ArrowRight />
        </button>
      </form>
    </main>
  );
}

const Brand = ({ inverse = false, onClick, href = "#top" }) => (
  <a
    className={`brand ${inverse ? "inverse" : ""}`}
    href={href}
    onClick={onClick}
    aria-label="Sisaniaga home"
  >
    <span>
      <Route />
    </span>
    <b>Sisaniaga</b>
    <small>MY</small>
  </a>
);

function Landing({ market, openAuth }) {
  const [q, setQ] = useState(""),
    [cat, setCat] = useState("All");
  const shown = market.items.filter(
    (x) =>
      (cat === "All" || x.category === cat) &&
      `${x.name} ${x.category} ${x.place}`
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <div className="site-shell" id="top">
      <header className="public-header">
        <Brand />
        <nav>
          <a href="#exchange">Browse</a>
          <a href="#network">How it works</a>
          <a href="#impact">Less waste</a>
        </nav>
        <button className="button lime small" onClick={() => openAuth("login")}>
          Sign in <ArrowRight />
        </button>
      </header>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="live-label">
              <i /> Marketplace for Malaysian businesses
            </div>
            <h1>Give surplus a <em>second life.</em></h1>
            <p>
              Browse available stock, check the pickup area and reserve only
              the amount you need. Listing your own surplus is just as easy.
            </p>
            <div className="hero-actions">
              <a className="button lime" href="#exchange">
                Browse stock <ArrowRight />
              </a>
              <button className="text-link" onClick={() => openAuth("signup")}>List your surplus <ArrowRight /></button>
            </div>
            </div>
          <aside className="stock-board" aria-label="Available surplus">
            <header>Available now <span>{market.loading || market.error ? "…" : market.liveCount}</span></header>
            {market.error || (market.loading ? "Checking stock…" : !market.liveCount && "No stock available yet. List your surplus to get started.")}
            {market.items.slice(0,3).map(item => (
              <a key={item.id} href="#exchange" onClick={() => { setCat("All"); setQ(item.name); }}>
                <div><strong>{item.name}</strong><small>{item.category} · {item.place}</small></div>
                <b>{item.remainingQuantity ?? item.quantity} {item.unit}</b>
              </a>
            ))}
            <a href="#exchange" onClick={() => { setCat("All"); setQ(""); }}>View all stock <ArrowRight /></a>
          </aside>
        </section>
        <section className="ticker">
          {[
            "LIST SURPLUS",
            "MATCH NEARBY DEMAND",
            "TRACK IMPACT",
          ].map((x) => (
            <span key={x}>{x}</span>
          ))}
        </section>
        <section className="exchange-section" id="exchange">
          <SectionTitle
            title="Surplus near you"
            text="Search what is available, see the pickup area, and reserve what your business needs."
            side={
              <div className="exchange-count">
                <b>{market.liveCount}</b> live listings connected
              </div>
            }
          />
          <div className="exchange-toolbar">
            <label className="search-field">
              <Search />
              <input
                aria-label="Search the public exchange"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search item, category or area"
              />
            </label>
            <Filters value={cat} set={setCat} />
          </div>
          {market.error && <div className="notice">{market.error}</div>}
          <div className="listing-grid">
            {shown.map((x, i) => (
              <ListingCard key={x.id} item={x} index={i} publicMode action={() => openAuth("login")} />
            ))}
          </div>
          {market.loading && <p role="status">Loading stock…</p>}
          {!market.loading && !market.error && !shown.length && (
            <Empty
              icon={Search}
              title="No matching stock"
              text="Try another category or nearby area."
            />
          )}
        </section>
        <section className="network-section" id="network">
          <div>
            <h2>Every action moves through one shared operating loop.</h2>
            <p>
              Sisaniaga keeps sourcing, surplus, orders and impact in the
              same record—so the network becomes more useful with every
              transaction.
            </p>
            <span className="button ink demo-action">
              Business profile preview <span>DEMO</span>
            </span>
          </div>
          <ol>
            {[
              [
                "Signal supply or demand",
                "List surplus or tell the network what your business needs next.",
              ],
              [
                "Rank the useful matches",
                "Compare proximity, price, available stock and supplier reliability.",
              ],
              [
                "Keep the impact ledger",
                "Turn account activity into understandable savings and trip estimates.",
              ],
            ].map((x, i) => (
              <li key={x[0]}>
                <span>0{i + 1}</span>
                <div>
                  <b>{x[0]}</b>
                  <p>{x[1]}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="impact-section" id="impact">
          <div className="impact-word">
            LESS
            <br />
            WASTE.
          </div>
          <div>
            <Leaf />
            <h2>
              Circular economy becomes useful when it fits the purchasing day.
            </h2>
            <p>
              No separate sustainability workflow. The impact follows the
              transaction: supply reused instead of thrown away.
            </p>
          </div>
        </section>
      </main>
      <footer className="public-footer">
        <Brand inverse />
        <p>Local supply. Less waste. Better margins.</p>
        <span className="text-link light demo-link">
          Sisaniaga · Malaysia
        </span>
      </footer>
    </div>
  );
}

export function Workspace({ user, profile, market, ping, categories }) {
  const [view, setView] = useState("home"),
    [menu, setMenu] = useState(false),
    [panel, setPanel] = useState(),
    [picked, setPicked] = useState();
  // Admins run the platform and do not trade: they only get Admin, Browse (view only) and Profile.
  const isAdmin = profile?.role === "admin",
    current = isAdmin && !["admin", "market", "profile", "reports"].includes(view) ? "admin" : view;
  const go = (v) => {
    setView(v);
    setMenu(false);
    scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="workspace">
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <button
          aria-label="Close navigation"
          className="icon-btn close-nav"
          onClick={() => setMenu(false)}
        >
          <X />
        </button>
        <nav>
          {(isAdmin
            ? [["Admin", "admin", ShieldCheck], ["Browse", "market", Store], ["Reports & impact", "reports", Leaf]]
            : nav
          ).map(([label, id, Icon]) => (
            <button
              className={current === id ? "active" : ""}
              onClick={() => go(id)}
              key={id}
            >
              <Icon />
              <span>{label}</span>
              <i />
            </button>
          ))}
        </nav>
        <button className="side-profile" onClick={() => go("profile")}>
          <Avatar profile={profile} />
          <span>
            <b>{profile?.name || "Loading…"}</b>
            <small>{profile?.category}</small>
          </span>
          <ChevronDown />
        </button>
      </aside>
      {menu && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="workspace-main">
        <header className="workspace-header">
          <button
            aria-label="Open navigation"
            className="icon-btn mobile-menu"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <div />
          <section>
            {!isAdmin && (
              <button className="button ink small" onClick={() => go("sell")}>
                <Plus /> List surplus
              </button>
            )}
            <button
              aria-label="Open business profile"
              className="avatar-button"
              onClick={() => go("profile")}
            >
              <Avatar profile={profile} />
            </button>
          </section>
        </header>
        {market.error && <div className="workspace-notice">{market.error}</div>}
        {current === "home" && (
          <Command {...{ user, profile, items: market.items, go, setPicked }} />
        )}
        {current === "market" && (
          <Exchange
            {...{
              user,
              profile,
              items: market.items,
              loading: market.loading,
              setPicked,
              viewOnly: isAdmin,
            }}
          />
        )}
        {current === "group" && !isAdmin && <GroupBuys {...{ user, profile, ping }} />}
        {current === "savings" && <OrderDesk {...{ user, ping }} />}
        {current === "connections" && !isAdmin && <Connections {...{ user, profile, items: market.items, ping }} />}
        {current === "reports" && <Reports {...{ user, profile, categories, ping }} />}
        {current === "sell" && <Sell {...{ user, profile, ping, go, categories }} />}
        {current === "my-listings" && <MyListings {...{ user, ping, go }} />}
        {current === "admin" && isAdmin && (
          <Admin {...{ user, categories, ping }} />
        )}
        {current === "profile" && (
          <Profile {...{ user, profile, ping }} />
        )}
      </div>
      <nav className="mobile-tabbar" aria-label="Main navigation">
        {isAdmin ? (
          <button aria-current={current === "admin" ? "page" : undefined} className={current === "admin" ? "active" : ""} onClick={() => go("admin")}>
            <ShieldCheck />
            <span>Admin</span>
          </button>
        ) : (
          <button aria-current={current === "home" ? "page" : undefined} className={current === "home" ? "active" : ""} onClick={() => go("home")}>
            <Home />
            <span>Home</span>
          </button>
        )}
        <button aria-current={current === "market" ? "page" : undefined} className={current === "market" ? "active" : ""} onClick={() => go("market")}>
          <Store />
          <span>Browse</span>
        </button>
        {!isAdmin && (<>
        <button
          aria-current={current === "sell" ? "page" : undefined}
          className={`list-tab ${current === "sell" ? "active" : ""}`}
          onClick={() => go("sell")}
        >
          <Plus />
          <span>List</span>
        </button>
        <button aria-current={current === "my-listings" ? "page" : undefined} className={current === "my-listings" ? "active" : ""} onClick={() => go("my-listings")}>
          <CircleDollarSign />
          <span>Sales</span>
        </button>
        <button aria-current={current === "group" ? "page" : undefined} className={current === "group" ? "active" : ""} onClick={() => go("group")}>
          <UsersRound />
          <span>Groups</span>
        </button>
        </>)}
        <button aria-current={current === "profile" ? "page" : undefined} className={current === "profile" ? "active" : ""} onClick={() => go("profile")}>
          <UserRound />
          <span>Profile</span>
        </button>
      </nav>
      {picked && !isAdmin && (
        <Drawer
          title="Reserve supply"
          sub="Review listing and match quality"
          close={() => setPicked()}
        >
          <Reserve
            item={picked}
            {...{ user, profile, ping }}
            close={() => setPicked()}
          />
        </Drawer>
      )}
    </div>
  );
}

const PageHead = ({ title, text, action }) => (
  <div className="page-head">
    <div>
      <h1>{title}</h1>
      <p>{text}</p>
    </div>
    {action}
  </div>
);
function Command({ profile, items, go, setPicked, user }) {
  const [recommendations, setRecommendations] = useState([]),
    [recommendationNote, setRecommendationNote] = useState(""),
    [loadingAI, setLoadingAI] = useState(false),
    [aiError, setAiError] = useState("");
  async function getRecommendations() {
    setLoadingAI(true);
    setAiError("");
    try {
      const result = await recommendSupplies(profile, items.filter((item) => item.sellerId !== user?.uid));
      setRecommendations(result.recommendations);
      setRecommendationNote(result.note);
    } catch {
      setAiError("AI suggestions are unavailable right now. Please try again.");
    } finally {
      setLoadingAI(false);
    }
  }
  return (
    <main className="workspace-page">
      <PageHead
        title={`Welcome back, ${profile?.name?.split(" ")[0] || "there"}.`}
        text="Choose what you want to do today."
      />
      <section className="dashboard-actions">
        <button onClick={() => go("market")}>
          <Store />
          <span><b>Browse supplies</b><small>Search available stock from other businesses.</small></span>
          <ArrowRight />
        </button>
        <button onClick={() => go("sell")}>
          <Plus />
          <span><b>List surplus</b><small>Publish stock that your business wants to sell or share.</small></span>
          <ArrowRight />
        </button>
        <button onClick={() => go("group")}>
          <UsersRound />
          <span><b>View group buys</b><small>Join other businesses to combine an order.</small></span>
          <ArrowRight />
        </button>
      </section>
      <section className="ai-assistant-panel" aria-live="polite">
        <div>
          <Sparkles />
          <span><b>AI sourcing helper</b><small>Get suggestions from your business type, area and the live listings.</small></span>
        </div>
        <button className="button ghost" onClick={getRecommendations} disabled={loadingAI || !items.length}>
          {loadingAI ? "Finding matches…" : "Get suggestions"} <ArrowRight />
        </button>
        {aiError && <p className="ai-error">{aiError}</p>}
        {recommendations.length > 0 && (
          <div className="ai-recommendations">
            <p>{recommendationNote}</p>
            {recommendations.map((suggestion) => {
              const item = items.find((listing) => listing.id === suggestion.id);
              if (!item) return null;
              return <button key={item.id} onClick={() => setPicked(item)}><b>{item.name}</b><span>{suggestion.reason}</span><ArrowRight /></button>;
            })}
          </div>
        )}
      </section>
    </main>
  );
}

export function Exchange({ user, items, loading, setPicked, viewOnly = false }) {
  const cats = useCats();
  const [q, setQ] = useState(""),
    [cat, setCat] = useState("All"),
    [area, setArea] = useState("All"),
    [imageSearchBusy, setImageSearchBusy] = useState(false),
    [imageSearchNote, setImageSearchNote] = useState("");
  async function searchWithImage(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/") || file.size >= 5 * 1024 * 1024) {
      setImageSearchNote("Choose a JPG, PNG or WebP image smaller than 5 MB.");
      return;
    }
    setImageSearchBusy(true);
    setImageSearchNote("");
    try {
      const result = await analyseSearchImage(file, cats);
      setQ(result.query);
      setCat(result.category);
      setImageSearchNote(result.summary);
    } catch {
      setImageSearchNote("We could not analyse that photo. Try another clear image.");
    } finally {
      setImageSearchBusy(false);
    }
  }
  const shown = useMemo(
    () =>
      items
        .filter(
          (x) =>
            x.status === "available" &&
            (cat === "All" || x.category === cat) &&
            (area === "All" || normalizeRegion(x.place) === area) &&
            q
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((term) => term.length > 1)
              .every((term) =>
                `${x.name} ${x.place} ${x.seller} ${x.category}`
                  .toLowerCase()
                  .includes(term),
              ),
        ),
    [items, cat, area, q],
  );
  return (
    <main className="workspace-page">
      <PageHead
        title="Surplus near you"
        text={
          viewOnly
            ? "View-only marketplace. Admin accounts cannot reserve listings."
            : "Tap any item to see the seller, choose how much you need and reserve it."
        }
        action={
          <div className="result-count">
            <b>{shown.length}</b>
            <span>results</span>
          </div>
        }
      />
      <div className="exchange-controls">
        <label className="search-field light-field">
          <Search />
          <input
            aria-label="Search available supply"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search item or seller"
          />
        </label>
        <label className="button ghost image-search-button">
          <Sparkles /> {imageSearchBusy ? "Reading photo…" : "Search with photo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={searchWithImage} disabled={imageSearchBusy} />
        </label>
        <label className="select-field filter-select">
          <span>Category</span>
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            {["All", ...cats].map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label className="select-field filter-select">
          <span>Area</span>
          <select value={area} onChange={(e) => setArea(e.target.value)}>
            <option>All</option>
            {regions.map((region) => <option key={region}>{region}</option>)}
          </select>
        </label>
      </div>
      <p className="browse-helper">
        Use the filters to narrow the listings by category or pickup area.
      </p>
      {imageSearchNote && <p className="ai-search-note"><Sparkles /> {imageSearchNote}</p>}
      {loading ? (
        <Loading />
      ) : (
        <div className="listing-grid workspace-listings">
          {shown.map((x, i) => (
            <ListingCard
              key={x.id}
              item={x}
              index={i}
              owner={!viewOnly && x.sellerId === user?.uid}
              publicMode={viewOnly}
              action={viewOnly ? undefined : () => setPicked(x)}
            />
          ))}
        </div>
      )}
      {!loading && !shown.length && (
        <Empty
          icon={Search}
          title="Nothing matches this filter"
          text="Clear the category or try a broader search."
        />
      )}
    </main>
  );
}

function Demand({ profile, items, go }) {
  const plans = [
    ["Fresh produce", Leaf, "4 days", 82],
    ["Packaging", Box, "9 days", 61],
    ["Cooking oil", Package, "14 days", 38],
  ];
  return (
    <main className="workspace-page">
      <PageHead
        title="Demand plan"
        text={`A practical restock view for ${profile?.category || "your business"}, using profile signals and nearby availability.`}
      />
      <div className="forecast-board">
        {plans.map(([name, Icon, days, c]) => (
          <article key={name}>
            <Icon />
            <span>RESTOCK WINDOW</span>
            <h2>{name}</h2>
            <b>{days}</b>
            <Progress value={c} />
            <small>{c}% illustrative confidence</small>
            <button className="button ghost" onClick={() => go("market")}>
              Find available supply <ArrowRight />
            </button>
          </article>
        ))}
      </div>
      <div className="method-note">
        <ShieldCheck />
        <div>
          <b>How this plan works</b>
          <p>
            This prototype uses your profile and exchange inventory. It does not
            yet train on historical purchasing data.
          </p>
        </div>
        <span>{items.length} inventory signals</span>
      </div>
    </main>
  );
}

function GroupBuys({ user, profile, ping }) {
  const [groups, setGroups] = useState([]),
    [open, setOpen] = useState(false),
    [f, setF] = useState({
      item: "Cooking oil",
      quantity: 20,
      unit: "kg",
      deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
    });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "groupBuys")),
        (s) => setGroups(s.docs.map((d) => ({ ...d.data(), id: d.id }))),
        () => {},
      ),
    [],
  );
  async function create(e) {
    e.preventDefault();
    try {
      await addDoc(collection(db, "groupBuys"), {
        ...f,
        quantity: +f.quantity,
        ownerId: user.uid,
        ownerName: profile.name,
        region: profile.region,
        status: "open",
        memberIds: [user.uid],
        createdAt: serverTimestamp(),
      });
      ping("Group buy published to nearby members.");
      setOpen(false);
    } catch {
      ping("The group buy could not be published.");
    }
  }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
  async function removeGroup(group) {
    if (!confirm("Remove this group buy for all members?")) return;
    try {
      await deleteDoc(doc(db, "groupBuys", group.id));
      ping("Group buy removed.");
    } catch {
      ping("Could not remove group buy.");
    }
  }
  async function join(group) {
    if (group.ownerId === user.uid || group.memberIds?.includes(user.uid)) return;
    try {
      await updateDoc(doc(db, "groupBuys", group.id), {
        memberIds: arrayUnion(user.uid),
      });
      ping(`You joined the ${group.item} group buy.`);
    } catch {
      ping("This group buy could not be joined. Please try again.");
    }
  }
  return (
    <main className="workspace-page">
      <PageHead
        title="Group buys"
        text="Combine nearby demand into one stronger order and a simpler delivery route."
        action={
          <button className="button ink" onClick={() => setOpen(!open)}>
            <Plus /> Start group buy
          </button>
        }
      />
      {open && (
        <form className="inline-form" onSubmit={create}>
          <PanelHead title="New demand signal" text="Tell nearby businesses what you need and when." />
          <div className="form-grid">
            <Field label="Item needed">
              <input required value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} />
            </Field>
            <Field label="Quantity">
              <input required type="number" min="1" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />
            </Field>
            <Field label="Unit">
              <select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
                <option>kg</option><option>L</option><option>packs</option>
              </select>
            </Field>
            <Field label="Need by">
              <input required type="date" min={today} value={f.deadline} onChange={(e) => setF({ ...f, deadline: e.target.value })} />
            </Field>
          </div>
          <button className="button lime">Publish demand signal <ArrowRight /></button>
        </form>
      )}
      <section className="owned-groups">
        <PanelHead title="Live community signals" text="Group buys stored in this project" side={`${groups.length} TOTAL`} />
        {groups.length ? (
          <div className="data-table">
            {groups.map((g) => (
              <div className="data-row" key={g.id}>
                <span><b>{g.item}</b><small>{g.region}</small></span>
                <span>{g.quantity} {g.unit}</span>
                <span>{g.memberIds?.length || 1} members</span>
                <span className="chip soft">{g.status || "open"}</span>
                <span>{g.deadline}</span>
                {g.ownerId === user.uid ? (
                  <button className="text-danger" onClick={() => removeGroup(g)}>Remove group</button>
                ) : (
                  <button className="button ghost small" disabled={g.deadline < today || g.memberIds?.includes(user.uid)} onClick={() => join(g)}>
                    {g.deadline < today ? "Expired" : g.memberIds?.includes(user.uid) ? "Joined" : "Join group"}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <Empty icon={UsersRound} title="No live group buys yet" text="Start the first demand signal." />
        )}
      </section>
    </main>
  );
}

function ListingCard({ item, index, action, publicMode, owner = false }) {
  const CardContent = (publicMode && !action) || owner ? "div" : "button";
  return (
    <article className="listing-card">
      <CardContent
        {...((publicMode && !action) || owner
          ? {
              className: publicMode
                ? "listing-card-preview"
                : "listing-card-owner",
              "aria-label": owner
                ? `${item.name}, your listing`
                : `${item.name} preview`,
            }
          : { type: "button", onClick: action })}
      >
        <div className={`listing-visual tone-${item.tone}`}>
          {item.imageURL ? (
            <img src={item.imageURL} alt={`${item.name} listing`} />
          ) : (
            <Package />
          )}
          <small className="availability-badge">
            {item.status === "available" ? "Available now" : "No longer available"}
          </small>
        </div>
        <div className="listing-body">
          <span>{item.category}</span>
          <h3>{item.name}</h3>
          <p>{item.seller}</p>
          <dl>
            <div>
              <dt>Available</dt>
              <dd>
                {item.remainingQuantity ?? item.quantity ?? item.qty}{" "}
                {item.unit}
              </dd>
            </div>
            <div>
              <dt>Pickup</dt>
              <dd>{item.place || item.location || "Ask the seller"}</dd>
            </div>
          </dl>
          <footer>
            <strong>
              {money(item.price)}
              {!item.demo && <small> / {item.unit}</small>}
            </strong>
            {owner ? (
              <span className="owner-listing-label">Your listing</span>
            ) : publicMode ? (
              <span className="listing-preview-note">{action ? "Sign in to reserve" : "Preview only"}</span>
            ) : (
              <Plus aria-label="Reserve this listing" />
            )}
          </footer>
        </div>
      </CardContent>
    </article>
  );
}
function Sell({ user, profile, ping, go, categories }) {
  const cats = useCats();
  const [priceAI,setPriceAI]=useState(null),[pricingAI,setPricingAI]=useState(false);
  const [f, setF] = useState({
      name: "",
      category: cats[0],
      condition: "new",
      quantity: "",
      unit: "kg",
      location: normalizeRegion(profile?.region) || "W.P. Kuala Lumpur",
      price: 0,
    }),
    [image, setImage] = useState(null),
    [preview, setPreview] = useState(""),
    [saving, setSaving] = useState(false),
    [analysis, setAnalysis] = useState(null),
    [analysing, setAnalysing] = useState(false);
  async function chooseImage(event) {
    const file = event.target.files?.[0];
    if (
      !file ||
      !file.type.startsWith("image/") ||
      file.size >= 5 * 1024 * 1024
    ) {
      ping("Choose an image smaller than 5 MB.");
      return;
    }
    setImage(file);
    setPreview(URL.createObjectURL(file));
    setAnalysis(null);
    setAnalysing(true);
    try {
      const result = await analyseListingImage(file, cats);
      setAnalysis(result);
      setF((current) => ({
        ...current,
        name: current.name || result.title,
        category: result.category,
      }));
    } catch {
      setAnalysis({
        title: "",
        category: "",
        description: "AI photo analysis is unavailable. You can still publish this listing manually.",
        caution: "Please review the details before publishing.",
      });
    } finally {
      setAnalysing(false);
    }
  }
  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      let imageURL = "";
      if (!f.name.trim()) return ping("Enter a listing name.");
      if (!cats.includes(f.category)) return ping("Choose an active category.");
      if (image) {
        const safeName = image.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const imageRef = storageRef(
          storage,
          `listingPhotos/${user.uid}/${Date.now()}-${safeName}`,
        );
        await uploadBytes(imageRef, image, { contentType: image.type });
        imageURL = await getDownloadURL(imageRef);
      }
      await addDoc(collection(db, "listings"), {
        ...f,
        name: f.name.trim(),
        aiCategory: analysis?.category || "",
        quantity: +f.quantity,
        remainingQuantity: +f.quantity,
        price: +f.price,
        sellerId: user.uid,
        seller: profile.businessName || profile.name,
        business: profile.businessName || profile.name,
        place: f.location,
        imageURL,
        status: "available",
        createdAt: serverTimestamp(),
      });
      ping("Listing published to the exchange.");
      setF({ ...f, name: "", quantity: "", price: 0 });
      setImage(null);
      setPreview("");
      go("market");
    } catch {
      ping("The listing could not be published.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="workspace-page form-page">
      <PageHead
        title="List your surplus"
        text="Add clear stock details so nearby businesses can reserve the exact amount they need."
      />
      {!cats.length && <p role="alert">No active categories. Ask an administrator to activate one before listing.</p>}
      <form className="listing-form" onSubmit={submit}>
        <section className="listing-form-main">
          <Field label="What are you offering?">
            <input
              required
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Category">
            <select
              required value={cats.includes(f.category) ? f.category : ""}
              onChange={(e) => setF({ ...f, category: e.target.value })}
            >
              <option value="" disabled>Choose category</option>
              {cats.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Condition">
            <select
              value={f.condition}
              onChange={(e) => setF({ ...f, condition: e.target.value })}
            >
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>{conditionLabel[c]}</option>
              ))}
            </select>
          </Field>
          <div className="form-grid two">
            <Field label="Quantity">
              <input
                required
                type="number"
                min="1"
                value={f.quantity}
                onChange={(e) => setF({ ...f, quantity: e.target.value })}
              />
            </Field>
            <Field label="Unit">
              <select
                value={f.unit}
                onChange={(e) => setF({ ...f, unit: e.target.value })}
              >
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Pickup area">
            <select
              value={f.location}
              onChange={(e) => setF({ ...f, location: e.target.value })}
            >
              {regions.map((area) => (
                <option key={area}>{area}</option>
              ))}
            </select>
          </Field>
          <Field label={`Price per ${f.unit} (RM)`}>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={f.price}
              onChange={(e) => setF({ ...f, price: e.target.value })}
            />
          </Field>

          <div className="ai-note"><div>
          <button type="button" disabled={pricingAI || !f.name.trim() || !(Number(f.quantity)>0)} onClick={async()=>{
            setPricingAI(true);setPriceAI(null);
            try {const result=await suggestListingPrice(f);setPriceAI(result);setF(previous=>({...previous,price:result.price}));}
            catch(e){ping(e.message||"AI price suggestion unavailable. Try again.");}
            finally{setPricingAI(false)}
          }}>{pricingAI?"Estimating price…":"Suggest price with AI"}</button>
          {priceAI&&<p>AI estimate RM {priceAI.price.toFixed(2)} per {f.unit}. {priceAI.reason}</p>}
          <small>Review the estimate before publishing. You can adjust the price.</small>
          </div></div>
        </section>
        <aside className="listing-photo-panel">
          <b>Listing photo</b>
          <p>
            A good photo makes the listing easier to trust and helps the
              AI can suggest a clear title and category after you choose an image.
          </p>
          <label className="photo-upload">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={chooseImage}
            />
            <span>{image ? "Change photo" : "Upload photo"}</span>
          </label>
          {preview && (
            <img
              className="listing-upload-preview"
              src={preview}
              alt="Listing upload preview"
            />
          )}
          {analysis && (
            <div className="ai-note">
              <Sparkles />
              <div>
                <b>AI photo suggestion{analysis.category ? `: ${analysis.category}` : ""}</b>
                <small>{analysis.description} {analysis.caution}</small>
                {!!analysis.alternativeUses?.length && <p>Possible alternative uses (check suitability): {analysis.alternativeUses.join("; ")}</p>}
              </div>
            </div>
          )}
          {analysing && <div className="ai-note"><Sparkles /><div><b>Reading your photo…</b><small>We are checking the image for a draft title and category.</small></div></div>}
        </aside>
        <div className="form-note">
          <ShieldCheck /> Your account remains the listing owner.
        </div>
        <button className="button lime full" disabled={saving || !cats.length}>
          {saving ? "Publishing…" : "Publish listing"} <ArrowRight />
        </button>
      </form>
    </main>
  );
}
function Profile({ user, profile, ping }) {
  const [f, setF] = useState({ ...profile }),
    [photo, setPhoto] = useState(null),
    [preview, setPreview] = useState(profile?.photoURL || ""),
    [saving, setSaving] = useState(false);
  function choosePhoto(event) {
    const file = event.target.files?.[0];
    if (
      !file ||
      !file.type.startsWith("image/") ||
      file.size >= 5 * 1024 * 1024
    ) {
      ping("Choose an image smaller than 5 MB.");
      return;
    }
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }
  async function save(e) {
    e.preventDefault();
    if (!f.name?.trim() || !f.businessName?.trim()) return ping("Enter your name and business name.");
    setSaving(true);
    try {
      let photoURL = f.photoURL || "";
      if (photo) {
        const safeName = photo.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const imageRef = storageRef(
          storage,
          `profilePhotos/${user.uid}/${Date.now()}-${safeName}`,
        );
        await uploadBytes(imageRef, photo, { contentType: photo.type });
        photoURL = await getDownloadURL(imageRef);
      }
      const nextProfile = {
        name: f.name.trim(),
        businessName: f.businessName.trim(),
        region: f.region,
        category: f.category,
        phone: f.phone || "",
        lookingFor: f.lookingFor || "",
        photoURL,
      };
      await setDoc(
        doc(db, "users", user.uid),
        { ...nextProfile, updatedAt: serverTimestamp() },
        { merge: true },
      );
      setPhoto(null);
      setF({ ...f, photoURL });
      ping("Business profile updated.");
    } catch {
      ping("Profile could not be updated.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <main className="workspace-page profile-page">
      <PageHead
        title="Business profile"
        text="Keep your contact, operating area and sourcing preferences up to date for better matches."
      />
      <form className="profile-editor" onSubmit={save}>
        <section className="profile-photo-card">
          <Avatar profile={{ ...f, photoURL: preview }} />
          <div>
            <b>Profile photo</b>
            <p>
              Use your own logo or a clear photo. This replaces the Google
              account image.
            </p>
            <label className="photo-upload">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={choosePhoto}
              />
              <span>{photo ? "Change photo" : "Upload new photo"}</span>
            </label>
          </div>
        </section>
        <section className="profile-fields">
          <Field label="Business name">
            <input required maxLength={200} value={f.businessName || ""} onChange={e => setF({ ...f, businessName: e.target.value })} />
          </Field>
          <Field label="Materials needed">
            <input maxLength={500} value={f.lookingFor || ""} onChange={e => setF({ ...f, lookingFor: e.target.value })} />
          </Field>
          <Field label="Display name">
            <input
              value={f.name || ""}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </Field>
          <Field label="Region">
            <select
              value={f.region || ""}
              onChange={(e) => setF({ ...f, region: e.target.value })}
            >
              {regions.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Business category">
            <select
              value={f.category || ""}
              onChange={(e) => setF({ ...f, category: e.target.value })}
            >
              {[
                "Food & Beverage",
                "Retail",
                "Agriculture",
                "Manufacturing",
                "Hospitality",
                "Recycling",
                "Other",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Phone number">
            <input
              value={f.phone || ""}
              onChange={(e) => setF({ ...f, phone: e.target.value })}
            />
          </Field>
        </section>
        <button className="button lime full" disabled={saving}>
          {saving ? "Saving…" : "Save profile"} <Check />
        </button>
        <button type="button" className="logout" onClick={() => signOut(auth)}>
          <LogOut /> Log out
        </button>
      </form>
      {profile?.role !== "admin" && <BuyerPreferences {...{ user, profile, ping }} />}
    </main>
  );
}

function MyListings({ user, ping, go }) {
  const categoriesForEdit = useCats();
  const [myListings, setMyListings] = useState([]),
    [loadingListings, setLoadingListings] = useState(true),
    [sales, setSales] = useState([]),
    [loadingSales, setLoadingSales] = useState(true),
    [removing, setRemoving] = useState(""),
    [editing, setEditing] = useState(null);
  useEffect(() => {
    const stopListings = onSnapshot(
        query(collection(db, "listings"), where("sellerId", "==", user.uid)),
        (snapshot) => {
          setMyListings(
            snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })),
          );
          setLoadingListings(false);
        },
        () => {
          setMyListings([]);
          setLoadingListings(false);
        },
      ),
      stopSales = onSnapshot(
        query(collection(db, "orders"), where("sellerId", "==", user.uid)),
        (snapshot) => {
          setSales(
            snapshot.docs
              .map((entry) => ({ ...entry.data(), id: entry.id }))
              .sort(
                (a, b) =>
                  Number(b.createdAt?.seconds || 0) -
                  Number(a.createdAt?.seconds || 0),
              ),
          );
          setLoadingSales(false);
        },
        () => {
          setSales([]);
          setLoadingSales(false);
        },
      );
    return () => {
      stopListings();
      stopSales();
    };
  }, [user.uid]);
  const confirmedSales = sales.filter((sale) => sale.status === "confirmed"),
    totalSales = confirmedSales.reduce(
      (sum, sale) => sum + Number(sale.total || 0),
      0,
    ),
    activeListings = myListings.filter(
      (listing) => listing.status === "available",
    ).length,
    listingSales = confirmedSales.reduce((summary, sale) => {
      const current = summary[sale.listingId] || { quantity: 0, total: 0 };
      summary[sale.listingId] = {
        quantity: current.quantity + Number(sale.quantity || 0),
        total: current.total + Number(sale.total || 0),
      };
      return summary;
    }, {});
  const saleDate = (value) => {
    const date = value?.toDate?.();
    return date
      ? new Intl.DateTimeFormat("en-MY", { dateStyle: "medium" }).format(date)
      : "Date unavailable";
  };
  async function saveEdit(e, listing) {
    e.preventDefault();
    const sold = listing.quantity - (listing.remainingQuantity ?? listing.quantity),
      quantity = Number(editing.quantity);
    if (!(quantity > sold)) {
      ping(`Quantity must be more than the ${sold} ${listing.unit} already reserved.`);
      return;
    }
    setRemoving(listing.id);
    try {
      await updateDoc(doc(db, "listings", listing.id), {
        name: editing.name.trim(),
        category: editing.category,
        condition: editing.condition,
        price: Number(editing.price),
        quantity,
        remainingQuantity: quantity - sold,
        updatedAt: serverTimestamp(),
      });
      setEditing(null);
      ping("Listing updated.");
    } catch {
      ping("This listing could not be updated.");
    } finally {
      setRemoving("");
    }
  }
  async function removeListing(listing) {
    if (!window.confirm(`Delete “${listing.name}”? This cannot be undone.`))
      return;
    setRemoving(listing.id);
    try {
      await deleteDoc(doc(db, "listings", listing.id));
      ping("Listing deleted.");
    } catch {
      ping("This listing could not be deleted.");
    } finally {
      setRemoving("");
    }
  }
  return (
    <main className="workspace-page">
      <PageHead
        title="Sales"
        text="Track confirmed reservations, remaining stock and order value for each listing."
        action={
          <button className="button ink" onClick={() => go("sell")}>
            <Plus /> New listing
          </button>
        }
      />
      <BuyerMatches {...{ user, ping }} />
      {loadingListings || loadingSales ? (
        <Loading />
      ) : (
        <>
      <section className="sales-summary" aria-label="Seller order summary">
        <article>
          <span>Reserved value</span>
          <strong>{totalSales ? money(totalSales) : "RM 0"}</strong>
          <small>Value of confirmed orders, not payment received</small>
        </article>
        <article>
          <span>Confirmed orders</span>
          <strong>{confirmedSales.length}</strong>
          <small>Confirmed customer orders</small>
        </article>
        <article>
          <span>Active listings</span>
          <strong>{activeListings}</strong>
          <small>Currently visible in Browse</small>
        </article>
      </section>
      <section className="my-listings standalone-listings seller-listings">
        <PanelHead
          title="Listing performance"
          text="Stock remaining and confirmed order value for every listing."
          side={`${myListings.length} LISTINGS`}
        />
        {myListings.length ? (
          <div className="my-listing-list">
            {myListings.map((listing) => {
              const result = listingSales[listing.id] || {
                quantity: 0,
                total: 0,
              };
              return (
                <article key={listing.id}>
                  <div>
                    <b>{listing.name}</b>
                    <small>
                      {listing.remainingQuantity ?? listing.quantity} {listing.unit} left · {listing.place}
                    </small>
                  </div>
                  <span className="listing-stat">
                    <small>Sold</small>
                    <b>{result.quantity} {listing.unit}</b>
                  </span>
                  <span className="listing-stat">
                    <small>Order value</small>
                    <b>{result.total ? money(result.total) : "RM 0"}</b>
                  </span>
                  {listing.status === "available" && (
                    <button
                      className="text-link"
                      type="button"
                      disabled={removing === listing.id}
                      onClick={() =>
                        setEditing(
                          editing?.id === listing.id
                            ? null
                            : {
                                id: listing.id,
                                name: listing.name,
                                category: listing.category,
                                condition: listing.condition || "new",
                                price: listing.price,
                                quantity: listing.quantity,
                              },
                        )
                      }
                    >
                      {editing?.id === listing.id ? "Cancel edit" : "Edit"}
                    </button>
                  )}
                  <button
                    className="text-danger"
                    type="button"
                    disabled={removing === listing.id}
                    onClick={() => removeListing(listing)}
                  >
                    {removing === listing.id ? "Saving…" : "Delete listing"}
                  </button>
                  {editing?.id === listing.id && (
                    <form className="listing-edit form-grid two" onSubmit={(e) => saveEdit(e, listing)}>
                      <Field label="Name">
                        <input
                          required
                          value={editing.name}
                          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        />
                      </Field>
                      <Field label="Category">
                        <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                          {[...new Set([...categoriesForEdit, editing.category])].map((c) => <option key={c}>{c}</option>)}
                        </select>
                      </Field>
                      <Field label="Condition">
                        <select
                          value={editing.condition}
                          onChange={(e) => setEditing({ ...editing, condition: e.target.value })}
                        >
                          {CONDITIONS.map((c) => (
                            <option key={c} value={c}>{conditionLabel[c]}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label={`Total quantity (${listing.unit})`}>
                        <input
                          required
                          type="number"
                          min="1"
                          value={editing.quantity}
                          onChange={(e) => setEditing({ ...editing, quantity: e.target.value })}
                        />
                      </Field>
                      <Field label={`Price per ${listing.unit} (RM)`}>
                        <input
                          required
                          type="number"
                          min="0"
                          step="0.01"
                          value={editing.price}
                          onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                        />
                      </Field>
                      <button className="button ink small" disabled={removing === listing.id}>
                        Save changes
                      </button>
                    </form>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <Empty icon={Package} title="No listings yet" text="Create a listing when you have stock to share or sell." />
        )}
      </section>
      <section className="seller-orders">
        <PanelHead
          title="Customer orders"
          text="Every confirmed reservation made from your listings."
          side={`${confirmedSales.length} ORDERS`}
        />
        {confirmedSales.length ? (
          <div className="seller-order-table-wrap">
            <table className="seller-order-table">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Item</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Order value</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {confirmedSales.map((sale) => (
                  <tr key={sale.id}>
                    <td><b>{sale.buyerName || "Customer"}</b></td>
                    <td>{sale.itemName}</td>
                    <td>{sale.quantity} {sale.unit}</td>
                    <td><b>{money(sale.total)}</b></td>
                    <td>{saleDate(sale.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon={CircleDollarSign}
            title="No confirmed orders yet"
            text="When someone reserves one of your listings, the order and its value will appear here."
          />
        )}
      </section>
        </>
      )}
    </main>
  );
}
function Reserve({ item, user, profile, ping, close }) {
  const available = Number(
    item.remainingQuantity ?? item.quantity ?? item.qty ?? 0,
  );
  const [quantity, setQuantity] = useState(Math.min(1, available)),
    [saving, setSaving] = useState(false);
  async function reserve() {
    if (item.demo)
      return ping("This demo listing cannot create a real transaction.");
    if (item.sellerId === user.uid)
      return ping("You cannot reserve your own listing.");
    setSaving(true);
    try {
      await runTransaction(db, async (t) => {
        const ref = doc(db, "listings", item.id),
          s = await t.get(ref);
        if (!s.exists() || s.data().status !== "available")
          throw Error("unavailable");
        const live = s.data();
        if (["price", "unit", "name", "sellerId", "condition", "location", "category"].some(key => live[key] !== item[key]))
          throw Error("changed");
        if (live.sellerId === user.uid) throw Error("owner");
        const liveAvailable = Number(
          live.remainingQuantity ?? live.quantity ?? 0,
        );
        if (
          !Number.isFinite(+quantity) ||
          +quantity < 1 ||
          +quantity > liveAvailable
        )
          throw Error("quantity");
        const remainingQuantity = liveAvailable - +quantity;
        const orderRef = doc(collection(db, "orders"));
        // Rules only allow a stock drop that names this new order.
        t.update(ref, {
          remainingQuantity,
          status: remainingQuantity ? "available" : "sold",
          lastOrderId: orderRef.id,
        });
        t.set(orderRef, {
          listingId: item.id,
          itemName: live.name,
          buyerId: user.uid,
          buyerName: profile.name,
          sellerId: live.sellerId,
          sellerName: live.business,
          quantity: +quantity,
          unit: live.unit,
          category: live.category || "",
          unitPrice: +live.price || 0,
          total: (+live.price || 0) * +quantity,
          status: "confirmed",
          createdAt: serverTimestamp(),
        });
      });
      ping(`${quantity} ${item.unit} reserved and added to Orders.`);
      close();
    } catch (e) {
      ping(
        e.message === "changed" ? "Listing changed. Reopen it to review the latest price and details." : e.message === "unavailable"
          ? "This listing is no longer available."
          : e.message === "owner"
            ? "You cannot reserve your own listing."
          : e.message === "quantity"
            ? "Choose an amount within the available stock."
            : "Reservation failed. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="reserve">
      <div className={`reserve-visual tone-${item.tone}`}>
        <Package />
        <span>{item.category}</span>
      </div>
      <h2>{item.name}</h2>
      <p>
        {available} {item.unit} still available from {item.seller}
      </p>
      <div className="match-breakdown">
        <div>
          <span>Price</span>
          <b>
            {money(item.price)} / {item.unit}
          </b>
        </div>
        <div>
          <span>Available now</span>
          <b>
            {available} {item.unit}
          </b>
        </div>
        <div>
          <span>Seller</span>
          <b>{item.seller}</b>
        </div>
      </div>
      <div className="pickup">
        <MapPin />
        <span>
          <b>Pickup area</b>
          <small>{item.place}</small>
        </span>
      </div>
      {item.demo && (
        <div className="notice">
          Seeded demo inventory cannot create a transaction.
        </div>
      )}
      {!item.demo && (
        <Field label={`Amount to reserve (${item.unit})`}>
          <input
            type="number"
            min="1"
            max={available}
            value={quantity}
            onChange={(e) => {
              const next = e.target.value;
              if (next === "") return setQuantity("");
              setQuantity(Math.min(available, Math.max(1, Number(next))));
            }}
          />
        </Field>
      )}
      {!item.demo && (
        <div className="reserve-total">
          <span>Total</span>
          <b>{money((Number(item.price) || 0) * (Number(quantity) || 0))}</b>
        </div>
      )}
      <button
        className="button lime full"
        onClick={reserve}
        disabled={saving || available < 1 || quantity < 1 || quantity > available}
      >
        {saving ? "Reserving…" : item.demo ? "Demo listing" : "Reserve amount"}{" "}
        <ArrowRight />
      </button>
    </div>
  );
}

const SectionTitle = ({ title, text, side }) => (
  <div className="section-title">
    <div>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
    {side}
  </div>
);
const PanelHead = ({ title, text, side }) => (
  <div className="panel-head">
    <div>
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
    {side && <span>{side}</span>}
  </div>
);
const Filters = ({ value, set, workspace = false }) => (
  <div className={`filters ${workspace ? "workspace-filters" : ""}`}>
    {["All", ...useCats()].map((x) => (
      <button
        className={value === x ? "active" : ""}
        onClick={() => set(x)}
        key={x}
      >
        {x}
      </button>
    ))}
  </div>
);
const Progress = ({ value }) => (
  <div
    className="progress"
    role="progressbar"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-valuenow={value}
  >
    <span style={{ width: `${value}%` }} />
  </div>
);
const Metric = ({ icon: Icon, label, value, note }) => (
  <article className="metric">
    <Icon />
    <span>{label}</span>
    <strong>{value}</strong>
    <small>{note}</small>
  </article>
);
const Field = ({ label, children }) => (
  <label className="field">
    <span>{label}</span>
    {children}
  </label>
);
const Avatar = ({ profile }) =>
  profile?.photoURL ? (
    <img className="avatar" src={profile.photoURL} alt="" />
  ) : (
    <span className="avatar fallback">
      {(profile?.name || "SN").slice(0, 2).toUpperCase()}
    </span>
  );
const Toast = ({ text }) => (
  <div className="toast" role="status">
    <Check />
    {text}
  </div>
);
const Empty = ({ icon: Icon, title, text }) => (
  <div className="empty">
    <Icon />
    <h2>{title}</h2>
    <p>{text}</p>
  </div>
);
const Loading = () => (
  <div className="loading" role="status" aria-label="Loading content">
    <i />
    <i />
    <i />
    <i />
  </div>
);
function Drawer({ title, sub, close, children }) {
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  const titleId = `drawer-${title.toLowerCase().replaceAll(" ", "-")}`;
  return (
    <div
      className="drawer-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header>
          <div>
            <span>{sub}</span>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button
            aria-label={`Close ${title}`}
            className="icon-btn"
            onClick={close}
          >
            <X />
          </button>
        </header>
        {children}
      </aside>
    </div>
  );
}
if (typeof document !== "undefined") {
  createRoot(document.getElementById("root")).render(<App />);
}
