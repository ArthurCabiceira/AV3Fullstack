import { supabase } from "./supabase";
import type { DashboardData, Dimension, Observation, Territory } from "../types";

interface ObservationRow {
  territory_id: string;
  territory_name: string;
  territory_code: string;
  territory_type: string;
  area_km2: number | null;
  latitude: number | null;
  longitude: number | null;
  indicator_key: string;
  indicator_name: string;
  dimension: Dimension;
  unit: string;
  source_name: string;
  source_slug: string;
  source_url: string | null;
  year: number;
  value: number;
  notes: string | null;
  classification: string | null;
  catalog_code: string | null;
  geographic_scale: string | null;
}

export async function loadDashboardData(): Promise<DashboardData> {
  if (!supabase) {
    throw new Error("Supabase não está configurado.");
  }

  const { data, error } = await supabase
    .from("dashboard_observations")
    .select(
      "territory_id, territory_name, territory_code, territory_type, area_km2, latitude, longitude, indicator_key, indicator_name, dimension, unit, source_name, source_slug, source_url, year, value, notes, classification, catalog_code, geographic_scale",
    )
    .order("year", { ascending: false })
    .order("territory_name", { ascending: true });

  if (error) {
    throw new Error(`Não foi possível carregar os dados: ${error.message}`);
  }

  const rows = (data ?? []) as ObservationRow[];
  const observations: Observation[] = rows.map((row) => ({
    territoryId: row.territory_id,
    territoryName: row.territory_name,
    territoryCode: row.territory_code,
    areaKm2: row.area_km2,
    latitude: row.latitude,
    longitude: row.longitude,
    indicatorKey: row.indicator_key,
    indicatorName: row.indicator_name,
    dimension: row.dimension,
    unit: row.unit,
    sourceName: row.source_name,
    sourceSlug: row.source_slug,
    sourceUrl: row.source_url,
    year: row.year,
    value: Number(row.value),
    notes: row.notes,
    classification: row.classification,
    catalogCode: row.catalog_code,
    geographicScale: row.geographic_scale,
  }));

  const territoriesById = new Map<string, Territory>();
  // Estado e município são só contexto (EPE, IVS): a comparação e o mapa usam bairros.
  for (const row of rows.filter((item) => item.territory_type === "neighborhood")) {
    territoriesById.set(row.territory_id, {
      id: row.territory_id,
      code: row.territory_code,
      name: row.territory_name,
      areaKm2: row.area_km2,
      latitude: row.latitude,
      longitude: row.longitude,
    });
  }

  return {
    observations,
    territories: Array.from(territoriesById.values()),
    years: Array.from(new Set(observations.map((observation) => observation.year))).sort(
      (a, b) => b - a,
    ),
    isDemo: false,
  };
}
