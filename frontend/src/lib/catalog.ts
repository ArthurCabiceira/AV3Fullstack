import { supabase } from "./supabase";
import type { Catalog, CatalogIndicator, CatalogSource } from "../types";

interface IndicatorRow {
  indicator_key: string;
  catalog_code: string | null;
  name: string;
  description: string | null;
  unit: string;
  dimension: string;
  methodology: string | null;
  classification: string | null;
  geographic_scale: string | null;
  availability: string | null;
}

interface SourceRow {
  source_slug: string;
  name: string;
  institution: string;
  source_url: string | null;
  data_level: string | null;
  accessed_at: string | null;
}

/** Dicionário de indicadores e fontes, lidos das tabelas públicas do Supabase. */
export async function loadCatalog(): Promise<Catalog> {
  if (!supabase) return { indicators: [], sources: [] };

  const [indicatorResult, sourceResult] = await Promise.all([
    supabase
      .from("indicators")
      .select(
        "indicator_key, catalog_code, name, description, unit, dimension, methodology, classification, geographic_scale, availability",
      )
      .order("catalog_code", { ascending: true, nullsFirst: false }),
    supabase
      .from("sources")
      .select("source_slug, name, institution, source_url, data_level, accessed_at")
      .order("institution", { ascending: true }),
  ]);

  if (indicatorResult.error) throw new Error(indicatorResult.error.message);
  if (sourceResult.error) throw new Error(sourceResult.error.message);

  const indicators: CatalogIndicator[] = ((indicatorResult.data ?? []) as IndicatorRow[]).map((row) => ({
    key: row.indicator_key,
    code: row.catalog_code,
    name: row.name,
    description: row.description,
    unit: row.unit,
    dimension: row.dimension,
    methodology: row.methodology,
    classification: row.classification,
    scale: row.geographic_scale,
    availability: row.availability,
  }));

  const sources: CatalogSource[] = ((sourceResult.data ?? []) as SourceRow[]).map((row) => ({
    slug: row.source_slug,
    name: row.name,
    institution: row.institution,
    url: row.source_url,
    level: row.data_level,
    accessedAt: row.accessed_at,
  }));

  return { indicators, sources };
}
