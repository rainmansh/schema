import assert from "node:assert/strict";
import test from "node:test";
import {
  addRegistryItems,
  defaultTokens,
  defineBlock,
  defineProject,
  defineRegistry,
  ejectBlock,
} from "./index.ts";

const products = [
  {
    id: "pro",
    name: "Pro",
    entitlements: [{ entitlementId: "pro" }],
    prices: [
      { id: "pro_annual", amount: 2999, currency: "USD", type: "recurring" as const, interval: "year" as const },
    ],
  },
];

test("defineProject composes a paywall from registry blocks", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro" }],
    products,
    registry: [
      defineBlock({
        name: "guarantee",
        sources: [],
        template: `<p>{{prop.text}}</p>`,
      }),
    ],
    offerings: [{ id: "annual", name: "Annual", priceIds: ["pro_annual"] }],
    paywalls: [
      {
        id: "annual-hero",
        name: "Annual hero",
        platforms: ["web"],
        offeringId: "annual",
        tokens: defaultTokens,
        blocks: [
          { id: "headline", block: "headline", text: "Know your caffeine" },
          { id: "plans", block: "plan-picker", priceIds: ["pro_annual"] },
          { id: "promise", block: "guarantee", text: "Cancel any time" },
          { id: "dismiss", block: "dismiss" },
        ],
      },
    ],
  });
  const html = project.paywalls[0]?.html ?? "";
  assert.match(html, /data-rainman-block="headline"/);
  assert.match(html, /data-rainman-price="pro_annual"/);
  assert.match(html, /\{\{price\.pro_annual\.price\}\}/);
  assert.match(html, /Cancel any time/);
  assert.match(html, /data-rainman-dismiss/);
  assert.match(html, /--rm-accent:#d6ff4a/);
});

test("a project block can depend on another and read an entitlement", () => {
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    entitlements: [{ id: "pro", name: "Pro access" }],
    products,
    registry: [
      defineBlock({
        name: "mark",
        sources: [],
        template: `<span>Included</span>`,
      }),
      defineBlock({
        name: "access",
        sources: ["entitlement"],
        registryDependencies: ["mark"],
        template: `{{> mark}}<ul>{{#entitlement}}<li>{{entitlement.name}}</li>{{/entitlement}}</ul>`,
      }),
    ],
    paywalls: [
      {
        id: "annual-hero",
        name: "Annual hero",
        platforms: ["web"],
        tokens: defaultTokens,
        blocks: [{ id: "access", block: "access", entitlementIds: ["pro"] }],
      },
    ],
  });
  const html = project.paywalls[0]?.html ?? "";
  assert.match(html, /Included/);
  assert.match(html, /Pro access/);
});

test("addRegistryItems copies an external registry and leaves built-in dependencies in the harness", () => {
  const acme = defineRegistry({
    name: "acme",
    items: [
      defineBlock({ name: "mark", template: "<span>Included</span>" }),
      defineBlock({
        name: "guarantee",
        registryDependencies: ["mark", "legal"],
        template: "{{> mark}}{{> legal}}<p>{{prop.text}}</p>",
      }),
    ],
  });
  const registry = addRegistryItems([], acme, ["guarantee"]);
  assert.deepEqual(
    registry.map((item) => item.name),
    ["mark", "guarantee"],
  );
  acme.items[1]!.template = "<p>Changed</p>";
  assert.equal(registry[1]?.template, "{{> mark}}{{> legal}}<p>{{prop.text}}</p>");
});

test("ejecting a built-in lets the project own and edit the template", () => {
  const owned = ejectBlock("dismiss");
  owned.template = `<button type="button" data-rainman-dismiss>Later</button>`;
  const project = defineProject({
    id: "caffeine",
    name: "Caffeine",
    registry: [owned],
    paywalls: [
      {
        id: "annual-hero",
        name: "Annual hero",
        platforms: ["web"],
        tokens: defaultTokens,
        blocks: [{ id: "dismiss", block: "dismiss" }],
      },
    ],
  });
  const html = project.paywalls[0]?.html ?? "";
  assert.match(html, /Later/);
  assert.match(html, /data-rainman-dismiss/);
  assert.doesNotMatch(html, /Not now/);
  assert.match(ejectBlock("dismiss").template, /Not now/);
});

test("an unknown source fails composition", () => {
  assert.throws(
    () =>
      defineProject({
        id: "caffeine",
        name: "Caffeine",
        registry: [
          defineBlock({
            name: "offer",
            sources: ["coupon"],
            template: `{{#coupon}}<p>{{coupon.code}}</p>{{/coupon}}`,
          }),
        ],
        paywalls: [
          {
            id: "annual-hero",
            name: "Annual hero",
            platforms: ["web"],
            tokens: defaultTokens,
            blocks: [{ id: "offer", block: "offer" }],
          },
        ],
      }),
    /No resolver for source "coupon"/,
  );
});
