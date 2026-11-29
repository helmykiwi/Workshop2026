import { describe, expect, it } from "vitest";
import { buildModels, fit, looMae, predict, suggestPrice } from "./pricing";

const rec = (condition, quantity, pricePerUnit) => ({ category: "Packaging", unit: "units", condition, quantity, pricePerUnit });

describe("price model", () => {
  it("recovers known coefficients from exact data", () => {
    // price = 2 - 0.5*used - 1*damaged - 0.1*ln(q)
    const truth = (c, q) => 2 - (c === "used" ? 0.5 : 0) - (c === "damaged" ? 1 : 0) - 0.1 * Math.log(q);
    const data = [["new", 10], ["new", 100], ["used", 20], ["used", 500], ["damaged", 50], ["damaged", 5]]
      .map(([c, q]) => rec(c, q, truth(c, q)));
    const model = fit(data);
    expect(model.cols).toEqual([0, 1, 2, 3]);
    model.coef.forEach((v, i) => expect(v).toBeCloseTo([2, -0.5, -1, -0.1][i], 9));
    expect(predict(model, { condition: "used", quantity: 200 })).toBeCloseTo(truth("used", 200), 9);
    expect(looMae(data)).toBeCloseTo(0, 9);
  });

  it("computes leave-one-out MAE by hand for a mean-only model", () => {
    // All "new" with one quantity: only the intercept varies, so each fold predicts
    // the mean of the other three. Prices 1,2,3,6 -> errors |11/3-1|,|10/3-2|,|3-3|,|2-6| -> MAE 2.
    const data = [1, 2, 3, 6].map((p) => rec("new", 10, p));
    expect(looMae(data)).toBeCloseTo(2, 9);
  });

  it("gives no suggestion below five records or for an unknown group", () => {
    const four = [1, 2, 3, 4].map((p, i) => rec("new", 10 + i, p));
    expect(suggestPrice(four, { category: "Packaging", unit: "units", condition: "new", quantity: 10 })).toBeNull();
    const five = [...four, rec("new", 20, 5)];
    expect(suggestPrice(five, { category: "Packaging", unit: "kg", condition: "new", quantity: 10 })).toBeNull();
    expect(suggestPrice(five, { category: "Packaging", unit: "units", condition: "new", quantity: 10 })).not.toBeNull();
  });

  it("returns a range around the prediction that never goes below zero", () => {
    const data = [0.1, 0.2, 0.1, 0.3, 0.2].map((p, i) => rec("used", 100 * (i + 1), p));
    const s = suggestPrice(data, { category: "Packaging", unit: "units", condition: "used", quantity: 250 });
    expect(s.low).toBeGreaterThanOrEqual(0);
    expect(s.low).toBeLessThanOrEqual(s.price);
    expect(s.high).toBeGreaterThanOrEqual(s.price);
    expect(s.n).toBe(5);
  });

  it("groups records by category and unit and skips bad rows", () => {
    const models = buildModels([rec("new", 10, 1), { ...rec("new", 10, 1), unit: "kg" }, rec("broken", 10, 1), rec("new", 0, 1)]);
    expect(models.map((m) => [m.unit, m.n])).toEqual([["units", 1], ["kg", 1]]);
  });
});
