import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Exchange, Workspace } from "./main";

vi.mock("./firebase", () => ({}));
vi.mock("./ai", () => ({}));

const user = { uid: "member" };
const items = [{ id: "coffee", name: "Coffee grounds", sellerId: "seller", status: "available" }];

it("opens administration with Azim's four sections and no trading shortcuts", () => {
  const html = renderToStaticMarkup(
    <Workspace user={user} profile={{ role: "admin", name: "Admin" }} market={{ items }} categories={[]} />,
  );
  for (const tab of ["Users", "Listings", "Categories", "Group buys"])
    expect(html).toContain('>' + tab + '<');
  expect(html).not.toMatch(/List surplus|Price data|My purchases/);
});

it.each(["member", "seller"])("renders read-only admin cards for %s listings", sellerId => {
  const html = renderToStaticMarkup(
    <Exchange user={user} items={[{ ...items[0], sellerId }]} viewOnly />,
  );
  expect(html).toContain("Preview only");
  expect(html).not.toMatch(/Sign in to reserve|Reserve this listing|Your listing/);
});

it("still offers reservations to a different business", () => {
  expect(renderToStaticMarkup(<Exchange user={user} items={items} />)).toContain("Reserve this listing");
});
