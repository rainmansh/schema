import assert from "node:assert/strict";
import test from "node:test";
import { dismissButton, priceButton, priceText, restoreButton } from "./elements.ts";

test("paywall elements are the purchase, dismiss, and restore controls", () => {
  assert.equal(
    priceButton("pro_annual", `Continue · ${priceText("pro_annual")}`),
    '<button type="button" data-rainman-price="pro_annual">Continue · {{price.pro_annual.price}}</button>',
  );
  assert.match(dismissButton(), /data-rainman-dismiss/);
  assert.match(restoreButton("Restore"), /data-rainman-restore>Restore</);
});

test("a paywall element rejects an id that is not a slug", () => {
  assert.throws(() => priceButton("Pro Annual", "Continue"), /price id slug/);
});
