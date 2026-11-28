import type { DashboardData, Observation, Territory } from "../types";

const territories: Territory[] = [
  {
    id: "2927408018",
    code: "2927408018",
    name: "Beiru / Tancredo Neves",
    areaKm2: 1.6362079,
    latitude: -12.9464211,
    longitude: -38.4466288,
  },
  {
    id: "2927408117",
    code: "2927408117",
    name: "Pernambués",
    areaKm2: 3.2073876,
    latitude: -12.9699369,
    longitude: -38.4661334,
  },
];

const observations: Observation[] = [
  {
    territoryId: territories[0].id,
    territoryName: territories[0].name,
    territoryCode: territories[0].code,
    areaKm2: territories[0].areaKm2,
    latitude: territories[0].latitude,
    longitude: territories[0].longitude,
    indicatorKey: "population_resident",
    indicatorName: "População residente",
    dimension: "demografica",
    unit: "pessoas",
    sourceName: "Censo Demográfico 2022 · IBGE",
    sourceSlug: "ibge-censo-2022",
    sourceUrl:
      "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/",
    year: 2022,
    value: 38329,
    notes: null,
  },
  {
    territoryId: territories[1].id,
    territoryName: territories[1].name,
    territoryCode: territories[1].code,
    areaKm2: territories[1].areaKm2,
    latitude: territories[1].latitude,
    longitude: territories[1].longitude,
    indicatorKey: "population_resident",
    indicatorName: "População residente",
    dimension: "demografica",
    unit: "pessoas",
    sourceName: "Censo Demográfico 2022 · IBGE",
    sourceSlug: "ibge-censo-2022",
    sourceUrl:
      "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/",
    year: 2022,
    value: 52564,
    notes: null,
  },
];

export const demoData: DashboardData = {
  observations,
  territories,
  years: [2022],
  isDemo: true,
};
