import { z } from "zod";

export const storeMappingSchema = z
  .object({
    provider: z.string().min(1),
    kind: z.string().min(1),
    externalId: z.string().min(1),
    amount: z.number().int().nonnegative().optional(),
    currency: z.string().length(3).optional(),
  })
  .superRefine((mapping, ctx) => {
    const hasAmount = mapping.amount != null;
    const hasCurrency = mapping.currency != null;
    if (hasAmount !== hasCurrency) {
      ctx.addIssue({
        code: "custom",
        message: "A store amount needs an amount and a currency.",
        path: ["amount"],
      });
    }
  });
export type StoreMapping = z.infer<typeof storeMappingSchema>;

export type MerchantObject = {
  kind: string;
  attachesTo: "product" | "price";
  label: string;
  idLabel: string;
  placeholder: string;
  pattern: RegExp;
  hint: string;
};

export type MerchantAdapter = {
  id: string;
  name: string;
  objects: MerchantObject[];
};

function object(
  kind: string,
  attachesTo: "product" | "price",
  label: string,
  idLabel: string,
  placeholder: string,
  pattern: RegExp,
  hint: string,
): MerchantObject {
  return { kind, attachesTo, label, idLabel, placeholder, pattern, hint };
}

export const merchantAdapters: MerchantAdapter[] = [
  {
    id: "stripe",
    name: "Stripe",
    objects: [
      object(
        "product",
        "product",
        "Product",
        "Product id",
        "prod_...",
        /^prod_[A-Za-z0-9]+$/,
        "A Stripe product id starts with prod_.",
      ),
      object(
        "price",
        "price",
        "Price",
        "Price id",
        "price_...",
        /^price_[A-Za-z0-9]+$/,
        "A Stripe price id starts with price_.",
      ),
    ],
  },
  {
    id: "app_store",
    name: "App Store",
    objects: [
      object(
        "product",
        "price",
        "In-App Purchase",
        "Product ID",
        "caffeine_pro_annual",
        /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
        "Use the product ID from App Store Connect.",
      ),
    ],
  },
  {
    id: "play",
    name: "Google Play",
    objects: [
      object(
        "subscription",
        "product",
        "Subscription",
        "Product id",
        "pro",
        /^[a-z][a-z0-9_]*$/,
        "One Play subscription can hold several base plans.",
      ),
      object(
        "base_plan",
        "price",
        "Base plan",
        "Base plan id",
        "annual",
        /^[a-z0-9][a-z0-9-]*$/,
        "A base plan id belongs to the Play subscription on the product.",
      ),
      object(
        "product",
        "price",
        "Product",
        "Product id",
        "caffeine_pro_annual",
        /^[a-z][a-z0-9_]*$/,
        "Use this when the price is its own Play product.",
      ),
    ],
  },
  {
    id: "shopify",
    name: "Shopify",
    objects: [
      object(
        "product",
        "product",
        "Product",
        "Product id",
        "gid://shopify/Product/123",
        /^(?:gid:\/\/shopify\/Product\/\d+|\d+)$/,
        "A Shopify product id is a number or a gid://shopify/Product/ id.",
      ),
      object(
        "variant",
        "price",
        "Variant",
        "Variant id",
        "gid://shopify/ProductVariant/123",
        /^(?:gid:\/\/shopify\/ProductVariant\/\d+|\d+)$/,
        "A Shopify variant id is a number or a gid://shopify/ProductVariant/ id.",
      ),
    ],
  },
  {
    id: "gumroad",
    name: "Gumroad",
    objects: [
      object(
        "product",
        "product",
        "Product",
        "Permalink",
        "pro",
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "A Gumroad permalink is the slug at the end of the product URL.",
      ),
      object(
        "variant",
        "price",
        "Variant",
        "Variant",
        "Annual",
        /^.+$/,
        "Use the variant name Gumroad shows on the product.",
      ),
    ],
  },
];

export function storeObjectTerms(provider: string, kind: string) {
  const adapter = merchantAdapters.find((item) => item.id === provider);
  const object = adapter?.objects.find((item) => item.kind === kind);
  const objectLabel = object?.label ?? kind;
  const idLabel = object?.idLabel ?? "Id";
  return {
    store: adapter?.name ?? provider,
    object: objectLabel,
    reference: impliesReference(objectLabel, idLabel) ? null : idLabel,
  };
}

export function storePriceType(
  provider: string,
  kind: string,
  type: "one_time" | "recurring",
): string | null {
  const recurring = type === "recurring";
  if (provider === "stripe" && kind === "price") return recurring ? "Recurring" : "One-time";
  if (provider === "app_store" && kind === "product") return recurring ? "Auto-renewable" : "Non-consumable";
  if (provider === "play" && kind === "base_plan") return recurring ? "Auto-renewing" : null;
  if (provider === "play" && kind === "product") return recurring ? "Recurring" : "One-time";
  if (provider === "shopify" && kind === "variant") return recurring ? "Subscription" : "One-time";
  if (provider === "gumroad" && kind === "variant") return recurring ? "Membership" : "One-time";
  return null;
}

function impliesReference(objectLabel: string, idLabel: string) {
  const reference = idLabel.toLowerCase();
  const object = objectLabel.toLowerCase();
  return reference === object || reference === `${object} id`;
}

export function merchantObject(provider: string, kind: string) {
  return merchantAdapters.find((adapter) => adapter.id === provider)?.objects.find((item) => item.kind === kind);
}

export function merchantChoices(attachesTo: "product" | "price") {
  return merchantAdapters.flatMap((adapter) =>
    adapter.objects
      .filter((item) => item.attachesTo === attachesTo)
      .map((item) => ({
        value: `${adapter.id}:${item.kind}`,
        label: `${adapter.name} · ${item.label}`,
        hint: item.hint,
      })),
  );
}

export function assertStoreMapping(
  provider: string,
  kind: string,
  attachesTo: "product" | "price",
  externalId: string,
): StoreMapping {
  const adapter = merchantAdapters.find((item) => item.id === provider);
  const object = adapter?.objects.find((item) => item.kind === kind);
  if (!adapter || !object || object.attachesTo !== attachesTo) {
    throw new Error("Choose a store object that belongs here.");
  }
  const id = externalId.trim();
  if (!object.pattern.test(id)) throw new Error(object.hint);
  return { provider, kind, externalId: id };
}

export function describeStoreMapping(mapping: StoreMapping) {
  const adapter = merchantAdapters.find((item) => item.id === mapping.provider);
  const object = merchantObject(mapping.provider, mapping.kind);
  const money =
    mapping.amount != null && mapping.currency
      ? `${mapping.currency.toUpperCase()} ${(mapping.amount / 100).toFixed(2)}`
      : null;
  if (!adapter || !object) {
    return [mapping.provider, mapping.kind, mapping.externalId, money].filter(Boolean).join(" · ");
  }
  const terms = storeObjectTerms(mapping.provider, mapping.kind);
  return [terms.store, terms.object, terms.reference, mapping.externalId, money].filter(Boolean).join(" · ");
}

export function storeExternalId(
  mappings: StoreMapping[],
  provider: string,
  kind: string,
  currency?: string,
) {
  const matches = mappings.filter((mapping) => mapping.provider === provider && mapping.kind === kind);
  if (matches.length === 1) return matches[0]?.externalId;
  const wanted = currency?.trim().toUpperCase();
  if (!wanted) return undefined;
  return matches.find((mapping) => mapping.currency?.toUpperCase() === wanted)?.externalId;
}
