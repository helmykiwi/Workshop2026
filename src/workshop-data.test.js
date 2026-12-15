import { describe, it, expect } from "vitest";
import { summarizeReport } from "./workshop-data";

describe("workshop reports", () => {
  const date = { toDate: () => new Date("2026-11-29T12:00:00Z") };
  const listings = [
    {
      id: "a",
      category: "Raw material",
      unit: "kg",
      remainingQuantity: 7,
      aiCategory: "Packaging",
      createdAt: date,
    },
    {
      id: "b",
      category: "Raw material",
      unit: "units",
      remainingQuantity: 2,
      createdAt: date,
    },
  ];
  const orders = [
    {
      listingId: "a",
      category: "Raw material",
      quantity: 3,
      unit: "kg",
      total: 30,
      status: "completed",
      createdAt: date,
    },
    {
      listingId: "a",
      category: "Raw material",
      quantity: 5,
      unit: "kg",
      total: 50,
      status: "cancelled",
      createdAt: date,
    },
    {
      listingId: "b",
      category: "Raw material",
      quantity: 4,
      unit: "units",
      total: 20,
      status: "completed",
      createdAt: date,
    },
    {
      listingId: "c",
      category: "Packaging",
      quantity: 20,
      unit: "kg",
      total: 10,
      status: "confirmed",
      createdAt: date,
    },
  ];
  it("excludes cancellations and uncollected stock from impact; never adds incompatible units", () => {
    const r = summarizeReport(listings, orders);
    expect(r.sales).toBe(60);
    expect(r.kg).toBe(3);
    expect(r.soldListings).toBe(2);
    expect(r.excludedMass).toBe(1);
    expect(r.stock).toEqual({
      "Raw material / kg": 7,
      "Raw material / units": 2,
    });
    expect(r.agreement).toBe(0);
  });
  it("filters historical orders using the recorded category even without a live listing", () => {
    expect(
      summarizeReport([], orders, { category: "Packaging" }).selected,
    ).toHaveLength(1);
    expect(
      summarizeReport(listings, orders, { from: "2026-11-30" }).selected,
    ).toHaveLength(0);
    expect(
      summarizeReport(listings, orders, {
        status: "completed",
        to: "2026-11-29",
      }).selected,
    ).toHaveLength(2);
    expect(summarizeReport([], []).agreement).toBeNull();
  });
});

it("separates completed seller revenue from purchases and pending orders", () => {
  const orders = [
    {sellerId:"me",status:"completed",total:10},
    {sellerId:"other",status:"completed",total:20},
    {sellerId:"me",status:"confirmed",total:30},
    {sellerId:"me",status:"cancelled",total:40},
  ];
  expect(summarizeReport([], orders, {}, "me").completedSales).toBe(10);
  expect(summarizeReport([], orders).completedSales).toBe(30);
});
