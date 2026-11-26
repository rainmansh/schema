import assert from "node:assert/strict";
import test from "node:test";
import {
  assertStoreMapping,
  billingIntervalLabel,
  catalogGrantsEntitlement,
  commercialCatalog,
  defaultTokens,
  defineProject,
  deviceStore,
  formatPrice,
  grantsFor,
  purchaseStore,
  quotePrice,
  settlementProvider,
  purchasables,
  scaledGrant,
  storeAmount,
  storeForPlatform,
} from "./index.ts";

test("a paywall takes its prices from an offering", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [{ id: "pro_annual", amount: 2999, currency: "USD", type: "recurring", interval: "year" }],
      },
    ],
    offerings: [{ id: "annual", name: "Annual", priceIds: ["pro_annual"] }],
    paywalls: [
      {
        id: "annual",
        name: "Annual",
        platforms: ["web"],
        offeringId: "annual",
        tokens: defaultTokens,
        blocks: [{ id: "plans", block: "plan-picker", priceIds: ["pro_annual"] }],
      },
    ],
  });
  assert.equal(project.paywalls[0]?.behavior, "blocking");
  assert.deepEqual(project.paywalls[0]?.priceIds, ["pro_annual"]);
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        paywalls: [
          {
            id: "annual",
            name: "Annual",
            platforms: ["web"],
            priceIds: ["pro_annual"],
            tokens: defaultTokens,
          },
        ],
      }),
    /offering/,
  );
});

test("a price inherits the product unless it overrides", () => {
  const product = { entitlements: [{ entitlementId: "pro" }, { entitlementId: "seats" }] };
  assert.deepEqual(grantsFor(product), product.entitlements);
  assert.deepEqual(grantsFor(product, { entitlements: [{ entitlementId: "business" }] }), product.entitlements);
  assert.deepEqual(
    grantsFor(product, { entitlementOverride: true, entitlements: [{ entitlementId: "business" }] }),
    [{ entitlementId: "business" }],
  );
  assert.deepEqual(
    grantsFor(product, { entitlementOverride: false, entitlements: [{ entitlementId: "business" }] }),
    product.entitlements,
  );
  assert.deepEqual(grantsFor(product, {}), product.entitlements);
});

test("a store amount stays on the mapping that charged", () => {
  const price = {
    amount: 499,
    currency: "USD",
    mappings: [
      { provider: "stripe", kind: "price", externalId: "price_usd", amount: 499, currency: "USD" },
      { provider: "stripe", kind: "price", externalId: "price_eur", amount: 450, currency: "EUR" },
      { provider: "app_store", kind: "product", externalId: "pro_monthly" },
    ],
  };
  assert.deepEqual(storeAmount(price, "stripe", "EUR"), { amount: 450, currency: "EUR" });
  assert.deepEqual(storeAmount(price, "app_store"), { amount: 499, currency: "USD" });
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [{ id: "pro_monthly", ...price, type: "recurring", interval: "month" }],
      },
    ],
  });
  const [offered] = purchasables(project.products, { provider: "stripe" });
  assert.equal(offered?.price.amount, 499);
  assert.equal(offered?.storeIds.web, "price_usd");
});

test("purchasables use the price id and hide inactive prices", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [
      { id: "pro", name: "Pro" },
      { id: "seats", name: "Seats", type: "number", unit: "seats" },
    ],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [
          {
            id: "pro_monthly",
            amount: 499,
            currency: "USD",
            type: "recurring",
            interval: "month",
          },
          {
            id: "retired",
            active: false,
            amount: 100,
            currency: "USD",
            type: "one_time",
            entitlementOverride: true,
            entitlements: [{ entitlementId: "pro" }, { entitlementId: "seats", value: 5 }],
          },
        ],
      },
    ],
  });

  const live = purchasables(project.products);
  assert.deepEqual(
    live.map((item) => item.id),
    ["pro_monthly"],
  );
  assert.equal(live[0]?.productId, "pro");
  assert.equal(live[0]?.entitlements[0]?.entitlementId, "pro");

  const retired = purchasables(project.products, { includeInactive: true }).find((item) => item.id === "retired");
  assert.equal(retired?.active, false);
  assert.equal(catalogGrantsEntitlement(project.products[0]!, "seats"), true);
  assert.equal(catalogGrantsEntitlement(project.products[0]!, "missing"), false);
});

test("purchasables keep store ids for the providers passed in", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        mappings: [{ provider: "play", kind: "subscription", externalId: "pro" }],
        entitlements: [{ entitlementId: "pro" }],
        prices: [
          {
            id: "pro_annual",
            amount: 4999,
            currency: "USD",
            type: "recurring",
            interval: "year",
            mappings: [
              { provider: "stripe", kind: "price", externalId: "price_123" },
              { provider: "app_store", kind: "product", externalId: "pro_annual" },
              { provider: "play", kind: "base_plan", externalId: "annual" },
            ],
          },
        ],
      },
    ],
  });

  assert.deepEqual(purchasables(project.products)[0]?.storeIds, {
    web: "price_123",
    ios: "pro_annual",
    android: "annual",
  });
  assert.deepEqual(purchasables(project.products, { stores: ["stripe"] })[0]?.storeIds, {
    web: "price_123",
  });
});

test("several store mappings use the list currency and leave the id unset when none matches", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [
          {
            id: "pro_monthly",
            amount: 499,
            currency: "USD",
            type: "recurring",
            interval: "month",
            mappings: [
              { provider: "stripe", kind: "price", externalId: "price_eur", amount: 450, currency: "EUR" },
              { provider: "stripe", kind: "price", externalId: "price_gbp", amount: 400, currency: "GBP" },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(purchasables(project.products)[0]?.storeIds.web, undefined);
});

test("catalog records reject slugs, empty grant sets, and the wrong billing shape", () => {
  assert.throws(() =>
    defineProject({
      id: "Bad Id",
      name: "Bad",
      entitlements: [{ id: "pro", name: "Pro" }],
    }),
  );
  assert.throws(() =>
    defineProject({
      id: "caffeine",
      name: "Caffeine",
      entitlements: [{ id: "Pro", name: "Pro" }],
    }),
  );
  assert.throws(() =>
    defineProject({
      id: "caffeine",
      name: "Caffeine",
      entitlements: [{ id: "pro", name: "Pro" }],
      products: [{ id: "pro", name: "Pro", entitlements: [], prices: [] }],
    }),
  );
  assert.throws(() =>
    defineProject({
      id: "caffeine",
      name: "Caffeine",
      entitlements: [{ id: "pro", name: "Pro" }],
      products: [
        {
          id: "pro",
          name: "Pro",
          entitlements: [{ entitlementId: "pro" }],
          prices: [{ id: "monthly", amount: 499, currency: "US", type: "recurring", interval: "month" }],
        },
      ],
    }),
  );
  assert.throws(() =>
    defineProject({
      id: "caffeine",
      name: "Caffeine",
      entitlements: [{ id: "pro", name: "Pro" }],
      products: [
        {
          id: "pro",
          name: "Pro",
          entitlements: [{ entitlementId: "pro" }],
          prices: [
            {
              id: "once",
              amount: -1,
              currency: "USD",
              type: "one_time",
              interval: "year",
            },
          ],
        },
      ],
    }),
  );
});

test("store mappings only accept the object that belongs on that record", () => {
  assert.deepEqual(assertStoreMapping("stripe", "price", "price", "price_abc123"), {
    provider: "stripe",
    kind: "price",
    externalId: "price_abc123",
  });
  assert.throws(() => assertStoreMapping("stripe", "price", "product", "price_abc123"), /belongs here/);
  assert.throws(() => assertStoreMapping("stripe", "product", "product", "not_a_product"), /prod_/);
  assert.throws(() => assertStoreMapping("play", "base_plan", "product", "plan"), /belongs here/);
  assert.throws(() => assertStoreMapping("nope", "price", "price", "price_abc"), /belongs here/);
});

test("a grace period is a count of days", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    billingGraceDays: 3,
    entitlements: [{ id: "credits", name: "Credits", type: "number", unit: "credits" }],
    roles: [{ id: "owner", billing: true }],
  });
  assert.equal(project.billingGraceDays, 3);
  assert.equal(project.entitlements[0]?.unit, "credits");
  assert.equal(project.roles[0]?.billing, true);
});

test("a role list keeps an owner and names a real entitlement", () => {
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        roles: [{ id: "member" }],
      }),
    /owner role/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        roles: [{ id: "owner" }, { id: "owner" }],
      }),
    /role id once/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        roles: [{ id: "owner", seat: false, entitlementId: "missing" }],
      }),
    /must exist/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        roles: [{ id: "owner", entitlementId: "pro" }],
      }),
    /does not take a seat/,
  );
});

test("a requested currency never charges a different mapping", () => {
  const price = {
    amount: 499,
    currency: "USD",
    mappings: [
      { provider: "stripe", kind: "price", externalId: "price_eur", amount: 450, currency: "EUR" },
      { provider: "stripe", kind: "price", externalId: "price_free", amount: 0, currency: "JPY" },
      { provider: "app_store", kind: "product", externalId: "pro_monthly" },
    ],
  };
  assert.deepEqual(storeAmount(price, "stripe", " eur "), { amount: 450, currency: "EUR" });
  assert.deepEqual(storeAmount(price, "stripe", "JPY"), { amount: 0, currency: "JPY" });
  assert.deepEqual(storeAmount(price, "stripe", "GBP"), { amount: 499, currency: "USD" });
  assert.deepEqual(storeAmount(price, "stripe"), { amount: 499, currency: "USD" });
  assert.deepEqual(
    storeAmount(
      {
        amount: 499,
        currency: "USD",
        mappings: [{ provider: "stripe", kind: "price", externalId: "price_eur", amount: 450, currency: "EUR" }],
      },
      "stripe",
    ),
    { amount: 450, currency: "EUR" },
  );
  assert.deepEqual(storeAmount(price, "app_store", "EUR"), { amount: 499, currency: "USD" });
});

test("a store name is exact and a web device does not pick one", () => {
  assert.equal(purchaseStore(" stripe "), "stripe");
  assert.equal(purchaseStore("STRIPE"), null);
  assert.equal(purchaseStore("paypal"), null);
  assert.equal(purchaseStore(""), null);
  assert.equal(purchaseStore(null), null);
  assert.equal(settlementProvider(" stripe ", []), "stripe");
  assert.equal(settlementProvider("x402", []), null);
  assert.equal(settlementProvider("x402", [{ id: "x402", name: "x402" }]), null);
  assert.equal(deviceStore("ios"), "app_store");
  assert.equal(deviceStore("android"), "play");
  assert.equal(deviceStore("web"), null);
  assert.equal(storeForPlatform("web"), "stripe");
});

test("a quote names a price, and a provider is another store", () => {
  const price = { id: "api_call", amount: 2, currency: "usd" };
  assert.throws(() => quotePrice(price, { expiresAt: "2026-11-25T00:00:00.000Z" }), /Quote is a stub/);
  const named = defineProject({
    id: "caffeine",
    name: "Caffeine",
    providers: [{ id: "x402", name: "x402" }],
  });
  assert.equal(named.providers[0]?.settlement, "currency");
  const priced = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    providers: [{ id: "walmart", name: "Walmart" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [
          {
            id: "monthly",
            amount: 499,
            currency: "usd",
            type: "recurring",
            interval: "month",
            mappings: [{ provider: "walmart", kind: "offer", externalId: "offer_1", amount: 499, currency: "USD" }],
          },
        ],
      },
    ],
  });
  assert.equal(priced.products[0]?.prices[0]?.mappings[0]?.provider, "walmart");
  assert.throws(
    () => defineProject({ id: "caffeine", name: "Caffeine", providers: [{ id: "stripe", name: "Stripe" }] }),
    /built in/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        providers: [{ id: "x402", name: "x402", settlement: "asset" }],
        products: [
          {
            id: "pro",
            name: "Pro",
            entitlements: [{ entitlementId: "pro" }],
            mappings: [{ provider: "x402", kind: "price", externalId: "call" }],
          },
        ],
      }),
    /settles an asset/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }],
        products: [
          {
            id: "pro",
            name: "Pro",
            entitlements: [{ entitlementId: "pro" }],
            mappings: [{ provider: "paypal", kind: "price", externalId: "plan" }],
          },
        ],
      }),
    /Unknown store/,
  );
});

test("an override without a list inherits, and a store amount needs both amount and currency", () => {
  const product = { entitlements: [{ entitlementId: "pro" }] };
  assert.deepEqual(grantsFor(product, { entitlementOverride: true }), product.entitlements);
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro" }, { id: "business", name: "Business" }],
        products: [
          {
            id: "pro",
            name: "Pro",
            entitlements: [{ entitlementId: "pro" }],
            prices: [
              {
                id: "pro_monthly",
                amount: 500,
                currency: "USD",
                type: "recurring",
                interval: "month",
                entitlements: [{ entitlementId: "business" }],
              },
            ],
          },
        ],
      }),
    /entitlementOverride/,
  );
  assert.throws(() =>
    defineProject({
      id: "caffeine",
      name: "Caffeine",
      entitlements: [{ id: "pro", name: "Pro" }],
      products: [
        {
          id: "pro",
          name: "Pro",
          entitlements: [{ entitlementId: "pro" }],
          prices: [
            {
              id: "pro_monthly",
              amount: 499,
              currency: "USD",
              type: "recurring",
              interval: "month",
              mappings: [{ provider: "stripe", kind: "price", externalId: "price_123", amount: 499 }],
            },
          ],
        },
      ],
    }),
  );
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [
          {
            id: "pro_monthly",
            amount: 499,
            currency: "USD",
            type: "recurring",
            interval: "month",
            mappings: [{ provider: "stripe", kind: "price", externalId: "price_free", amount: 0, currency: "JPY" }],
          },
        ],
      },
    ],
    offerings: [{ id: "monthly", name: "Monthly", priceIds: ["pro_monthly"] }],
    paywalls: [
      {
        id: "offer",
        name: "Offer",
        platforms: ["web"],
        offeringId: "monthly",
        tokens: defaultTokens,
      },
    ],
  });
  const renamed = defineProject({ ...project, name: "Renamed", paywalls: [{ ...project.paywalls[0]!, name: "Other" }] });
  assert.equal(JSON.stringify(commercialCatalog(project)), JSON.stringify(commercialCatalog(renamed)));
});

test("the catalog keeps one id for each entitlement, product, and price", () => {
  const base = {
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products: [
      {
        id: "pro",
        name: "Pro",
        entitlements: [{ entitlementId: "pro" }],
        prices: [{ id: "pro_monthly", amount: 499, currency: "USD", type: "recurring" as const, interval: "month" as const }],
      },
    ],
  };
  assert.throws(() => defineProject({ ...base, entitlements: [{ id: "pro", name: "Pro" }, { id: "pro", name: "Again" }] }), /entitlement id/);
  assert.throws(
    () =>
      defineProject({
        ...base,
        products: [
          base.products[0]!,
          { id: "pro", name: "Again", entitlements: [{ entitlementId: "pro" }] },
        ],
      }),
    /product id/,
  );
  assert.throws(
    () =>
      defineProject({
        ...base,
        products: [
          {
            ...base.products[0]!,
            prices: [
              base.products[0]!.prices[0]!,
              { id: "pro_monthly", amount: 100, currency: "USD", type: "one_time" },
            ],
          },
        ],
      }),
    /price id/,
  );
  assert.throws(
    () =>
      defineProject({
        ...base,
        products: [
          {
            ...base.products[0]!,
            entitlements: [{ entitlementId: "pro" }, { entitlementId: "pro" }],
          },
        ],
      }),
    /Grant each entitlement once/,
  );
  assert.throws(
    () =>
      defineProject({
        ...base,
        products: [
          {
            ...base.products[0]!,
            prices: [{ ...base.products[0]!.prices[0]!, entitlementOverride: true }],
          },
        ],
      }),
    /replaces the product bundle/,
  );
  assert.throws(
    () =>
      defineProject({
        ...base,
        entitlements: [{ id: "seats", name: "Seats", type: "number", unit: "seats" }],
        products: [
          {
            id: "pro",
            name: "Pro",
            entitlements: [{ entitlementId: "seats", value: 0 }],
          },
        ],
      }),
    /positive amount/,
  );
  assert.throws(
    () =>
      defineProject({
        ...base,
        entitlements: [
          { id: "pro", name: "Pro", includes: ["team"] },
          { id: "team", name: "Team", includes: ["pro"] },
        ],
      }),
    /cannot cycle/,
  );
});

test("a number states its amount, and only a scaling number uses quantity", () => {
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "seats", name: "Seats", type: "number", unit: "seats" }],
        products: [{ id: "pro", name: "Pro", entitlements: [{ entitlementId: "seats" }] }],
      }),
    /positive amount/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro", scales: true }],
      }),
    /scales/,
  );
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        entitlements: [{ id: "pro", name: "Pro", aggregation: "sum" }],
      }),
    /adds grants together/,
  );
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [
      { id: "pro", name: "Pro" },
      { id: "seats", name: "Seats", type: "number", unit: "seats", scales: true },
      { id: "bandwidth", name: "Bandwidth", type: "number", unit: "GB" },
    ],
    products: [
      {
        id: "pro",
        name: "Pro",
        plan: true,
        entitlements: [
          { entitlementId: "pro" },
          { entitlementId: "seats", value: 1 },
          { entitlementId: "bandwidth", value: 1000 },
        ],
      },
    ],
  });
  assert.equal(project.products[0]?.plan, true);
  assert.equal(project.entitlements.find((item) => item.id === "bandwidth")?.scales, false);
  const seats = project.entitlements.find((item) => item.id === "seats");
  const bandwidth = project.entitlements.find((item) => item.id === "bandwidth");
  assert.equal(scaledGrant(seats, 1, 8, 2), 16);
  assert.equal(scaledGrant(bandwidth, 1000, 8, 2), 1000);
  assert.equal(scaledGrant(seats, undefined, undefined, undefined), 1);
});

test("price labels follow the billing type", () => {
  assert.equal(formatPrice({ amount: 499, currency: "USD", type: "recurring", interval: "month" }), "$4.99/mo");
  assert.equal(formatPrice({ amount: 2499, currency: "USD", type: "recurring", interval: "quarter" }), "$24.99/qtr");
  assert.equal(formatPrice({ amount: 2999, currency: "USD", type: "recurring", interval: "year" }), "$29.99/yr");
  assert.equal(formatPrice({ amount: 19900, currency: "USD", type: "one_time" }), "$199.00");
  assert.equal(billingIntervalLabel({ type: "one_time" }), "One-time");
  assert.equal(billingIntervalLabel({ type: "recurring", interval: "month" }), "Monthly");
  assert.equal(billingIntervalLabel({ type: "recurring", interval: "quarter" }), "Quarterly");
  assert.equal(billingIntervalLabel({ type: "recurring", interval: "year" }), "Yearly");
});
