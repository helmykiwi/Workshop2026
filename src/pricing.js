// Price suggestion model (proposal Module 2).
// One ordinary least squares model per category + unit:
//   pricePerUnit ~ 1 + [condition is "used"] + [condition is "damaged"] + ln(quantity)
// ("new" is the baseline condition). Accuracy is leave-one-out cross-validation
// mean absolute error (MAE); the suggested range is prediction +/- MAE.
// notebooks/price_model.ipynb fits the same model with scikit-learn.

export const CONDITIONS = ["new", "used", "damaged"];
// shortcut: fixed minimum, below it a fit is too noisy to show; raise it once real data grows.
export const MIN_RECORDS = 5;

const row = (r) => [1, r.condition === "used" ? 1 : 0, r.condition === "damaged" ? 1 : 0, Math.log(r.quantity)];

// Keep only columns that vary in this data (a dummy that is all 0 or all 1, or a
// constant ln(quantity), carries no information and would make the fit singular).
function usableColumns(records) {
  const X = records.map(row);
  return [0, 1, 2, 3].filter((j) => {
    if (j === 0) return true;
    const first = X[0][j];
    return X.some((x) => Math.abs(x[j] - first) > 1e-12);
  });
}

// Solves A x = b by Gaussian elimination with partial pivoting. Returns null if singular.
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// Fits OLS on the records. Returns { cols, coef } or null if the data cannot be fitted.
export function fit(records) {
  if (!records.length) return null;
  let cols = usableColumns(records);
  // Fewer records than parameters: drop ln(quantity), then the condition dummies.
  while (cols.length > records.length) cols = cols.slice(0, -1);
  const X = records.map((r) => cols.map((j) => row(r)[j])), y = records.map((r) => r.pricePerUnit);
  const XtX = cols.map((_, a) => cols.map((_, b) => X.reduce((s, x) => s + x[a] * x[b], 0)));
  const Xty = cols.map((_, a) => X.reduce((s, x, i) => s + x[a] * y[i], 0));
  const coef = solve(XtX, Xty);
  return coef && { cols, coef };
}

export function predict(model, { condition, quantity }) {
  const x = row({ condition, quantity });
  return model.cols.reduce((s, j, i) => s + model.coef[i] * x[j], 0);
}

// Leave-one-out MAE: fit on all records but one, predict the one left out.
export function looMae(records) {
  let total = 0;
  for (let i = 0; i < records.length; i++) {
    const model = fit(records.filter((_, k) => k !== i));
    if (!model) return null;
    total += Math.abs(predict(model, records[i]) - records[i].pricePerUnit);
  }
  return total / records.length;
}

const usable = (r) =>
  CONDITIONS.includes(r.condition) && Number(r.quantity) > 0 && Number.isFinite(Number(r.pricePerUnit));

// Groups price records by category + unit and fits one model per group (for the admin report).
export function buildModels(records) {
  const groups = {};
  for (const r of records.filter(usable)) {
    const key = `${r.category}|${r.unit}`;
    (groups[key] ||= []).push({ ...r, quantity: +r.quantity, pricePerUnit: +r.pricePerUnit });
  }
  return Object.entries(groups).map(([key, rs]) => {
    const [category, unit] = key.split("|"), enough = rs.length >= MIN_RECORDS;
    const model = enough ? fit(rs) : null;
    return { category, unit, n: rs.length, model, mae: model ? looMae(rs) : null };
  });
}

// Suggested price range for one listing, or null when there is too little data.
export function suggestPrice(records, { category, unit, condition, quantity }) {
  if (!(Number(quantity) > 0) || !CONDITIONS.includes(condition)) return null;
  const m = buildModels(records).find((g) => g.category === category && g.unit === unit);
  if (!m?.model || m.mae == null) return null;
  const price = Math.max(0, predict(m.model, { condition, quantity: +quantity }));
  const round = (v) => Math.round(v * 100) / 100;
  return {
    price: round(price),
    low: round(Math.max(0, price - m.mae)),
    high: round(price + m.mae),
    mae: round(m.mae),
    n: m.n,
  };
}
