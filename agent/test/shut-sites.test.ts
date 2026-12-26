import assert from "node:assert/strict";
import { test } from "node:test";
import { createShutSites } from "../src/shut-sites.ts";

test("a site is given up on after three failures in a row, and only that site", () => {
  const sites = createShutSites();
  sites.didNotOpen("shop.example"); sites.didNotOpen("shop.example");
  sites.opened("shop.example");
  sites.didNotOpen("shop.example"); sites.didNotOpen("shop.example");
  assert.equal(sites.isShut("shop.example"), false, "opening once starts the count again");
  sites.didNotOpen("shop.example");
  assert.equal(sites.isShut("shop.example"), true);
  assert.equal(sites.isShut("other.example"), false);
});
