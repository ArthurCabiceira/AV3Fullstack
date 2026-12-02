import { Fragment, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { classificationLabels, formatNumber, formatObservationValue } from "../lib/format";
import type { Observation, Territory } from "../types";

export const territoryColors = ["#147d69", "#e7a653"];

const shortLabels: Record<string, string> = {
  D1: "População",
  D2: "Domicílios ocupados",
  D3: "Moradores em domicílios",
  D7: "Mulheres",
  D8: "0 a 14 anos",
  D9: "60 anos ou mais",
  S1: "Alfabetização (15+)",
  E1: "Rendimento médio",
  E2: "Rendimento mediano",
  H1: "Água pela rede geral",
  H2: "Água encanada em casa",
  H3: "Lixo coletado em casa",
  H4: "Lixo em caçamba",
  H5: "Coleta total de lixo",
  H6: "Lixo em área pública",
  H7: "Esgoto por rede",
  H8: "Esgoto inadequado",
  U1: "Iluminação pública",
  U2: "Via pavimentada",
  U3: "Bueiro / boca de lobo",
  U4: "Calçada",
  U5: "Sem arborização",
};

const dimensionOrder = ["demografica", "economica", "social", "habitacional", "urbana", "energetica"];
const dimensionTitles: Record<string, string> = {
  demografica: "Demografia",
  economica: "Renda",
  social: "Social",
  habitacional: "Habitação",
  urbana: "Infraestrutura urbana",
  energetica: "Energia",
};

function codeOrder(code: string | null | undefined): number {
  if (!code) return 9999;
  const letters = "DESHUN";
  return letters.indexOf(code[0]) * 100 + Number(code.slice(1));
}

interface Row {
  key: string;
  code: string | null;
  name: string;
  unit: string;
  dimension: string;
  classification: string | null;
  values: Record<string, Observation | undefined>;
}

export function buildRows(observations: Observation[], territories: Territory[]): Row[] {
  const byKey: Record<string, Row> = {};
  for (const observation of observations) {
    if (!territories.some((territory) => territory.id === observation.territoryId)) continue;
    const row =
      byKey[observation.indicatorKey] ??
      (byKey[observation.indicatorKey] = {
        key: observation.indicatorKey,
        code: observation.catalogCode ?? null,
        name: observation.indicatorName,
        unit: observation.unit,
        dimension: observation.dimension,
        classification: observation.classification ?? null,
        values: {},
      });
    row.values[observation.territoryId] = observation;
  }
  return Object.values(byKey).sort(
    (left, right) =>
      dimensionOrder.indexOf(left.dimension) - dimensionOrder.indexOf(right.dimension) ||
      codeOrder(left.code) - codeOrder(right.code),
  );
}

interface Difference {
  absolute: number;
  relative: number | null;
  higher: Territory | null;
}

function difference(row: Row, first: Territory, second: Territory): Difference | null {
  const a = row.values[first.id];
  const b = row.values[second.id];
  if (!a || !b || a.year !== b.year) return null;
  const absolute = b.value - a.value;
  return {
    absolute,
    relative: a.value !== 0 ? (absolute / Math.abs(a.value)) * 100 : null,
    higher: absolute === 0 ? null : absolute > 0 ? second : first,
  };
}

function signed(value: number, digits: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatNumber(Math.abs(value), digits)}`;
}

function absoluteLabel(value: number, unit: string): string {
  if (unit === "%") return `${signed(value, 2)} p.p.`;
  const digits = unit === "R$" || unit === "pessoas" || unit.startsWith("hab") || unit.startsWith("domic") ? 0 : 2;
  return `${signed(value, digits)} ${unit}`;
}

function ClassBadge({ value }: { value: string | null }) {
  if (!value) return null;
  return <span className={`badge badge-${value}`}>{classificationLabels[value] ?? value}</span>;
}

interface GroupedBarsProps {
  kicker: string;
  title: string;
  subtitle: string;
  codes: string[];
  rows: Row[];
  territories: Territory[];
  unit: string;
}

function GroupedBars({ kicker, title, subtitle, codes, rows, territories, unit }: GroupedBarsProps) {
  const data = codes
    .map((code) => {
      const row = rows.find((item) => item.code === code);
      if (!row) return null;
      const entry: Record<string, string | number> = { name: shortLabels[code] ?? row.name };
      for (const territory of territories) {
        const observation = row.values[territory.id];
        if (observation) entry[territory.id] = observation.value;
      }
      return entry;
    })
    .filter((entry): entry is Record<string, string | number> => entry !== null);
  if (!data.length) return null;
  const labelFormatter = (value: number | string) => formatObservationValue(Number(value), unit);
  return (
    <article className="panel comparison-chart">
      <div className="panel-heading"><div><span className="section-kicker">{kicker}</span><h2>{title}</h2><p>{subtitle}</p></div></div>
      <div className="comparison-chart-area" style={{ height: Math.max(230, data.length * (territories.length > 1 ? 62 : 44) + 40) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 64, bottom: 0, left: 4 }} barCategoryGap={14}>
            <CartesianGrid horizontal={false} stroke="#edf0ee" />
            <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#87918c", fontSize: 11 }} domain={unit === "%" ? [0, 100] : [0, "auto"]} tickFormatter={(value: number) => (unit === "%" ? `${value}%` : new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(value))} />
            <YAxis type="category" dataKey="name" width={138} axisLine={false} tickLine={false} tick={{ fill: "#3d4944", fontSize: 12 }} />
            <Tooltip formatter={(value: number | string | Array<number | string>, name: string) => [labelFormatter(Array.isArray(value) ? value[0] : value), territories.find((item) => item.id === name)?.name ?? name]} />
            <Legend formatter={(value: string) => territories.find((item) => item.id === value)?.name ?? value} wrapperStyle={{ fontSize: 12 }} />
            {territories.map((territory, index) => (
              <Bar key={territory.id} dataKey={territory.id} fill={territoryColors[index % territoryColors.length]} radius={[0, 6, 6, 0]} maxBarSize={20} isAnimationActive={false}>
                <LabelList dataKey={territory.id} position="right" formatter={labelFormatter} style={{ fill: "#3e4b45", fontSize: 11, fontWeight: 700 }} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </article>
  );
}

/** Gráficos por unidade para as abas de dimensão: uma barra por bairro e indicador. */
export function DimensionCharts({ observations, territories }: { observations: Observation[]; territories: Territory[] }) {
  const rows = buildRows(observations, territories).filter((row) => row.code && row.code !== "D1");
  const units = Array.from(new Set(rows.map((row) => row.unit)));
  const unitTitles: Record<string, string> = {
    "%": "Indicadores em percentual",
    "R$": "Indicadores em reais",
    pessoas: "Indicadores em pessoas",
    "hab/km²": "Densidade demográfica",
  };
  return (
    <div className="comparison-grid">
      {units.map((unit) => (
        <GroupedBars
          key={unit}
          kicker="COMPARAÇÃO DOS BAIRROS"
          title={unitTitles[unit] ?? `Indicadores em ${unit}`}
          subtitle="Mesmo ano e mesma fonte; uma barra por bairro."
          codes={rows.filter((row) => row.unit === unit).map((row) => row.code as string)}
          rows={rows}
          territories={territories}
          unit={unit}
        />
      ))}
    </div>
  );
}

interface IndicatorTableProps {
  kicker: string;
  title: string;
  rows: Row[];
  territories: Territory[];
  showDifference?: boolean;
  showNotes?: boolean;
}

/** Tabela pivotada (um indicador por linha, um bairro por coluna) com busca, filtro e ordenação. */
export function IndicatorTable({ kicker, title, rows, territories, showDifference = false, showNotes = false }: IndicatorTableProps) {
  const [query, setQuery] = useState("");
  const [dimension, setDimension] = useState("all");
  const [sort, setSort] = useState<"catalog" | "difference">("catalog");
  const [first, second] = territories;
  const canCompare = showDifference && Boolean(first && second);
  const dimensionsPresent = Array.from(new Set(rows.map((row) => row.dimension)));

  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    const matched = rows
      .filter((row) => dimension === "all" || row.dimension === dimension)
      .filter((row) => !text || `${row.code ?? ""} ${row.name}`.toLowerCase().includes(text));
    if (sort === "difference" && canCompare) {
      const spread = (row: Row) => {
        const diff = difference(row, first, second);
        return diff ? Math.abs(diff.relative ?? diff.absolute) : -1;
      };
      return [...matched].sort((left, right) => spread(right) - spread(left));
    }
    return matched;
  }, [rows, query, dimension, sort, canCompare, first, second]);

  const grouped = sort === "catalog";
  const columns = 1 + territories.length + (canCompare ? 2 : 0) + (showNotes ? 1 : 0);
  let lastDimension = "";

  return (
    <article className="panel observation-panel">
      <div className="panel-heading">
        <div>
          <span className="section-kicker">{kicker}</span>
          <h2>{title}</h2>
          {canCompare && <p>Diferença = {second.name} menos {first.name}. O maior valor de cada linha aparece em destaque.</p>}
        </div>
      </div>
      <div className="table-toolbar">
        <label className="table-search"><span className="filter-caption">BUSCAR INDICADOR</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="nome ou código, ex.: esgoto, H7" /></label>
        {dimensionsPresent.length > 1 && (
          <label className="filter-field"><span className="filter-caption">DIMENSÃO</span><span className="select-wrap"><select value={dimension} onChange={(event) => setDimension(event.target.value)}><option value="all">Todas</option>{dimensionsPresent.map((item) => <option key={item} value={item}>{dimensionTitles[item] ?? item}</option>)}</select></span></label>
        )}
        {canCompare && (
          <label className="filter-field"><span className="filter-caption">ORDENAR POR</span><span className="select-wrap"><select value={sort} onChange={(event) => setSort(event.target.value as "catalog" | "difference")}><option value="catalog">Ordem do catálogo</option><option value="difference">Maior diferença</option></select></span></label>
        )}
        <span className="table-count">{visible.length} de {rows.length} indicadores</span>
      </div>
      <div className="observation-table-scroll">
        <table className="observation-table comparison-table">
          <thead>
            <tr>
              <th>Indicador</th>
              {territories.map((territory, index) => <th key={territory.id} className="numeric"><i className={`chip-dot chip-${index % 2} on`} /> {territory.name}</th>)}
              {canCompare && <><th className="numeric">Diferença absoluta</th><th className="numeric">Diferença %</th></>}
              {showNotes && <th>Fonte e cálculo</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const heading = grouped && row.dimension !== lastDimension;
              lastDimension = row.dimension;
              const diff = canCompare ? difference(row, first, second) : null;
              return (
                <Fragment key={row.key}>
                  {heading && (
                    <tr className="group-row"><td colSpan={columns}>{dimensionTitles[row.dimension] ?? row.dimension}</td></tr>
                  )}
                  <tr>
                    <td className="indicator-cell"><strong>{row.code ? `${row.code} · ` : ""}{row.name}</strong> <ClassBadge value={row.classification} /></td>
                    {territories.map((territory) => {
                      const observation = row.values[territory.id];
                      const isHigher = diff?.higher?.id === territory.id;
                      return <td key={territory.id} className={`observation-value numeric ${isHigher ? "is-higher" : ""}`}>{observation ? formatObservationValue(observation.value, row.unit) : "—"}</td>;
                    })}
                    {canCompare && (
                      <>
                        <td className="observation-value numeric">{diff ? absoluteLabel(diff.absolute, row.unit) : "—"}</td>
                        <td className="numeric">{diff?.relative != null ? `${signed(diff.relative, 1)}%` : "—"}</td>
                                              </>
                    )}
                    {showNotes && (
                      <td className="notes-cell">
                        <strong>{Object.values(row.values)[0]?.sourceName}</strong>
                        <details>
                          <summary>Ver cálculo</summary>
                          {territories.map((territory) => {
                            const observation = row.values[territory.id];
                            return observation ? <p key={territory.id}><b>{territory.name}:</b> {observation.notes ?? "Sem nota metodológica registrada."}</p> : null;
                          })}
                        </details>
                      </td>
                    )}
                  </tr>
                </Fragment>
              );
            })}
            {!visible.length && <tr><td colSpan={columns}>Nenhum indicador com esses filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </article>
  );
}

interface ComparisonProps {
  observations: Observation[];
  territories: Territory[];
  year: number;
}

const coverageCodes = ["H1", "H2", "H5", "H7", "U1", "U2", "U3", "U4", "S1"];

export function Comparison({ observations, territories, year }: ComparisonProps) {
  const rows = buildRows(observations, territories);
  const [first, second] = territories;

  if (!rows.length) {
    return (
      <div className="empty-state"><div /><strong>Sem dados para comparar</strong><span>Escolha o ano 2022 e a fonte "Todas" ou "IBGE" para ver os indicadores dos bairros.</span></div>
    );
  }

  const comparable = first && second
    ? rows
        .map((row) => ({ row, diff: difference(row, first, second) }))
        .filter((item): item is { row: Row; diff: Difference } => item.diff !== null)
    : [];
  const topDifferences = comparable
    .filter((item) => item.row.unit === "%" && item.diff.absolute !== 0)
    .sort((left, right) => Math.abs(right.diff.absolute) - Math.abs(left.diff.absolute))
    .slice(0, 5);

  const radarData = coverageCodes
    .map((code) => {
      const row = rows.find((item) => item.code === code);
      if (!row) return null;
      const entry: Record<string, string | number> = { name: shortLabels[code] ?? row.name };
      for (const territory of territories) {
        const observation = row.values[territory.id];
        if (observation) entry[territory.id] = observation.value;
      }
      return entry;
    })
    .filter((entry): entry is Record<string, string | number> => entry !== null);

  return (
    <section className="dimension-page comparison-page">
      <div className="dimension-intro panel">
        <div className="dimension-intro-icon">≠</div>
        <div>
          <span className="section-kicker">COMPARATIVO TERRITORIAL · {year}</span>
          <h2>{territories.map((territory) => territory.name).join(" × ")}</h2>
          <p>Diferenças absolutas e percentuais só aparecem quando os dois bairros têm o indicador no mesmo ano. "p.p." é ponto percentual: a diferença entre dois percentuais.</p>
        </div>
        <div className="coverage-pill coverage-active"><span />{rows.length} indicadores</div>
      </div>

      {topDifferences.length > 0 && first && second && (
        <article className="panel top-differences">
          <div className="panel-heading"><div><span className="section-kicker">LEITURA RÁPIDA</span><h2>Maiores diferenças entre os bairros</h2><p>Entre os indicadores em %, ordenados pela diferença em pontos percentuais. São diferenças de valor, não explicam causas.</p></div></div>
          <ol className="difference-list">
            {topDifferences.map(({ row, diff }) => (
              <li key={row.key}>
                <strong>{shortLabels[row.code ?? ""] ?? row.name}</strong>
                <span>{first.name}: {formatObservationValue(row.values[first.id]!.value, "%")} · {second.name}: {formatObservationValue(row.values[second.id]!.value, "%")}</span>
                <em>{absoluteLabel(diff.absolute, "%")}</em>
              </li>
            ))}
          </ol>
        </article>
      )}

      <div className="comparison-grid">
        <GroupedBars kicker="DEMOGRAFIA E SOCIAL" title="Perfil da população" subtitle="Participação de cada grupo, em % dos moradores (alfabetização: % das pessoas de 15 anos ou mais)." codes={["D7", "D8", "D9", "S1"]} rows={rows} territories={territories} unit="%" />
        <GroupedBars kicker="HABITAÇÃO" title="Água, lixo e esgoto" subtitle="% de moradores ou domicílios atendidos; as linhas de lixo em área pública e esgoto inadequado são condições de risco." codes={["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8"]} rows={rows} territories={territories} unit="%" />
        <GroupedBars kicker="INFRAESTRUTURA URBANA" title="Entorno dos domicílios" subtitle="% de moradores em ruas com cada característica; &quot;sem arborização&quot; é condição de risco." codes={["U1", "U2", "U3", "U4", "U5"]} rows={rows} territories={territories} unit="%" />
        <GroupedBars kicker="RENDA" title="Rendimento do responsável" subtitle="Valores mensais em R$ (Censo 2022). Não é renda per capita nem renda familiar." codes={["E1", "E2"]} rows={rows} territories={territories} unit="R$" />
        <GroupedBars kicker="ESCALA" title="População e domicílios" subtitle="Tamanho de cada bairro em pessoas e domicílios particulares ocupados." codes={["D1", "D3"]} rows={rows} territories={territories} unit="pessoas" />
        {radarData.length > 2 && (
          <article className="panel comparison-chart">
            <div className="panel-heading"><div><span className="section-kicker">SÍNTESE</span><h2>Coberturas de serviços e infraestrutura</h2><p>Só indicadores em que valor maior é melhor (0 a 100%). Quanto mais cheio o polígono, maior a cobertura.</p></div></div>
            <div className="comparison-chart-area radar-area">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="70%">
                  <PolarGrid stroke="#dfe5e2" />
                  <PolarAngleAxis dataKey="name" tick={{ fill: "#3d4944", fontSize: 11 }} />
                  <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fill: "#87918c", fontSize: 10 }} />
                  {territories.map((territory, index) => (
                    <Radar key={territory.id} name={territory.name} dataKey={territory.id} stroke={territoryColors[index % territoryColors.length]} fill={territoryColors[index % territoryColors.length]} fillOpacity={0.22} isAnimationActive={false} />
                  ))}
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Tooltip formatter={(value: number | string | Array<number | string>) => formatObservationValue(Number(Array.isArray(value) ? value[0] : value), "%")} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </article>
        )}
      </div>

      <IndicatorTable
        kicker="TABELA COMPARATIVA"
        title="Todos os indicadores dos bairros"
        rows={rows}
        territories={territories}
        showDifference
      />
    </section>
  );
}
