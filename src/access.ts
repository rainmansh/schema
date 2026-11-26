export type ResolvedEntitlement = {
  id: string;
  type: "boolean" | "number" | "enum";
  value: number | string | null;
  expiresAt: string | null;
};

type AccessEntry = {
  id: string;
  type: string;
  value?: number | string | null;
  expiresAt?: string | null;
};

export function readEntitlement(access: readonly AccessEntry[], id: string): ResolvedEntitlement | null {
  const entry = access.find((item) => item.id === id);
  if (!entry) return null;
  if (entry.type === "boolean") {
    return { id: entry.id, type: "boolean", value: null, expiresAt: entry.expiresAt ?? null };
  }
  if (entry.type === "number" && typeof entry.value === "number") {
    return { id: entry.id, type: "number", value: entry.value, expiresAt: entry.expiresAt ?? null };
  }
  if (entry.type === "enum" && typeof entry.value === "string" && entry.value.length > 0) {
    return { id: entry.id, type: "enum", value: entry.value, expiresAt: entry.expiresAt ?? null };
  }
  return null;
}

export function entitlementActive(access: readonly AccessEntry[], id: string): boolean {
  return readEntitlement(access, id) !== null;
}

export function entitlementAmount(access: readonly AccessEntry[], id: string): number | null {
  const entry = readEntitlement(access, id);
  return entry?.type === "number" && typeof entry.value === "number" ? entry.value : null;
}

export function entitlementChoice(access: readonly AccessEntry[], id: string): string | null {
  const entry = readEntitlement(access, id);
  return entry?.type === "enum" && typeof entry.value === "string" ? entry.value : null;
}

export function entitlementMeets(
  access: readonly AccessEntry[],
  id: string,
  options: readonly string[],
  minimum: string,
): boolean {
  const choice = entitlementChoice(access, id);
  if (choice == null) return false;
  const rank = options.indexOf(choice);
  const floor = options.indexOf(minimum);
  if (rank < 0 || floor < 0) return false;
  return rank >= floor;
}
