import { z } from "zod";
import { storeExternalId, storeMappingSchema, type StoreMapping } from "./merchants.ts";
import { blockInstanceSchema, composePaywall, registryItemSchema } from "./registry.ts";

export {
  entitlementActive,
  entitlementAmount,
  entitlementChoice,
  entitlementMeets,
  readEntitlement,
  type ResolvedEntitlement,
} from "./access.ts";

export {
  dismissButton,
  paywallDismiss,
  paywallPrice,
  paywallPriceId,
  paywallRestore,
  priceButton,
  priceName,
  priceText,
  priceTrial,
  restoreButton,
} from "./elements.ts";

export {
  addRegistryItems,
  blockSources,
  builtinBlocks,
  composePaywall,
  defineBlock,
  defineRegistry,
  ejectBlock,
  blockInstanceSchema,
  registryDocumentSchema,
  registryItemSchema,
  type BlockInstance,
  type ComposeSource,
  type RegistryDocument,
  type RegistryItem,
} from "./registry.ts";

export {
  assertStoreMapping,
  describeStoreMapping,
  merchantAdapters,
  merchantChoices,
  merchantObject,
  storeExternalId,
  storeObjectTerms,
  storePriceType,
  type MerchantAdapter,
  type MerchantObject,
  type StoreMapping,
} from "./merchants.ts";

export const platformSchema = z.enum(["web", "ios", "android"]);
export type Platform = z.infer<typeof platformSchema>;

export const purchaseStores = ["stripe", "app_store", "play", "shopify", "gumroad"] as const;
export type PurchaseStore = (typeof purchaseStores)[number];

export function purchaseStore(value: unknown): PurchaseStore | null {
  if (typeof value !== "string") return null;
  const named = value.trim();
  return purchaseStores.find((item) => item === named) ?? null;
}

export function deviceStore(platform: Platform): PurchaseStore | null {
  if (platform === "ios") return "app_store";
  if (platform === "android") return "play";
  return null;
}

export function storeForPlatform(platform: Platform): "stripe" | "app_store" | "play" {
  if (platform === "ios") return "app_store";
  if (platform === "android") return "play";
  return "stripe";
}

export const idSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9_-]*$/,
    "Use a readable slug: lowercase letters, numbers, hyphens, or underscores.",
  );

export const settlementSchema = z.enum(["currency", "asset"]);
export type Settlement = z.infer<typeof settlementSchema>;

export const providerSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  settlement: settlementSchema.default("currency"),
});
export type SettlementProvider = z.infer<typeof providerSchema>;

export const quoteStubSummary =
  "This release records a purchase on a built-in store. It does not quote a charge or settle a store the project names.";

function quoteRelease() {
  return false;
}

export function settlementProvider(value: unknown, providers: { id: string }[] = []): string | null {
  const known = purchaseStore(value);
  if (known) return known;
  if (!quoteRelease()) return null;
  if (typeof value !== "string") return null;
  const named = value.trim();
  return providers.some((provider) => provider.id === named) ? named : null;
}

const scalarSchema = z.union([z.string(), z.number(), z.boolean()]);
export type Scalar = z.infer<typeof scalarSchema>;

const priceAmount = {
  amount: z.number().int().nonnegative(),
  currency: z.string().length(3),
};

export const billingIntervalSchema = z.enum(["month", "quarter", "year"]);
export type BillingInterval = z.infer<typeof billingIntervalSchema>;

export const priceSchema = z.discriminatedUnion("type", [
  z.object({
    ...priceAmount,
    type: z.literal("one_time"),
  }),
  z.object({
    ...priceAmount,
    type: z.literal("recurring"),
    interval: billingIntervalSchema,
  }),
]);
export type Price = z.infer<typeof priceSchema>;

const entitlementTypeSchema = z.enum(["boolean", "number", "enum"]).default("boolean");

export const entitlementSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    description: z.string().min(1).optional(),
    type: entitlementTypeSchema,
    unit: z.string().min(1).optional(),
    options: z.array(z.string().min(1)).min(1).optional(),
    aggregation: z.enum(["max", "sum"]).default("max"),
    includes: z.array(idSchema).default([]),
    scales: z.boolean().default(false),
  })
  .superRefine((entitlement, ctx) => {
    if (entitlement.scales && entitlement.type !== "number") {
      ctx.addIssue({ code: "custom", message: "Only a number scales with quantity.", path: ["scales"] });
    }
    if (entitlement.aggregation === "sum" && entitlement.type !== "number") {
      ctx.addIssue({ code: "custom", message: "Only a number adds grants together.", path: ["aggregation"] });
    }
    if (entitlement.type === "number" && !entitlement.unit) {
      ctx.addIssue({ code: "custom", message: "A number needs a unit.", path: ["unit"] });
    }
    if (entitlement.type === "enum" && !entitlement.options?.length) {
      ctx.addIssue({ code: "custom", message: "A choice needs at least one option.", path: ["options"] });
    }
  });
export type Entitlement = z.infer<typeof entitlementSchema>;

export const entitlementAttachmentSchema = z.object({
  entitlementId: idSchema,
  value: z.union([z.number(), z.string().min(1)]).nullable().optional(),
});
export type EntitlementAttachment = z.infer<typeof entitlementAttachmentSchema>;

const catalogPriceFields = {
  id: idSchema,
  nickname: z.string().min(1).optional(),
  active: z.boolean().default(true),
  trial: z.object({ days: z.number().int().positive() }).optional(),
  quantity: z.number().int().positive().optional(),
  lookupKey: z.string().min(1).optional(),
  entitlementOverride: z.boolean().optional(),
  entitlements: z.array(entitlementAttachmentSchema).min(1).optional(),
  mappings: z.array(storeMappingSchema).default([]),
};

export const catalogPriceSchema = z.discriminatedUnion("type", [
  z.object({
    ...catalogPriceFields,
    ...priceAmount,
    type: z.literal("one_time"),
  }),
  z.object({
    ...catalogPriceFields,
    ...priceAmount,
    type: z.literal("recurring"),
    interval: billingIntervalSchema,
  }),
]);
export type CatalogPrice = z.infer<typeof catalogPriceSchema>;

export const quoteSchema = z
  .strictObject({
    priceId: idSchema,
    amount: z.number().int().nonnegative(),
    expiresAt: z.string().datetime(),
    provider: z.string().min(1).optional(),
    payee: z.string().min(1).optional(),
    currency: z
      .string()
      .regex(/^[A-Za-z]{3}$/, "A currency is a three-letter code.")
      .optional(),
    asset: z.string().min(1).optional(),
  })
  .superRefine((quote, ctx) => {
    if (Boolean(quote.currency) === Boolean(quote.asset)) {
      ctx.addIssue({
        code: "custom",
        message: "A quote settles a currency or an asset.",
        path: ["currency"],
      });
    }
  })
  .transform((quote) => {
    const { currency, asset, ...shared } = quote;
    if (asset) return { ...shared, asset };
    return { ...shared, currency: currency!.toUpperCase() };
  });
export type Quote = z.infer<typeof quoteSchema>;

export const productSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  description: z.string().min(1).optional(),
  active: z.boolean().default(true),
  plan: z.boolean().default(false),
  entitlements: z.array(entitlementAttachmentSchema).min(1),
  mappings: z.array(storeMappingSchema).default([]),
  prices: z.array(catalogPriceSchema).default([]),
});
export type Product = z.infer<typeof productSchema>;

function includesCycle(entitlements: { id: string; includes: string[] }[]) {
  const byId = new Map(entitlements.map((entitlement) => [entitlement.id, entitlement.includes]));
  const state = new Map<string, "visiting" | "done">();
  const visit = (id: string): boolean => {
    const mark = state.get(id);
    if (mark === "visiting") return true;
    if (mark === "done") return false;
    state.set(id, "visiting");
    for (const included of byId.get(id) ?? []) {
      if (byId.has(included) && visit(included)) return true;
    }
    state.set(id, "done");
    return false;
  };
  return entitlements.some((entitlement) => visit(entitlement.id));
}

export function priceOverridesEntitlements(price?: {
  entitlements?: EntitlementAttachment[];
  entitlementOverride?: boolean;
}) {
  if (!price) return false;
  return price.entitlementOverride === true && Boolean(price.entitlements?.length);
}

export function grantsFor(
  product: { entitlements: EntitlementAttachment[] },
  price?: { entitlements?: EntitlementAttachment[]; entitlementOverride?: boolean },
) {
  if (priceOverridesEntitlements(price) && price?.entitlements) return price.entitlements;
  return product.entitlements;
}

export function scaledGrant(
  entitlement: { type: string; scales?: boolean } | undefined,
  value: number | string | null | undefined,
  pack?: number | null,
  copies?: number | null,
): number | string | null {
  if (!entitlement || entitlement.type !== "number") {
    return typeof value === "number" || typeof value === "string" ? value : null;
  }
  const each = typeof value === "number" ? value : 1;
  if (!entitlement.scales) return each;
  const units = pack && pack > 0 ? pack : 1;
  const bought = copies && copies > 0 ? copies : 1;
  return each * units * bought;
}

export function storeAmount(
  price: { amount: number; currency: string; mappings?: StoreMapping[] },
  provider?: string | null,
  currency?: string | null,
): { amount: number; currency: string } {
  const mapped = (price.mappings ?? []).filter((item) => item.amount != null && item.currency);
  const forProvider = provider ? mapped.filter((item) => item.provider === provider) : mapped;
  const wanted = currency?.trim().toUpperCase();
  const matched = wanted
    ? forProvider.find((item) => item.currency?.toUpperCase() === wanted)
    : undefined;
  const only = !wanted && forProvider.length === 1 ? forProvider[0] : undefined;
  const chosen = matched ?? only;
  if (chosen?.amount != null && chosen.currency) {
    return { amount: chosen.amount, currency: chosen.currency.toUpperCase() };
  }
  return { amount: price.amount, currency: price.currency };
}

export function catalogGrantsEntitlement(product: Product, entitlementId: string) {
  if (product.entitlements.some((grant) => grant.entitlementId === entitlementId)) return true;
  return product.prices.some(
    (price) =>
      priceOverridesEntitlements(price) &&
      price.entitlements?.some((grant) => grant.entitlementId === entitlementId),
  );
}

export type Purchasable = {
  id: string;
  name: string;
  productId: string;
  entitlements: EntitlementAttachment[];
  active: boolean;
  price: Price;
  trial?: { days: number };
  quantity?: number;
  storeIds: { web?: string; ios?: string; android?: string };
};

export function purchasables(
  products: Product[],
  options?: {
    includeInactive?: boolean;
    stores?: readonly ("stripe" | "app_store" | "play")[];
    provider?: string;
  },
): Purchasable[] {
  return products.flatMap((product) =>
    product.prices
      .filter((price) => options?.includeInactive || (product.active && price.active))
      .map((price) => {
        const entitlements = grantsFor(product, price);
        const shown = options?.provider ? storeAmount(price, options.provider) : price;
        return {
        id: price.id,
        name: price.nickname ?? product.name,
        productId: product.id,
        entitlements,
        active: product.active && price.active,
        price: {
          amount: shown.amount,
          currency: shown.currency,
          ...(price.type === "one_time"
            ? { type: "one_time" as const }
            : { type: "recurring" as const, interval: price.interval }),
        },
        ...(price.trial ? { trial: price.trial } : {}),
        ...(price.quantity ? { quantity: price.quantity } : {}),
        storeIds: platformStoreIds(product.mappings, price.mappings, price.currency, options?.stores),
        };
      }),
  );
}

function platformStoreIds(
  productMappings: Product["mappings"],
  priceMappings: CatalogPrice["mappings"],
  currency: string,
  stores?: readonly ("stripe" | "app_store" | "play")[],
) {
  const enabled = stores ? new Set(stores) : null;
  const web =
    enabled && !enabled.has("stripe")
      ? undefined
      : storeExternalId(priceMappings, "stripe", "price", currency);
  const ios =
    enabled && !enabled.has("app_store")
      ? undefined
      : storeExternalId(priceMappings, "app_store", "product", currency);
  const android =
    enabled && !enabled.has("play")
      ? undefined
      : (storeExternalId(priceMappings, "play", "base_plan", currency) ??
        storeExternalId(priceMappings, "play", "product", currency) ??
        storeExternalId(productMappings, "play", "subscription"));
  return {
    ...(web ? { web } : {}),
    ...(ios ? { ios } : {}),
    ...(android ? { android } : {}),
  };
}

export function findPurchasable(products: Product[], id: string) {
  return purchasables(products, { includeInactive: true }).find((item) => item.id === id);
}

export const tokensSchema = z.object({
  color: z.object({
    background: z.string(),
    foreground: z.string(),
    accent: z.string(),
    accentForeground: z.string(),
    muted: z.string(),
    mutedForeground: z.string(),
    border: z.string(),
  }),
  radius: z.number().nonnegative(),
  font: z.object({
    headline: z.number().positive(),
    body: z.number().positive(),
  }),
});
export type Tokens = z.infer<typeof tokensSchema>;

export const defaultTokens: Tokens = {
  color: {
    background: "#10140f",
    foreground: "#f4f1e8",
    accent: "#d6ff4a",
    accentForeground: "#142000",
    muted: "#1c2418",
    mutedForeground: "#b7c0ae",
    border: "#2c3826",
  },
  radius: 20,
  font: { headline: 32, body: 16 },
};

export type Filter =
  | { type: "always" }
  | { type: "platform"; platform: Platform }
  | {
      type: "attribute";
      key: string;
      op: "eq" | "neq" | "gt" | "lt";
      value: Scalar;
    }
  | { type: "entitlement"; entitlementId: string; state: "active" | "missing" }
  | { type: "and"; filters: Filter[] }
  | { type: "or"; filters: Filter[] }
  | { type: "not"; filter: Filter };

export const filterSchema: z.ZodType<Filter> = z.lazy(() =>
  z.discriminatedUnion("type", [
    z.object({ type: z.literal("always") }),
    z.object({ type: z.literal("platform"), platform: platformSchema }),
    z.object({
      type: z.literal("attribute"),
      key: z.string().min(1),
      op: z.enum(["eq", "neq", "gt", "lt"]),
      value: scalarSchema,
    }),
    z.object({
      type: z.literal("entitlement"),
      entitlementId: idSchema,
      state: z.enum(["active", "missing"]),
    }),
    z.object({ type: z.literal("and"), filters: z.array(filterSchema) }),
    z.object({ type: z.literal("or"), filters: z.array(filterSchema) }),
    z.object({ type: z.literal("not"), filter: filterSchema }),
  ]),
);

export const placementSchema = z.object({
  id: idSchema,
  description: z.string().min(1),
});
export type Placement = z.infer<typeof placementSchema>;

export const offeringSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  priceIds: z.array(idSchema).default([]),
});
export type Offering = z.infer<typeof offeringSchema>;

export const paywallBehaviorSchema = z.enum(["blocking", "non-blocking"]);
export type PaywallBehavior = z.infer<typeof paywallBehaviorSchema>;

export const paywallSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  status: z.enum(["draft", "ready"]).default("draft"),
  platforms: z.array(platformSchema).min(1),
  offeringId: idSchema.optional(),
  behavior: paywallBehaviorSchema.default("blocking"),
  priceIds: z.array(idSchema).default([]),
  tokens: tokensSchema,
  blocks: z.array(blockInstanceSchema).default([]),
  html: z.string().optional(),
});
export type Paywall = z.infer<typeof paywallSchema>;

export type Decision =
  | {
      type: "present";
      campaignId: string;
      audienceId: string;
      paywall: Paywall;
      variantIndex?: number;
    }
  | { type: "holdout"; campaignId: string; audienceId: string }
  | { type: "skip"; reason: string };

export const audienceSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  filter: filterSchema,
  paywallIds: z.array(idSchema).default([]),
});
export type Audience = z.infer<typeof audienceSchema>;

export const campaignSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  status: z.enum(["draft", "live", "paused"]).default("draft"),
  priority: z.number().int().default(0),
  placementIds: z.array(idSchema).default([]),
  audiences: z.array(audienceSchema).default([]),
});
export type Campaign = z.infer<typeof campaignSchema>;

export const membershipRoleSchema = z.object({
  id: idSchema,
  seat: z.boolean().default(true),
  billing: z.boolean().default(false),
  entitlementId: idSchema.optional(),
});
export type MembershipRole = z.infer<typeof membershipRoleSchema>;

export const projectSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    billingGraceDays: z.number().int().nonnegative().optional(),
    entitlements: z.array(entitlementSchema).default([]),
    seatEntitlementId: idSchema.optional(),
    roles: z.array(membershipRoleSchema).default([]),
    products: z.array(productSchema).default([]),
    registry: z.array(registryItemSchema).default([]),
    placements: z.array(placementSchema).default([]),
    offerings: z.array(offeringSchema).default([]),
    providers: z.array(providerSchema).default([]),
    paywalls: z.array(paywallSchema).default([]),
    campaigns: z.array(campaignSchema).default([]),
  })
  .superRefine((project, ctx) => {
    const features = new Map<string, (typeof project.entitlements)[number]>();
    for (const [index, entitlement] of project.entitlements.entries()) {
      if (features.has(entitlement.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Use each entitlement id once.",
          path: ["entitlements", index, "id"],
        });
      }
      features.set(entitlement.id, entitlement);
    }
    const productIds = new Set<string>();
    const priceIds = new Set<string>();
    project.products.forEach((product, productIndex) => {
      if (productIds.has(product.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Use each product id once.",
          path: ["products", productIndex, "id"],
        });
      }
      productIds.add(product.id);
      const granted = new Set<string>();
      product.entitlements.forEach((attachment, index) => {
        if (granted.has(attachment.entitlementId)) {
          ctx.addIssue({
            code: "custom",
            message: "Grant each entitlement once.",
            path: ["products", productIndex, "entitlements", index, "entitlementId"],
          });
        }
        granted.add(attachment.entitlementId);
      });
      product.prices.forEach((price, priceIndex) => {
        if (priceIds.has(price.id)) {
          ctx.addIssue({
            code: "custom",
            message: "Use each price id once.",
            path: ["products", productIndex, "prices", priceIndex, "id"],
          });
        }
        priceIds.add(price.id);
        if (price.entitlements?.length && price.entitlementOverride == null) {
          ctx.addIssue({
            code: "custom",
            message: "Set entitlementOverride when a price lists its own entitlements.",
            path: ["products", productIndex, "prices", priceIndex, "entitlementOverride"],
          });
        }
        if (price.entitlementOverride === true && !price.entitlements?.length) {
          ctx.addIssue({
            code: "custom",
            message: "A price that replaces the product bundle needs its own entitlements.",
            path: ["products", productIndex, "prices", priceIndex, "entitlementOverride"],
          });
        }
        const replaced = new Set<string>();
        price.entitlements?.forEach((attachment, index) => {
          if (replaced.has(attachment.entitlementId)) {
            ctx.addIssue({
              code: "custom",
              message: "Grant each entitlement once.",
              path: ["products", productIndex, "prices", priceIndex, "entitlements", index, "entitlementId"],
            });
          }
          replaced.add(attachment.entitlementId);
        });
      });
    });
    const providerIds = new Set<string>();
    project.providers.forEach((provider, index) => {
      if (purchaseStore(provider.id)) {
        ctx.addIssue({
          code: "custom",
          message: "That store is already built in.",
          path: ["providers", index, "id"],
        });
      }
      if (providerIds.has(provider.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Use each provider id once.",
          path: ["providers", index, "id"],
        });
      }
      providerIds.add(provider.id);
    });
    const settlementFor = (provider: string) => {
      if (purchaseStore(provider)) return "currency" as const;
      return project.providers.find((item) => item.id === provider)?.settlement;
    };
    const checkMapping = (provider: string, path: (string | number)[]) => {
      const settlement = settlementFor(provider);
      if (!settlement) {
        ctx.addIssue({ code: "custom", message: "Unknown store.", path: [...path, "provider"] });
        return;
      }
      if (settlement === "asset") {
        ctx.addIssue({
          code: "custom",
          message: "That store settles an asset.",
          path: [...path, "provider"],
        });
      }
    };
    project.products.forEach((product, productIndex) => {
      product.mappings.forEach((mapping, mappingIndex) => {
        checkMapping(mapping.provider, ["products", productIndex, "mappings", mappingIndex]);
      });
      product.prices.forEach((price, priceIndex) => {
        price.mappings.forEach((mapping, mappingIndex) => {
          checkMapping(mapping.provider, ["products", productIndex, "prices", priceIndex, "mappings", mappingIndex]);
        });
      });
    });
    const offeringIds = new Set<string>();
    const offerings = new Map(project.offerings.map((offering) => [offering.id, offering]));
    project.offerings.forEach((offering, index) => {
      if (offeringIds.has(offering.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Use each offering id once.",
          path: ["offerings", index, "id"],
        });
      }
      offeringIds.add(offering.id);
      offering.priceIds.forEach((priceId, priceIndex) => {
        if (!priceIds.has(priceId)) {
          ctx.addIssue({
            code: "custom",
            message: "An offering price must exist.",
            path: ["offerings", index, "priceIds", priceIndex],
          });
        }
      });
    });
    project.paywalls.forEach((paywall, index) => {
      const offering = paywall.offeringId ? offerings.get(paywall.offeringId) : undefined;
      if (paywall.offeringId && !offering) {
        ctx.addIssue({
          code: "custom",
          message: "A paywall offering must exist.",
          path: ["paywalls", index, "offeringId"],
        });
      }
      if (!paywall.offeringId && paywall.priceIds.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: "A paywall takes its prices from an offering.",
          path: ["paywalls", index, "priceIds"],
        });
      }
      const allowed = new Set(offering?.priceIds ?? []);
      paywall.blocks.forEach((block, blockIndex) => {
        for (const priceId of priceIdsOnBlock(block)) {
          if (!offering || !allowed.has(priceId)) {
            ctx.addIssue({
              code: "custom",
              message: "A block sells a price from the paywall's offering.",
              path: ["paywalls", index, "blocks", blockIndex],
            });
          }
        }
      });
    });
    if (includesCycle(project.entitlements)) {
      ctx.addIssue({
        code: "custom",
        message: "Entitlement includes cannot cycle.",
        path: ["entitlements"],
      });
    }
    for (const [index, entitlement] of project.entitlements.entries()) {
      for (const [includeIndex, included] of entitlement.includes.entries()) {
        if (included === entitlement.id) {
          ctx.addIssue({
            code: "custom",
            message: "An entitlement cannot include itself.",
            path: ["entitlements", index, "includes", includeIndex],
          });
          continue;
        }
        const target = features.get(included);
        if (!target) {
          ctx.addIssue({
            code: "custom",
            message: "An included entitlement must exist.",
            path: ["entitlements", index, "includes", includeIndex],
          });
          continue;
        }
        if (target.type !== "boolean") {
          ctx.addIssue({
            code: "custom",
            message: "An included entitlement is access, on or off.",
            path: ["entitlements", index, "includes", includeIndex],
          });
        }
      }
    }
    if (project.seatEntitlementId) {
      const allowance = features.get(project.seatEntitlementId);
      if (!allowance || allowance.type !== "number") {
        ctx.addIssue({
          code: "custom",
          message: "The seat allowance must be a number entitlement.",
          path: ["seatEntitlementId"],
        });
      }
    }
    const roleIds = new Set<string>();
    project.roles.forEach((role, index) => {
      if (roleIds.has(role.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Use each role id once.",
          path: ["roles", index, "id"],
        });
      }
      roleIds.add(role.id);
      if (role.entitlementId && role.seat) {
        ctx.addIssue({
          code: "custom",
          message: "A role entitlement belongs on a role that does not take a seat.",
          path: ["roles", index, "entitlementId"],
        });
      }
      if (role.entitlementId && !features.has(role.entitlementId)) {
        ctx.addIssue({
          code: "custom",
          message: "A role entitlement must exist.",
          path: ["roles", index, "entitlementId"],
        });
      }
    });
    if (project.roles.length > 0 && !roleIds.has("owner")) {
      ctx.addIssue({
        code: "custom",
        message: "Include an owner role. An organization is created with that role.",
        path: ["roles"],
      });
    }
    const check = (
      attachment: { entitlementId: string; value?: number | string | null },
      path: (string | number)[],
    ) => {
      const feature = features.get(attachment.entitlementId);
      if (!feature) {
        ctx.addIssue({ code: "custom", message: "Unknown entitlement.", path });
        return;
      }
      if (feature.type === "boolean" && attachment.value != null) {
        ctx.addIssue({ code: "custom", message: "An access entitlement has no amount.", path });
      }
      if (
        feature.type === "number" &&
        (typeof attachment.value !== "number" || !Number.isInteger(attachment.value) || attachment.value < 1)
      ) {
        ctx.addIssue({ code: "custom", message: "A number entitlement needs a positive amount.", path });
      }
      if (
        feature.type === "enum" &&
        (typeof attachment.value !== "string" || !feature.options?.includes(attachment.value))
      ) {
        ctx.addIssue({ code: "custom", message: "A choice entitlement must use one of its options.", path });
      }
    };
    project.products.forEach((product, productIndex) => {
      product.entitlements.forEach((attachment, index) => {
        check(attachment, ["products", productIndex, "entitlements", index]);
      });
      product.prices.forEach((price, priceIndex) => {
        price.entitlements?.forEach((attachment, index) => {
          check(attachment, ["products", productIndex, "prices", priceIndex, "entitlements", index]);
        });
      });
    });
  });
export type Project = z.infer<typeof projectSchema>;
export type ProjectInput = z.input<typeof projectSchema>;

type LiteralId<T> = T extends readonly (infer Item)[]
  ? Item extends { id: infer Id }
    ? Id extends string
      ? Id
      : string
    : string
  : string;

export type PlacementIdOf<Catalog> = Catalog extends { placements?: infer Placements }
  ? LiteralId<Placements>
  : string;

export type EntitlementIdOf<Catalog> = Catalog extends { entitlements?: infer Entitlements }
  ? LiteralId<Entitlements>
  : string;

export type ProductIdOf<Catalog> = Catalog extends { products?: infer Products } ? LiteralId<Products> : string;

export type PriceIdOf<Catalog> = Catalog extends { products?: infer Products }
  ? Products extends readonly (infer Product)[]
    ? Product extends { prices?: infer Prices }
      ? LiteralId<Prices>
      : string
    : string
  : string;

export function commercialCatalog(
  project: Pick<Project, "billingGraceDays" | "entitlements" | "seatEntitlementId" | "roles" | "products">,
) {
  return {
    billingGraceDays: project.billingGraceDays ?? null,
    entitlements: project.entitlements,
    seatEntitlementId: project.seatEntitlementId ?? null,
    roles: project.roles,
    products: project.products,
  };
}

function priceIdsOnBlock(block: { priceIds?: string[]; priceId?: string }): string[] {
  return [...(block.priceIds ?? []), ...(block.priceId ? [block.priceId] : [])];
}

export function defineProject<const Input extends ProjectInput>(input: Input) {
  const project = projectSchema.parse(input);
  const products = purchasables(project.products, { includeInactive: true });
  const offerings = new Map(project.offerings.map((offering) => [offering.id, offering.priceIds]));
  const defined = {
    ...project,
    paywalls: project.paywalls.map((paywall) => {
      const resolved = {
        ...paywall,
        priceIds: paywall.offeringId ? (offerings.get(paywall.offeringId) ?? []) : [],
      };
      return resolved.blocks.length === 0
        ? resolved
        : {
            ...resolved,
            html: composePaywall(resolved, {
              products,
              entitlements: project.entitlements,
              registry: project.registry,
            }),
          };
    }),
  };
  return defined as typeof defined & Pick<Input, "placements" | "entitlements" | "products" | "offerings">;
}

export function definePaywall(
  input: z.input<typeof paywallSchema>,
): Paywall {
  return paywallSchema.parse(input);
}

function namedSettlement(
  provider: string,
  providers: { id: string; settlement?: Settlement }[],
): { id: string; settlement: Settlement } {
  const known = purchaseStore(provider);
  if (known) return { id: known, settlement: "currency" };
  const match = providers.find((item) => item.id === provider.trim());
  if (!match) throw new Error("Unknown store.");
  return { id: match.id, settlement: match.settlement ?? "currency" };
}

export function quotePrice(
  price: { id: string; amount: number; currency: string },
  options: {
    expiresAt: string;
    amount?: number;
    currency?: string;
    asset?: string;
    provider?: string;
    providers?: { id: string; settlement?: Settlement }[];
    payee?: string;
  },
): Quote {
  if (!quoteRelease()) throw new Error(`Quote is a stub. ${quoteStubSummary}`);
  if (options.asset && options.currency) throw new Error("A quote settles a currency or an asset.");
  const named = options.provider ? namedSettlement(options.provider, options.providers ?? []) : null;
  if (options.asset && named?.settlement === "currency") throw new Error("That store settles a currency.");
  if (!options.asset && named?.settlement === "asset") throw new Error("That store settles an asset.");
  const shared = {
    priceId: price.id,
    amount: options.amount ?? price.amount,
    expiresAt: options.expiresAt,
    ...(named ? { provider: named.id } : {}),
    ...(options.payee ? { payee: options.payee } : {}),
  };
  if (options.asset) return quoteSchema.parse({ ...shared, asset: options.asset });
  return quoteSchema.parse({
    ...shared,
    currency: (options.currency ?? price.currency).toUpperCase(),
  });
}

export function formatPrice(price: Price): string {
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: price.currency,
  }).format(price.amount / 100);

  if (price.type === "one_time") return amount;
  if (price.interval === "month") return `${amount}/mo`;
  if (price.interval === "quarter") return `${amount}/qtr`;
  return `${amount}/yr`;
}

export function billingIntervalLabel(price: { type: "one_time" | "recurring"; interval?: BillingInterval }) {
  if (price.type === "one_time") return "One-time";
  if (price.interval === "month") return "Monthly";
  if (price.interval === "quarter") return "Quarterly";
  return "Yearly";
}
