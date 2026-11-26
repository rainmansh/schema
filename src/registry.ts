import { z } from "zod";
import type { Purchasable, Tokens } from "./index.ts";
import { paywallDismiss, paywallPrice, paywallRestore } from "./elements.ts";

const slug = z
  .string()
  .regex(/^[a-z][a-z0-9_-]*$/, "Use a readable slug: lowercase letters, numbers, hyphens, or underscores.");

export const registryItemSchema = z.object({
  name: slug,
  sources: z.array(z.string().min(1)).default([]),
  registryDependencies: z.array(z.string().min(1)).default([]),
  required: z.array(z.string().min(1)).default([]),
  template: z.string().min(1),
});
export type RegistryItem = z.infer<typeof registryItemSchema>;

export const registryDocumentSchema = z.object({
  name: slug,
  homepage: z.string().min(1).optional(),
  items: z.array(registryItemSchema).min(1),
});
export type RegistryDocument = z.infer<typeof registryDocumentSchema>;

export const blockInstanceSchema = z.object({
  id: slug,
  block: z.string().min(1),
  priceIds: z.array(slug).optional(),
    priceId: slug.optional(),
  entitlementIds: z.array(slug).optional(),
  text: z.string().optional(),
  subtext: z.string().optional(),
  label: z.string().optional(),
  quote: z.string().optional(),
  author: z.string().optional(),
  items: z.array(z.string().min(1)).optional(),
  template: z.string().optional(),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
});
export type BlockInstance = z.infer<typeof blockInstanceSchema>;

export type ComposeSource = {
  products: Purchasable[];
  entitlements: { id: string; name: string }[];
  registry: RegistryItem[];
};

const builtinItems: RegistryItem[] = [
  item("headline", {
    required: ["text"],
    template: `<header><h1 style="margin:0;font-size:var(--rm-headline);line-height:1.1;">{{prop.text}}</h1>{{#if prop.subtext}}<p style="margin:8px 0 0;color:var(--rm-muted-foreground);">{{prop.subtext}}</p>{{/if}}</header>`,
  }),
  item("plan-picker", {
    sources: ["price"],
    required: ["price"],
    template: `<div style="display:grid;gap:8px;margin-top:20px;">{{#price}}<button type="button" ${paywallPrice}="{{price.id}}" style="text-align:left;border-radius:12px;border:1px solid {{#if price.first}}var(--rm-accent){{else}}var(--rm-border){{/if}};background:{{#if price.first}}var(--rm-muted){{else}}transparent{{/if}};color:var(--rm-foreground);padding:12px 14px;cursor:pointer;"><strong>{{price.name}}</strong><div style="color:var(--rm-muted-foreground);">{{price.price}}{{price.trial}}</div></button>{{/price}}</div>`,
  }),
  item("feature-list", {
    required: ["items"],
    template: `<ul style="margin:16px 0 0;padding-left:18px;line-height:1.6;">{{#each items}}<li>{{value}}</li>{{/each}}</ul>`,
  }),
  item("testimonial", {
    required: ["quote", "author"],
    template: `<blockquote style="margin:16px 0 0;color:var(--rm-muted-foreground);">{{prop.quote}}<footer style="margin-top:6px;">— {{prop.author}}</footer></blockquote>`,
  }),
  item("cta", {
    sources: ["price"],
    required: ["price", "label"],
    template: `{{#price}}<button type="button" ${paywallPrice}="{{price.id}}" style="margin-top:16px;background:var(--rm-accent);color:var(--rm-accent-foreground);border:0;border-radius:999px;padding:14px 16px;font-weight:700;cursor:pointer;">{{prop.label}} · {{price.price}}</button>{{/price}}`,
  }),
  item("legal", {
    required: ["text"],
    template: `<p style="margin:16px 0 0;color:var(--rm-muted-foreground);font-size:12px;">{{prop.text}}</p>`,
  }),
  item("dismiss", {
    template: `<button type="button" ${paywallDismiss} style="display:block;margin-top:12px;background:transparent;color:var(--rm-muted-foreground);border:0;cursor:pointer;">Not now</button>`,
  }),
  item("restore", {
    template: `<button type="button" ${paywallRestore} style="display:block;margin-top:8px;background:transparent;color:var(--rm-muted-foreground);border:0;cursor:pointer;">Restore purchases</button>`,
  }),
];
const builtinByName = new Map(builtinItems.map((entry) => [entry.name, entry]));

function item(
  name: string,
  input: Partial<z.input<typeof registryItemSchema>> & { template: string },
): RegistryItem {
  return registryItemSchema.parse({ name, ...input });
}

export function defineBlock(input: z.input<typeof registryItemSchema>): RegistryItem {
  return registryItemSchema.parse(input);
}

export function defineRegistry(input: z.input<typeof registryDocumentSchema>): RegistryDocument {
  return registryDocumentSchema.parse(input);
}

export function builtinBlocks(): RegistryItem[] {
  return builtinItems.map((entry) => registryItemSchema.parse(entry));
}

export function ejectBlock(name: string): RegistryItem {
  const entry = builtinByName.get(name);
  if (!entry) throw new Error(`Unknown built-in block "${name}".`);
  return registryItemSchema.parse(entry);
}

export function addRegistryItems(
  registry: RegistryItem[],
  source: RegistryDocument | RegistryItem | readonly RegistryItem[],
  names?: readonly string[],
): RegistryItem[] {
  const available = new Map(itemsIn(source).map((entry) => [entry.name, entry]));
  const requested = names ?? [...available.keys()];
  const chosen: RegistryItem[] = [];
  const seen = new Set<string>();
  const visit = (name: string, from?: string) => {
    if (seen.has(name)) return;
    const entry = available.get(name);
    if (!entry) {
      if (builtinByName.has(name) || registry.some((owned) => owned.name === name)) return;
      throw new Error(
        from
          ? `Block "${from}" depends on "${name}", which is not in this registry.`
          : `Unknown registry item "${name}".`,
      );
    }
    if (entry.registryDependencies.includes(entry.name)) {
      throw new Error(`Block "${entry.name}" depends on itself.`);
    }
    seen.add(name);
    for (const dependency of entry.registryDependencies) visit(dependency, entry.name);
    chosen.push(registryItemSchema.parse(entry));
  };
  for (const name of requested) visit(name);
  const incoming = new Map(chosen.map((entry) => [entry.name, entry]));
  const replaced = registry.map((entry) => incoming.get(entry.name) ?? entry);
  const added = chosen.filter((entry) => !registry.some((owned) => owned.name === entry.name));
  return [...replaced, ...added];
}

function itemsIn(source: RegistryDocument | RegistryItem | readonly RegistryItem[]): RegistryItem[] {
  if (Array.isArray(source)) return source.map((entry) => registryItemSchema.parse(entry));
  if ("items" in source) return source.items.map((entry) => registryItemSchema.parse(entry));
  return [registryItemSchema.parse(source)];
}

export function composePaywall(
  paywall: { blocks: BlockInstance[]; tokens: Tokens },
  source: ComposeSource,
): string {
  const registry = new Map(source.registry.map((item) => [item.name, item]));
  const groups = paywall.blocks.map((block) => {
    const body = renderBlock(block, source, registry, new Set());
    return `<section data-rainman-block="${escapeHtml(block.id)}" data-rainman-registry="${escapeHtml(block.block)}">${body}</section>`;
  });
  return `<main data-rainman-paywall style="${shellStyle(paywall.tokens)}">${groups.join("")}</main>`;
}

function renderBlock(
  block: BlockInstance,
  source: ComposeSource,
  registry: Map<string, RegistryItem>,
  stack: Set<string>,
): string {
  if (block.block === "html" && !registry.has("html")) {
    return renderTemplate(htmlItem(block), block, source, registry, stack);
  }
  const item = registry.get(block.block) ?? builtinByName.get(block.block);
  if (!item) throw new Error(`Unknown block "${block.block}". Add it to the project registry.`);
  return renderTemplate(item, block, source, registry, stack);
}

function htmlItem(block: BlockInstance): RegistryItem {
  if (!block.template?.trim()) throw new Error(`Block "${block.id}" needs a template.`);
  return {
    name: "html",
    sources: ["price", "entitlement"],
    registryDependencies: [],
    required: [],
    template: block.template,
  };
}

function renderTemplate(
  item: RegistryItem,
  block: BlockInstance,
  source: ComposeSource,
  registry: Map<string, RegistryItem>,
  stack: Set<string>,
): string {
  if (stack.has(item.name)) throw new Error(`Block "${item.name}" depends on itself.`);
  const next = new Set(stack);
  next.add(item.name);
  assertRequired(item, block);
  let template = item.template;
  const inlined = [...template.matchAll(/\{\{> ([a-z][a-z0-9_-]*)\}\}/g)].map((match) => match[1] ?? "");
  for (const name of inlined) {
    if (!item.registryDependencies.includes(name)) {
      throw new Error(`Block "${item.name}" inlines "${name}" without listing it in registryDependencies.`);
    }
  }
  for (const dependency of item.registryDependencies) {
    const partial = registry.get(dependency) ?? builtinByName.get(dependency);
    if (!partial) throw new Error(`Block "${item.name}" depends on "${dependency}", which is not in the registry.`);
    const body = renderTemplate(partial, { ...block, id: dependency, block: dependency }, source, registry, next);
    template = template.replaceAll(`{{> ${dependency}}}`, body);
  }
  template = expandLoops(template, item.sources, block, source);
  template = expandEach(template, block);
  template = expandIfs(template, (path) => {
    if (!path.startsWith("prop.")) return undefined;
    return Boolean(prop(block, path.slice("prop.".length)));
  });
  return template.replace(/\{\{prop\.([a-zA-Z0-9_-]+)\}\}/g, (_match, key: string) =>
    escapeHtml(prop(block, key)),
  );
}

function assertRequired(item: RegistryItem, block: BlockInstance) {
  for (const key of item.required) {
    if (key === "price") {
      if (blockPriceIds(block).length === 0) throw new Error(`Block "${block.id}" needs a price id.`);
      continue;
    }
    if (key === "items") {
      if (!block.items?.length) throw new Error(`Block "${block.id}" needs at least one line.`);
      continue;
    }
    if (!prop(block, key)) throw new Error(requiredMessage(item.name, block.id, key));
  }
}

function requiredMessage(name: string, id: string, key: string) {
  if (name === "headline" && key === "text") return "A headline needs text.";
  if (name === "testimonial" && key === "quote") return "A testimonial needs a quote.";
  if (name === "testimonial" && key === "author") return "A testimonial needs an author.";
  if (name === "cta" && key === "label") return "A purchase button needs a label.";
  if (name === "legal" && key === "text") return "Legal needs text.";
  return `Block "${id}" needs ${key}.`;
}

function expandLoops(template: string, sources: string[], block: BlockInstance, source: ComposeSource) {
  return template.replace(/\{\{#([a-z][a-z0-9_-]*)\}\}([\s\S]*?)\{\{\/\1\}\}/g, (_match, kind: string, inner: string) => {
    if (!sources.includes(kind)) {
      throw new Error(`Block "${block.block}" uses {{#${kind}}} without declaring that source.`);
    }
    const rows = rowsFor(kind, block, source);
    return rows
      .map((row) => {
        const branched = expandIfs(inner, (path) => {
          if (!path.startsWith(`${kind}.`)) return undefined;
          return Boolean(row[path.slice(kind.length + 1)]);
        });
        return branched.replace(
          /\{\{([a-z][a-z0-9_-]*)\.([a-zA-Z0-9_-]+)\}\}/g,
          (token, tokenKind: string, field: string) => {
            if (tokenKind !== kind) return token;
            const value = row[field] ?? "";
            return field === "id" ? escapeHtml(value) : value;
          },
        );
      })
      .join("");
  });
}

function expandEach(template: string, block: BlockInstance) {
  return template.replace(/\{\{#each ([a-zA-Z0-9_-]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_match, key: string, inner: string) => {
    const values = key === "items" ? (block.items ?? []) : [];
    return values.map((value) => inner.replaceAll("{{value}}", escapeHtml(value))).join("");
  });
}

function expandIfs(template: string, accept: (path: string) => boolean | undefined) {
  return template.replace(/\{\{#if ([a-zA-Z0-9_.-]+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (match, path: string, inner: string) => {
    const answer = accept(path);
    if (answer === undefined) return match;
    const elseAt = inner.indexOf("{{else}}");
    const yes = elseAt === -1 ? inner : inner.slice(0, elseAt);
    const no = elseAt === -1 ? "" : inner.slice(elseAt + "{{else}}".length);
    return answer ? yes : no;
  });
}

function rowsFor(kind: string, block: BlockInstance, source: ComposeSource): Record<string, string>[] {
  if (kind === "price") {
    return blockPriceIds(block).map((id, index) => {
      if (!source.products.some((item) => item.id === id)) throw new Error(`Unknown price "${id}".`);
      return {
        id,
        name: `{{price.${id}.name}}`,
        price: `{{price.${id}.price}}`,
        trial: `{{price.${id}.trial}}`,
        first: index === 0 ? "1" : "",
      };
    });
  }
  if (kind === "entitlement") {
    return (block.entitlementIds ?? []).map((id) => {
      const entitlement = source.entitlements.find((item) => item.id === id);
      if (!entitlement) throw new Error(`Unknown entitlement "${id}".`);
      return { id, name: escapeHtml(entitlement.name) };
    });
  }
  throw new Error(`No resolver for source "${kind}". Built-in sources are price and entitlement.`);
}

function blockPriceIds(block: BlockInstance) {
  return block.priceIds ?? (block.priceId ? [block.priceId] : []);
}

function prop(block: BlockInstance, key: string) {
  const direct = block[key as keyof BlockInstance];
  if (typeof direct === "string") return direct;
  const extra = block.props?.[key];
  if (typeof extra === "string" || typeof extra === "number" || typeof extra === "boolean") return String(extra);
  return "";
}

function shellStyle(tokens: Tokens) {
  return [
    "box-sizing:border-box",
    `background:var(--rm-background)`,
    `color:var(--rm-foreground)`,
    "border:1px solid var(--rm-border)",
    "border-radius:var(--rm-radius)",
    "padding:24px",
    "font-family:sans-serif",
    "font-size:var(--rm-body)",
    `--rm-background:${tokens.color.background}`,
    `--rm-foreground:${tokens.color.foreground}`,
    `--rm-accent:${tokens.color.accent}`,
    `--rm-accent-foreground:${tokens.color.accentForeground}`,
    `--rm-muted:${tokens.color.muted}`,
    `--rm-muted-foreground:${tokens.color.mutedForeground}`,
    `--rm-border:${tokens.color.border}`,
    `--rm-radius:${tokens.radius}px`,
    `--rm-headline:${tokens.font.headline}px`,
    `--rm-body:${tokens.font.body}px`,
  ].join(";");
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function blockSources(name: string, registry: RegistryItem[]) {
  return registry.find((entry) => entry.name === name)?.sources ?? builtinByName.get(name)?.sources ?? [];
}
