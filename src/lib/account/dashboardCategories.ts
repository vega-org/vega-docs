export const dataCategories = {
  library: "Library",
  history: "Watch history",
  progress: "Continue watching",
  follows: "Followed shows",
  feed: "Feed",
  settings: "Settings",
} as const;

export const inventoryCategories = {
  providers: "Providers",
  sources: "Sources",
  imports: "Imported lists",
} as const;

export type DataCategory = keyof typeof dataCategories;
export type OverviewCategory = DataCategory | keyof typeof inventoryCategories;

export function selectedDataCategory(value: string | null): DataCategory {
  return Object.keys(dataCategories).find((id): id is DataCategory => id === value) ?? "library";
}

export function categoryHref(id: OverviewCategory): string {
  return Object.hasOwn(inventoryCategories, id)
    ? `/dashboard/sources#${id}`
    : `/dashboard/data?category=${id}`;
}
