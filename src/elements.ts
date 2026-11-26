const slug = /^[a-z][a-z0-9_-]*$/;

export const paywallPrice = "data-rainman-price";
export const paywallDismiss = "data-rainman-dismiss";
export const paywallRestore = "data-rainman-restore";

export function paywallPriceId(id: string): string {
  return priceId(id);
}

export function priceButton(id: string, content: string): string {
  return `<button type="button" ${paywallPrice}="${priceId(id)}">${content}</button>`;
}

export function dismissButton(label = "Not now"): string {
  return `<button type="button" ${paywallDismiss}>${escapeHtml(label)}</button>`;
}

export function restoreButton(label = "Restore purchases"): string {
  return `<button type="button" ${paywallRestore}>${escapeHtml(label)}</button>`;
}

export function priceName(id: string): string {
  return placeholder(id, "name");
}

export function priceText(id: string): string {
  return placeholder(id, "price");
}

export function priceTrial(id: string): string {
  return placeholder(id, "trial");
}

function placeholder(id: string, field: "name" | "price" | "trial") {
  return `{{price.${priceId(id)}.${field}}}`;
}

function priceId(id: string) {
  if (!slug.test(id)) throw new Error(`Use a price id slug, received "${id}".`);
  return id;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
