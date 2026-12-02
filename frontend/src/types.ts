export type Dimension =
  | "demografica"
  | "economica"
  | "social"
  | "habitacional"
  | "urbana"
  | "energetica";

export interface Territory {
  id: string;
  code: string;
  name: string;
  areaKm2: number | null;
  latitude: number | null;
  longitude: number | null;
  type?: string;
}

export interface Observation {
  territoryId: string;
  territoryName: string;
  territoryCode: string;
  areaKm2: number | null;
  latitude: number | null;
  longitude: number | null;
  indicatorKey: string;
  indicatorName: string;
  dimension: Dimension;
  unit: string;
  sourceName: string;
  sourceSlug: string;
  sourceUrl: string | null;
  year: number;
  value: number;
  notes: string | null;
  classification?: string | null;
  catalogCode?: string | null;
  geographicScale?: string | null;
}

export interface CatalogIndicator {
  key: string;
  code: string | null;
  name: string;
  description: string | null;
  unit: string;
  dimension: string;
  methodology: string | null;
  classification: string | null;
  scale: string | null;
  availability: string | null;
}

export interface CatalogSource {
  slug: string;
  name: string;
  institution: string;
  url: string | null;
  level: string | null;
  accessedAt: string | null;
}

export interface Catalog {
  indicators: CatalogIndicator[];
  sources: CatalogSource[];
}

export interface DashboardData {
  observations: Observation[];
  territories: Territory[];
  years: number[];
  isDemo: boolean;
}

export interface DashboardFilters {
  year: number;
}
