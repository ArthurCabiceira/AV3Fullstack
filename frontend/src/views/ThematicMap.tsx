import { useMemo, useState } from "react";
import L from "leaflet";
import { GeoJSON, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import neighborhoodShapes from "../data/bairros.geo.json";
import { classificationLabels, formatObservationValue } from "../lib/format";
import type { Observation, Territory } from "../types";

const layers = [
  { id: "habitacional", label: "Habitação" },
  { id: "urbana", label: "Infraestrutura" },
  { id: "demografica", label: "Demografia" },
  { id: "economica", label: "Renda" },
  { id: "social", label: "Social" },
];

// Indicadores em que valor alto indica condição pior: usam a escala quente.
const riskKeys = new Set(["sewage_inadequate_share", "no_trees_share", "waste_disposal_public_space_share"]);

const coolScale = ["#e4f3ee", "#0b5d4c"];
const warmScale = ["#fdeedb", "#b4541a"];

function mix(from: string, to: string, t: number): string {
  const parse = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  const [r1, g1, b1] = parse(from);
  const [r2, g2, b2] = parse(to);
  const channel = (a: number, b: number) => Math.round(a + (b - a) * t).toString(16).padStart(2, "0");
  return `#${channel(r1, r2)}${channel(g1, g2)}${channel(b1, b2)}`;
}

interface ThematicMapProps {
  observations: Observation[];
  territories: Territory[];
  year: number;
}

export function ThematicMap({ observations, territories, year }: ThematicMapProps) {
  const [layer, setLayer] = useState("habitacional");
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const [showBasemap, setShowBasemap] = useState(true);

  const layerIndicators = useMemo(() => {
    const seen: Record<string, Observation> = {};
    for (const observation of observations) {
      if (observation.dimension === layer && !seen[observation.indicatorKey]) seen[observation.indicatorKey] = observation;
    }
    return Object.values(seen).sort((left, right) => (left.catalogCode ?? "").localeCompare(right.catalogCode ?? "", "pt-BR", { numeric: true }));
  }, [observations, layer]);

  // Sem escolha do usuário, abre o indicador em que os bairros mais se diferenciam (mapa mais legível).
  const mostContrasting = useMemo(() => {
    const spread = (key: string) => {
      const numbers = territories
        .map((territory) => observations.find((item) => item.indicatorKey === key && item.territoryId === territory.id)?.value)
        .filter((value): value is number => value !== undefined);
      return numbers.length > 1 ? Math.max(...numbers) - Math.min(...numbers) : 0;
    };
    return [...layerIndicators].sort((left, right) => {
      const unitWeight = (item: Observation) => (item.unit === "%" ? 1 : 0);
      return unitWeight(right) - unitWeight(left) || spread(right.indicatorKey) - spread(left.indicatorKey);
    })[0];
  }, [layerIndicators, observations, territories]);
  const indicator = layerIndicators.find((item) => item.indicatorKey === chosenKey) ?? mostContrasting;
  const values = territories
    .map((territory) => ({
      territory,
      observation: observations.find((item) => item.indicatorKey === indicator?.indicatorKey && item.territoryId === territory.id),
    }))
    .filter((item): item is { territory: Territory; observation: Observation } => item.observation !== undefined);

  const isPercent = indicator?.unit === "%";
  const numbers = values.map((item) => item.observation.value);
  const min = isPercent ? 0 : Math.min(...numbers);
  const max = isPercent ? 100 : Math.max(...numbers);
  const risk = indicator ? riskKeys.has(indicator.indicatorKey) : false;
  const [lightColor, darkColor] = risk ? warmScale : coolScale;
  const colorFor = (value: number) => mix(lightColor, darkColor, max === min ? 0.5 : (value - min) / (max - min));

  const bounds = useMemo(() => {
    const codes = territories.map((territory) => territory.code);
    const shapes = (neighborhoodShapes as FeatureCollection).features.filter((feature) => codes.includes(feature.properties?.CD_BAIRRO));
    return shapes.length
      ? L.geoJSON({ type: "FeatureCollection", features: shapes } as FeatureCollection).getBounds()
      : L.latLngBounds([-12.99, -38.48], [-12.93, -38.43]);
  }, [territories]);

  return (
    <section className="dimension-page map-page">
      <div className="dimension-intro panel">
        <div className="dimension-intro-icon">◎</div>
        <div>
          <span className="section-kicker">MAPA DE VULNERABILIDADE · {year}</span>
          <h2>Limites oficiais com camadas temáticas</h2>
          <p>Cada bairro é pintado pelo valor do indicador escolhido. Escolha uma camada e um indicador; a legenda mostra a escala usada.</p>
        </div>
      </div>

      <div className="thematic-layout">
        <article className="panel thematic-map-panel">
          <div className="layer-tabs" role="tablist" aria-label="Camadas temáticas">
            {layers.map((item) => (
              <button key={item.id} role="tab" aria-selected={layer === item.id} className={`layer-tab ${layer === item.id ? "active" : ""}`} onClick={() => { setLayer(item.id); setChosenKey(null); }}>{item.label}</button>
            ))}
          </div>
          <div className="layer-controls">
            <label className="filter-field">
              <span className="filter-caption">INDICADOR DA CAMADA</span>
              <span className="select-wrap">
                <select value={indicator?.indicatorKey ?? ""} onChange={(event) => setChosenKey(event.target.value)} disabled={!layerIndicators.length}>
                  {layerIndicators.map((item) => <option key={item.indicatorKey} value={item.indicatorKey}>{item.catalogCode ? `${item.catalogCode} · ` : ""}{item.indicatorName}</option>)}
                </select>
              </span>
            </label>
            <label className="basemap-toggle"><input type="checkbox" checked={showBasemap} onChange={(event) => setShowBasemap(event.target.checked)} /> Mapa de fundo (OpenStreetMap)</label>
          </div>

          <div className="map-frame thematic-frame">
            <MapContainer key={territories.map((territory) => territory.code).join("-")} bounds={bounds} boundsOptions={{ padding: [28, 28] }} scrollWheelZoom={false} zoomControl>
              {showBasemap && <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />}
              {territories.map((territory) => {
                const shape = (neighborhoodShapes as FeatureCollection).features.find((feature) => feature.properties?.CD_BAIRRO === territory.code);
                const observation = values.find((item) => item.territory.id === territory.id)?.observation;
                if (!shape) return null;
                const fill = observation ? colorFor(observation.value) : "#d9dedb";
                return (
                  <GeoJSON key={`${territory.id}-${indicator?.indicatorKey}-${fill}-${showBasemap}`} data={shape as Feature} style={{ color: "#23352f", weight: 2.5, fillColor: fill, fillOpacity: showBasemap ? 0.72 : 0.95 }}>
                    <Tooltip permanent direction="center" className="map-value-label">
                      <strong>{territory.name}</strong><br />{observation ? formatObservationValue(observation.value, observation.unit) : "sem dado"}
                    </Tooltip>
                  </GeoJSON>
                );
              })}
            </MapContainer>
          </div>

          {indicator && (
            <div className="map-legend-scale" aria-label="Legenda">
              <strong>{indicator.indicatorName}</strong>
              <div className="legend-bar" style={{ background: `linear-gradient(to right, ${lightColor}, ${darkColor})` }} />
              <div className="legend-ticks">
                <span>{formatObservationValue(min, indicator.unit)}</span>
                <span>{isPercent ? "escala fixa de 0 a 100%" : "escala relativa aos bairros selecionados"}</span>
                <span>{formatObservationValue(max, indicator.unit)}</span>
              </div>
              <small>{risk ? "Escala quente: valor maior indica condição de maior risco." : "Escala verde: intensidade do valor do indicador."}</small>
            </div>
          )}
        </article>

        <aside className="panel thematic-side">
          <span className="section-kicker">LEITURA DA CAMADA</span>
          <h2>{indicator?.indicatorName ?? "Sem indicador"}</h2>
          {indicator && (
            <>
              <p className="method-copy">{indicator.classification ? `${classificationLabels[indicator.classification] ?? indicator.classification} · ` : ""}{indicator.sourceName}, {indicator.year}. Escala geográfica: bairro.</p>
              {values.map(({ territory, observation }) => (
                <div className="detail-stat" key={territory.id}>
                  <span><i className="swatch" style={{ background: colorFor(observation.value) }} /> {territory.name}</span>
                  <strong>{formatObservationValue(observation.value, observation.unit)}</strong>
                </div>
              ))}
              {values[0]?.observation.notes && <p className="context-note">Cálculo: {values[0].observation.notes}</p>}
            </>
          )}
          <div className="map-limits">
            <strong>Limitações</strong>
            <ul>
              <li>Cada bairro é um único polígono; as cores não mostram variações dentro dele.</li>
              <li>Setores censitários, que dariam mais detalhe, não foram usados: os agregados por setor não foram importados.</li>
              <li>Cor alta não significa vulnerabilidade por si só; leia junto com o tipo de indicador.</li>
              <li>Limites: malha de bairros do IBGE (Censo 2022, SIRGAS 2000).</li>
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
