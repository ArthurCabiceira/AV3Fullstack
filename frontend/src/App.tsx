import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  CircleHelp,
  Database,
  FileText,
  Home,
  Info,
  Layers3,
  Map,
  MapPin,
  Menu,
  RefreshCw,
  Search,
  Users,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import L from "leaflet";
import { GeoJSON, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { Feature, FeatureCollection } from "geojson";
import neighborhoodShapes from "./data/bairros.geo.json";
import { demoData } from "./data/demo";
import { loadCatalog } from "./lib/catalog";
import { loadDashboardData } from "./lib/dashboard";
import { formatNumber, formatObservationValue } from "./lib/format";
import { hasSupabaseConfig } from "./lib/supabase";
import type { Catalog, DashboardData, Dimension, Observation } from "./types";
import { Comparison, DimensionCharts, IndicatorTable, buildRows } from "./views/Comparison";
import { Analysis } from "./views/Analysis";
import { Methodology } from "./views/Methodology";
import { ThematicMap } from "./views/ThematicMap";

type ScreenId = Dimension | "overview" | "comparativo" | "mapa" | "analise" | "metodologia";

const screens: Record<"comparativo" | "mapa" | "analise" | "metodologia", { heading: string; description: string }> = {
  comparativo: {
    heading: "Comparativo territorial",
    description: "Beiru / Tancredo Neves e Pernambués lado a lado, com diferenças absolutas e percentuais.",
  },
  mapa: {
    heading: "Mapa de vulnerabilidade",
    description: "Limites oficiais dos bairros pintados por indicador, com legenda e limitações.",
  },
  analise: {
    heading: "Análise territorial",
    description: "Respostas às 8 perguntas do desafio, com os números do banco, as fontes e os limites de cada leitura.",
  },
  metodologia: {
    heading: "Metodologia e fontes",
    description: "Dicionário de indicadores, fórmulas, escalas, anos, arquivos e limitações.",
  },
};

const dimensions: {
  id: Dimension;
  label: string;
  icon: typeof Users;
}[] = [
  { id: "demografica", label: "Demografia", icon: Users },
  { id: "economica", label: "Renda", icon: Wallet },
  { id: "social", label: "Social", icon: Activity },
  { id: "habitacional", label: "Habitação", icon: Home },
  { id: "urbana", label: "Infraestrutura", icon: Building2 },
  { id: "energetica", label: "Energia", icon: Zap },
];

const dimensionContent: Record<
  Dimension,
  { heading: string; description: string; indicators: string[]; source: string }
> = {
  demografica: {
    heading: "Perfil demográfico",
    description: "População, domicílios, densidade e composição etária dos territórios.",
    indicators: ["População residente", "Domicílios ocupados", "Média de moradores por domicílio"],
    source: "IBGE · Censo Demográfico 2022",
  },
  economica: {
    heading: "Renda e vulnerabilidade",
    description: "Rendimento, trabalho, capital humano e indicadores de vulnerabilidade social.",
    indicators: ["Renda domiciliar", "Trabalho e ocupação", "Índice de Vulnerabilidade Social"],
    source: "IBGE · Censo 2022 e IPEA · Atlas da Vulnerabilidade Social",
  },
  social: {
    heading: "Condições sociais",
    description: "Escolaridade e fatores sociais que ajudam a contextualizar a vulnerabilidade.",
    indicators: ["Escolaridade", "Acesso a serviços", "Indicadores de vulnerabilidade"],
    source: "IBGE e IPEA",
  },
  habitacional: {
    heading: "Condições habitacionais",
    description: "Abastecimento de água e destinação dos resíduos domiciliares.",
    indicators: ["Abastecimento de água", "Água encanada no domicílio", "Coleta e descarte de lixo"],
    source: "IBGE · Censo Demográfico 2022",
  },
  urbana: {
    heading: "Infraestrutura urbana",
    description: "Iluminação pública, pavimentação, arborização e contexto do entorno.",
    indicators: ["Iluminação pública", "Pavimentação", "Arborização"],
    source: "IBGE · Censo Demográfico 2022",
  },
  energetica: {
    heading: "Acesso e consumo de energia",
    description:
      "A leitura energética requer distinguir dados estaduais de observações locais; eles não são intercambiáveis.",
    indicators: ["Acesso à eletricidade", "Consumo residencial", "Consumidores e evolução"],
    source: "IBGE e EPE · conforme disponibilidade da fonte",
  },
};

const sourceOptions = [
  { value: "all", label: "Todas as fontes" },
  { value: "ibge-censo-2022", label: "IBGE · Censo 2022" },
  { value: "ipea-atlas-ivs", label: "IPEA · Atlas IVS" },
  { value: "epe-anuario", label: "EPE · Anuário de Energia" },
];

const chartColors = ["#147d69", "#e7a653"];
const defaultTerritoryCodes = ["2927408018", "2927408117"];
const emptyData: DashboardData = {
  observations: [],
  territories: [],
  years: [],
  isDemo: false,
};

const salvadorBounds = L.latLngBounds([-12.99, -38.48], [-12.93, -38.43]);

function mapBounds(territories: DashboardData["territories"]): L.LatLngBounds {
  const codes = territories.map((territory) => territory.code);
  const shapes = (neighborhoodShapes as FeatureCollection).features.filter((feature) =>
    codes.includes(feature.properties?.CD_BAIRRO),
  );
  if (!shapes.length) return salvadorBounds;
  return L.geoJSON({ type: "FeatureCollection", features: shapes } as FeatureCollection).getBounds();
}

function formatArea(value: number | null): string {
  return value === null ? "—" : `${formatNumber(value, 2)} km²`;
}

function formatChartValue(value: number | string | Array<number | string>): string {
  return formatNumber(Number(value));
}

function firstObservation(
  observations: Observation[],
  indicatorKey: string,
  territoryId: string,
): Observation | undefined {
  return observations.find(
    (item) => item.indicatorKey === indicatorKey && item.territoryId === territoryId,
  );
}

function App() {
  const [data, setData] = useState<DashboardData>(hasSupabaseConfig ? emptyData : demoData);
  const [catalog, setCatalog] = useState<Catalog>({ indicators: [], sources: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedDimension, setSelectedDimension] = useState<ScreenId>("overview");
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([
    "2927408018",
    "2927408117",
  ]);
  const [selectedYear, setSelectedYear] = useState(2022);
  const [selectedSource, setSelectedSource] = useState("all");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const refreshData = async () => {
    if (!hasSupabaseConfig) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loaded, loadedCatalog] = await Promise.all([
        loadDashboardData(),
        loadCatalog().catch(() => ({ indicators: [], sources: [] }) as Catalog),
      ]);
      setData(loaded);
      setCatalog(loadedCatalog);
      setSelectedTerritories((current) => {
        const valid = current.filter((id) => loaded.territories.some((item) => item.id === id));
        if (valid.length) return valid;
        const targets = loaded.territories.filter((item) => defaultTerritoryCodes.includes(item.code));
        return (targets.length ? targets : loaded.territories.slice(0, 2)).map((item) => item.id);
      });
      const neighborhoodIds = new Set(loaded.territories.map((item) => item.id));
      const neighborhoodYears = loaded.observations
        .filter((item) => neighborhoodIds.has(item.territoryId))
        .map((item) => item.year);
      if (neighborhoodYears.length > 0) setSelectedYear(Math.max(...neighborhoodYears));
      else if (loaded.years.length > 0) setSelectedYear(loaded.years[0]);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Falha inesperada ao carregar dados.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshData();
  }, []);

  useEffect(() => {
    if (yearApplies && !neighborhoodYears.includes(selectedYear)) setSelectedYear(neighborhoodYears[0]);
    if (!sourceChoices.some((option) => option.value === selectedSource)) setSelectedSource("all");
  }, [selectedDimension, data.observations]);

  const filteredTerritories = useMemo(
    () => data.territories.filter((territory) => selectedTerritories.includes(territory.id)),
    [data.territories, selectedTerritories],
  );

  const selectedObservations = useMemo(
    () =>
      data.observations.filter(
        (observation) =>
          observation.year === selectedYear &&
          selectedTerritories.includes(observation.territoryId) &&
          (selectedSource === "all" || observation.sourceSlug === selectedSource) &&
          (!(selectedDimension in dimensionContent) || observation.dimension === selectedDimension),
      )
      .sort(
        (left, right) =>
          selectedTerritories.indexOf(left.territoryId) -
          selectedTerritories.indexOf(right.territoryId),
      ),
    [data.observations, selectedDimension, selectedSource, selectedTerritories, selectedYear],
  );

  const contextObservations = useMemo(() => {
    const neighborhoodIds = new Set(data.territories.map((territory) => territory.id));
    return data.observations.filter(
      (observation) =>
        !neighborhoodIds.has(observation.territoryId) &&
        (selectedSource === "all" || observation.sourceSlug === selectedSource) &&
        (!(selectedDimension in dimensionContent) || observation.dimension === selectedDimension),
    );
  }, [data.observations, data.territories, selectedDimension, selectedSource]);

  const populationObservations = selectedObservations.filter(
    (observation) => observation.indicatorKey === "population_resident",
  );
  const neighborhoodIds = useMemo(() => new Set(data.territories.map((item) => item.id)), [data.territories]);
  const inDimension = (observation: Observation) => !(selectedDimension in dimensionContent) || observation.dimension === selectedDimension;
  const onlyNeighborhoods = !(selectedDimension in dimensionContent) && selectedDimension !== "metodologia" && selectedDimension !== "analise";
  const scopeObservations = data.observations.filter(
    (observation) => inDimension(observation) && (!onlyNeighborhoods || neighborhoodIds.has(observation.territoryId)),
  );
  const neighborhoodYears = Array.from(
    new Set(scopeObservations.filter((item) => neighborhoodIds.has(item.territoryId)).map((item) => item.year)),
  ).sort((a, b) => b - a);
  const yearApplies = neighborhoodYears.length > 0;
  const availableYears = yearApplies ? neighborhoodYears : data.years.length ? data.years : [2022];
  const sourceChoices = sourceOptions.filter(
    (option) => option.value === "all" || scopeObservations.some((item) => item.sourceSlug === option.value),
  );
  const singleSource = sourceChoices.length <= 2 ? sourceChoices.find((option) => option.value !== "all") : undefined;
  const totalPopulation = populationObservations.reduce((sum, item) => sum + item.value, 0);
  const meanDensity = populationObservations.reduce((sum, item) => {
    return sum + (item.areaKm2 ? item.value / item.areaKm2 : 0);
  }, 0);
  const territoryCount = filteredTerritories.length;
  const dimension = selectedDimension in dimensionContent ? dimensionContent[selectedDimension as Dimension] : null;
  const screen = dimension ?? (selectedDimension in screens ? screens[selectedDimension as keyof typeof screens] : null);
  const dimensionsWithData = new Set(data.observations.map((item) => item.dimension));
  const lead = populationObservations[0];
  const sourceLabel =
    selectedSource === "all"
      ? lead?.sourceName ?? "Todas as fontes"
      : sourceOptions.find((source) => source.value === selectedSource)?.label ?? "Todas as fontes";
  const chartData = populationObservations.map((item) => ({
    name: item.territoryName,
    residents: item.value,
    territoryId: item.territoryId,
  }));
  const referenceSource = lead?.sourceUrl;

  const selectOnly = (id: string) => setSelectedTerritories([id]);
  const selectAll = () => setSelectedTerritories(data.territories.map((item) => item.id));
  const resetFilters = () => {
    selectAll();
    setSelectedSource("all");
    if (neighborhoodYears.length) setSelectedYear(neighborhoodYears[0]);
  };
  const filtersChanged =
    selectedSource !== "all" ||
    selectedTerritories.length !== data.territories.length ||
    (neighborhoodYears.length > 0 && selectedYear !== neighborhoodYears[0]);

  const navigateTo = (dimensionId: ScreenId) => {
    setSelectedDimension(dimensionId);
    setSidebarOpen(false);
  };

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Fechar menu" />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.2} /></div>
          <div className="brand-copy">
            <strong>Observa<span>Salvador</span></strong>
            <small>VULNERABILIDADE SOCIOENERGÉTICA</small>
          </div>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Fechar menu"><X size={18} /></button>
        </div>

        <div className="sidebar-label">PAINEL</div>
        <nav className="primary-nav" aria-label="Navegação principal">
          <button className={`nav-item ${selectedDimension === "overview" ? "active" : ""}`} onClick={() => navigateTo("overview")}>
            <Layers3 size={18} /><span>Visão geral</span>
          </button>
          <button className={`nav-item ${selectedDimension === "comparativo" ? "active" : ""}`} onClick={() => navigateTo("comparativo")}>
            <BarChart3 size={18} /><span>Comparativo territorial</span>
          </button>
          <button className={`nav-item ${selectedDimension === "mapa" ? "active" : ""}`} onClick={() => navigateTo("mapa")}>
            <MapPin size={18} /><span>Mapa de vulnerabilidade</span>
          </button>
          <button className={`nav-item ${selectedDimension === "analise" ? "active" : ""}`} onClick={() => navigateTo("analise")}>
            <FileText size={18} /><span>Análise territorial</span>
          </button>
          <button className={`nav-item ${selectedDimension === "metodologia" ? "active" : ""}`} onClick={() => navigateTo("metodologia")}>
            <BookOpen size={18} /><span>Metodologia e fontes</span>
          </button>
        </nav>

        <div className="sidebar-label dimension-label">DIMENSÕES</div>
        <nav className="dimension-nav" aria-label="Dimensões de análise">
          {dimensions.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-item ${selectedDimension === id ? "active" : ""}`} onClick={() => navigateTo(id)}>
              <Icon size={18} /><span>{label}</span>
              {!dimensionsWithData.has(id) && <span className="nav-dot" title="Dados aguardando integração" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className={`status-dot ${data.isDemo ? "status-demo" : ""}`} />
            <div><strong>{data.isDemo ? "Prévia local" : "Supabase conectado"}</strong><small>{data.isDemo ? "dados de demonstração" : "dados atualizados"}</small></div>
          </div>
          <div className="sidebar-footer"><MapPin size={14} /> Salvador, Bahia</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button>
            <div className="breadcrumb"><span>Observatório</span><ArrowRight size={13} /><strong>{screen?.heading ?? "Visão geral"}</strong></div>
          </div>
          <div className="topbar-actions">
            <span className="updated-label"><span className="status-dot" /> Censo 2022</span>
            <button className="refresh-button" onClick={() => void refreshData()} disabled={!hasSupabaseConfig || isLoading}>
              <RefreshCw size={15} className={isLoading ? "spin" : ""} /> Atualizar
            </button>
            <button className="avatar" aria-label="Observatório">OS</button>
          </div>
        </header>

        <div className="page-container">
          {data.isDemo && (
            <div className="demo-notice">
              <Info size={16} />
              <span><strong>Modo de demonstração.</strong> População e área vêm do CSV do IBGE incluído no projeto. Configure o Supabase para carregar e filtrar todos os registros.</span>
              <button onClick={() => document.getElementById("sources")?.scrollIntoView({ behavior: "smooth" })}>Saiba mais <ArrowRight size={14} /></button>
            </div>
          )}
          {loadError && (
            <div className="error-notice" role="alert">
              <CircleHelp size={17} /><span><strong>Falha na conexão.</strong> {loadError}</span>
              <button onClick={() => void refreshData()}>Tentar novamente</button>
            </div>
          )}

          <section className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> OBSERVATÓRIO DE VULNERABILIDADE SOCIOENERGÉTICA</div>
              <h1>{screen?.heading ?? "Dois territórios, uma Salvador."}</h1>
              <p>{screen?.description ?? "Indicadores oficiais para compreender e comparar as condições de vida nos bairros da cidade."}</p>
            </div>
            <div className="heading-meta"><span className="live-badge"><span /> DADOS OFICIAIS</span><span className="heading-location"><MapPin size={14} /> Salvador, BA</span></div>
          </section>

          {selectedDimension !== "metodologia" && selectedDimension !== "analise" && (
          <section className="filter-bar" aria-label="Filtros do painel">
            <div className="filter-title"><Search size={16} /><span>Filtros</span></div>
            <div className="filter-divider" />
            <div className="territory-filter">
              <span className="filter-caption">BAIRROS</span>
              <div className="segmented" role="group" aria-label="Bairros exibidos">
                <button className={selectedTerritories.length === data.territories.length ? "active" : ""} onClick={selectAll} aria-pressed={selectedTerritories.length === data.territories.length}>Ambos</button>
                {data.territories.map((territory, index) => {
                  const active = selectedTerritories.length === 1 && selectedTerritories[0] === territory.id;
                  return (
                    <button key={territory.id} className={active ? "active" : ""} onClick={() => selectOnly(territory.id)} aria-pressed={active} title={`Mostrar só ${territory.name}`}>
                      <span className={`chip-dot chip-${index % 2} on`} />{territory.name}
                    </button>
                  );
                })}
              </div>
            </div>
            {yearApplies ? (
              <>
                <div className="filter-divider" />
                <label className="filter-field">
                  <span className="filter-caption">ANO</span>
                  <span className="select-wrap"><select value={selectedYear} onChange={(event) => setSelectedYear(Number(event.target.value))}>{availableYears.map((year) => <option key={year} value={year}>{year}</option>)}</select><ChevronDown size={14} /></span>
                </label>
              </>
            ) : (
              <>
                <div className="filter-divider" />
                <div className="filter-field"><span className="filter-caption">ANO</span><span className="filter-static">Séries completas</span></div>
              </>
            )}
            <div className="filter-divider" />
            {singleSource ? (
              <div className="filter-field source-filter"><span className="filter-caption">FONTE</span><span className="filter-static">{singleSource.label}</span></div>
            ) : (
              <label className="filter-field source-filter">
                <span className="filter-caption">FONTE</span>
                <span className="select-wrap"><select value={selectedSource} onChange={(event) => setSelectedSource(event.target.value)}>{sourceChoices.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}</select><ChevronDown size={14} /></span>
              </label>
            )}
            {filtersChanged && <button className="filter-reset" onClick={resetFilters}><X size={13} /> Limpar</button>}
          </section>
          )}

          {selectedDimension === "overview" ? (
            <Overview
              observations={selectedObservations}
              populationObservations={populationObservations}
              chartData={chartData}
              totalPopulation={totalPopulation}
              meanDensity={meanDensity}
              territoryCount={territoryCount}
              sourceLabel={sourceLabel}
              sourceUrl={referenceSource}
              territories={filteredTerritories}
              contextObservations={contextObservations}
              onNavigate={navigateTo}
            />
          ) : selectedDimension === "comparativo" ? (
            <Comparison observations={selectedObservations} territories={filteredTerritories} year={selectedYear} />
          ) : selectedDimension === "mapa" ? (
            <ThematicMap observations={selectedObservations} territories={filteredTerritories} year={selectedYear} />
          ) : selectedDimension === "analise" ? (
            <Analysis observations={data.observations} territories={data.territories} onNavigate={navigateTo} />
          ) : selectedDimension === "metodologia" ? (
            <Methodology catalog={catalog} observations={data.observations} />
          ) : (
            <DimensionView
              dimensionId={selectedDimension}
              contextObservations={contextObservations}
              observations={selectedObservations}
              chartData={chartData}
              territories={filteredTerritories}
            />
          )}

          {selectedDimension !== "metodologia" && selectedDimension !== "analise" && (
          <section className="sources-section" id="sources">
            <div className="section-heading">
              <div><span className="section-kicker">TRANSPARÊNCIA</span><h2>Fontes & metodologia</h2></div>
              <span className="source-count"><Database size={14} /> 3 fontes previstas</span>
            </div>
            <div className="source-grid">
              <SourceCard acronym="IBGE" name="Censo Demográfico 2022" role="População e características dos territórios." url="https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/" status={data.observations.some((item) => item.sourceSlug === "ibge-censo-2022") ? "Disponível" : "A integrar"} />
              <SourceCard acronym="IPEA" name="Atlas da Vulnerabilidade Social" role="Renda, trabalho, capital humano e infraestrutura urbana." url="https://ivs.ipea.gov.br/" status={data.observations.some((item) => item.sourceSlug === "ipea-atlas-ivs") ? "Disponível" : "A integrar"} />
              <SourceCard acronym="EPE" name="Anuário Estatístico de Energia Elétrica" role="Contexto energético da Bahia; não equivale a dado de bairro." url="https://www.epe.gov.br/pt/publicacoes-dados-abertos/publicacoes/anuario-estatistico-de-energia-eletrica" status={data.observations.some((item) => item.sourceSlug === "epe-anuario") ? "Disponível" : "A integrar"} />
            </div>
            <div className="method-note"><Info size={15} /><span>Densidade demográfica = população residente ÷ área do bairro. Dados estaduais de energia são apresentados como contexto e não são atribuídos aos bairros.</span></div>
          </section>
          )}

          <footer className="page-footer">
            <span>ObservaSalvador <span className="footer-separator">·</span> Projeto integrador AV3</span>
            <span>Dados públicos para uma leitura territorial responsável.</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

interface OverviewProps {
  observations: Observation[];
  contextObservations: Observation[];
  populationObservations: Observation[];
  chartData: { name: string; residents: number; territoryId: string }[];
  totalPopulation: number;
  meanDensity: number;
  territoryCount: number;
  sourceLabel: string;
  sourceUrl?: string | null;
  territories: DashboardData["territories"];
  onNavigate: (dimension: Dimension) => void;
}

function Overview({
  observations,
  contextObservations,
  populationObservations,
  chartData,
  totalPopulation,
  meanDensity,
  territoryCount,
  sourceLabel,
  sourceUrl,
  territories,
  onNavigate,
}: OverviewProps) {
  const firstTerritory = populationObservations[0];
  const secondTerritory = populationObservations[1];
  const difference =
    firstTerritory && secondTerritory
      ? secondTerritory.value - firstTerritory.value
      : null;
  const differencePercent =
    difference !== null && firstTerritory?.value
      ? (difference / firstTerritory.value) * 100
      : null;
  const differenceLabel =
    difference === null
      ? "Selecione os dois bairros"
      : difference === 0
        ? "Populações iguais"
        : `${difference > 0 ? secondTerritory?.territoryName : firstTerritory?.territoryName} tem maior população`;
  const differenceDirection =
    difference === null || difference === 0 ? "neutral" : difference > 0 ? "up" : "down";
  const energyAccessObservations = observations.filter(
    (item) => item.indicatorKey === "electricity_access",
  );
  const averageEnergyAccess = energyAccessObservations.length
    ? energyAccessObservations.reduce((sum, item) => sum + item.value, 0) /
      energyAccessObservations.length
    : null;

  return (
    <>
      <section className="kpi-grid" aria-label="Indicadores em destaque">
        <article className="kpi-card kpi-primary">
          <div className="kpi-top"><span className="kpi-icon"><Users size={17} /></span><span className="kpi-label">POPULAÇÃO NOS TERRITÓRIOS</span><span className="kpi-period">{populationObservations[0]?.year ?? "—"}</span></div>
          <div className="kpi-value">{populationObservations.length ? formatNumber(totalPopulation) : "—"}<span> residentes</span></div>
          <div className="kpi-foot"><span className="kpi-context">{populationObservations.length ? `${populationObservations.length} de ${territoryCount} bairros selecionados` : "Sem observações para estes filtros"}</span><span className="trend neutral"><Users size={13} /> IBGE</span></div>
        </article>
        <article className="kpi-card">
          <div className="kpi-top"><span className="kpi-icon kpi-icon-blue"><Map size={17} /></span><span className="kpi-label">DENSIDADE MÉDIA</span><span className="kpi-period">hab/km²</span></div>
          <div className="kpi-value">{populationObservations.length ? formatNumber(meanDensity / populationObservations.length) : "—"}<span> hab/km²</span></div>
          <div className="kpi-foot"><span className="kpi-context">Calculada com a área do bairro</span><span className="trend neutral"><Activity size={13} /> derivado</span></div>
        </article>
        <article className="kpi-card">
          <div className="kpi-top"><span className="kpi-icon kpi-icon-amber"><ArrowRight size={17} /></span><span className="kpi-label">DIFERENÇA POPULACIONAL</span><span className="kpi-period">comparação</span></div>
          <div className="kpi-value">{difference === null ? "—" : formatNumber(Math.abs(difference))}<span> pessoas</span></div>
          <div className="kpi-foot">
            <span className="kpi-context">{differenceLabel}</span>
            {differencePercent === null ? <span className="trend neutral"><Info size={13} /> —</span> : <span className={`trend ${differenceDirection}`}>{differenceDirection === "up" ? <ArrowUpRight size={13} /> : differenceDirection === "down" ? <ArrowDownRight size={13} /> : <Info size={13} />}{formatNumber(Math.abs(differencePercent), 1)}%</span>}
          </div>
        </article>
        <article className="kpi-card kpi-muted">
          <div className="kpi-top"><span className="kpi-icon kpi-icon-violet"><Zap size={17} /></span><span className="kpi-label">ACESSO À ENERGIA</span><span className="kpi-period">{energyAccessObservations[0]?.sourceName ?? "EPE · IBGE"}</span></div>
          <div className={`kpi-value ${averageEnergyAccess === null ? "pending-value" : ""}`}>{averageEnergyAccess === null ? "A integrar" : `${formatNumber(averageEnergyAccess, 1)}%`}</div>
          <div className="kpi-foot"><span className="kpi-context">{averageEnergyAccess === null ? "Sem dado local comparável carregado" : `${energyAccessObservations.length} registros no recorte`}</span><span className="pending-indicator"><span /> {averageEnergyAccess === null ? "pendente" : "disponível"}</span></div>
        </article>
      </section>

      <section className="analysis-grid">
        <article className="panel population-panel">
          <div className="panel-heading">
            <div><span className="section-kicker">COMPARATIVO · {populationObservations[0]?.year ?? "SEM DADO"}</span><h2>População residente</h2><p>Moradores por bairro, conforme o Censo Demográfico.</p></div>
            <div className="panel-menu"><span className="legend-dot" /> Pessoas</div>
          </div>
          {chartData.length ? (
            <>
              <div className="chart-area">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 48, bottom: 0, left: 8 }} barCategoryGap={28}>
                    <CartesianGrid horizontal={false} stroke="#edf0ee" />
                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#87918c", fontSize: 11 }} tickFormatter={(value: number) => formatNumber(value / 1000, 0) + " mil"} />
                    <YAxis type="category" dataKey="name" width={144} axisLine={false} tickLine={false} tick={{ fill: "#3d4944", fontSize: 12, fontWeight: 600 }} />
                    <Tooltip cursor={{ fill: "#f3f6f4" }} formatter={(value: number | string | Array<number | string>) => [formatChartValue(value), "Residentes"]} contentStyle={{ borderRadius: 12, border: "1px solid #e8ece9", boxShadow: "0 8px 24px #172f2414" }} />
                    <Bar dataKey="residents" radius={[0, 7, 7, 0]} maxBarSize={38}>
                      {chartData.map((item, index) => <Cell key={item.territoryId} fill={chartColors[index % chartColors.length]} />)}
                      <LabelList dataKey="residents" position="right" formatter={formatChartValue} style={{ fill: "#3e4b45", fontSize: 11, fontWeight: 700 }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-footnote"><span><Info size={14} /> O gráfico compara apenas os bairros com registros para o ano e a fonte selecionados.</span>{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Fonte: {sourceLabel} <ArrowUpRight size={13} /></a>}</div>
            </>
          ) : (
            <EmptyState title="Sem dados para este recorte" text="Ajuste os filtros ou integre os dados dessa fonte no Supabase." />
          )}
        </article>

        <article className="panel map-panel">
          <div className="panel-heading map-heading">
            <div><span className="section-kicker">CONTEXTO TERRITORIAL</span><h2>Onde estamos</h2><p>Salvador · Bahia, Brasil</p></div>
            <span className="map-tag"><MapPin size={13} /> {territories.length} {territories.length === 1 ? "bairro" : "bairros"}</span>
          </div>
          <div className="map-frame">
            <MapContainer
              key={territories.map((territory) => territory.code).join("-")}
              bounds={mapBounds(territories)}
              boundsOptions={{ padding: [24, 24] }}
              scrollWheelZoom={false}
              zoomControl={false}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {territories.map((territory, index) => {
                const shape = (neighborhoodShapes as FeatureCollection).features.find(
                  (feature) => feature.properties?.CD_BAIRRO === territory.code,
                );
                if (!shape) return null;
                const color = chartColors[index % chartColors.length];
                const population = firstObservation(observations, "population_resident", territory.id);
                return (
                  <GeoJSON
                    key={territory.id}
                    data={shape as Feature}
                    style={{ color, weight: 3, fillColor: color, fillOpacity: 0.35 }}
                  >
                    <Popup>
                      <strong>{territory.name}</strong>
                      <br />Área oficial: {formatArea(territory.areaKm2)}
                      {population && <><br />População: {formatNumber(population.value)} ({population.year})</>}
                      <br />Limite: malha de bairros do IBGE, Censo 2022
                    </Popup>
                  </GeoJSON>
                );
              })}
            </MapContainer>
            <div className="map-legend">{territories.map((territory, index) => <span key={territory.id}><i className={`map-legend-dot ${index % 2 ? "dot-amber" : "dot-green"}`} /> {territory.name}</span>)}</div>
          </div>
          <div className="map-footnote"><MapPin size={13} /> Limites oficiais dos bairros, malha do IBGE (Censo 2022).</div>
        </article>
      </section>

      <section className="territory-section">
        <div className="section-heading">
          <div><span className="section-kicker">RECORTE DE ANÁLISE</span><h2>Territórios em foco</h2></div>
          <span className="territory-total"><span /> {populationObservations.length} territórios com dados</span>
        </div>
        <div className="territory-grid">
          {territories.map((territory, index) => {
            const observation = firstObservation(populationObservations, "population_resident", territory.id);
            const density = observation && territory.areaKm2 ? observation.value / territory.areaKm2 : null;
            return (
              <article className="territory-card" key={territory.id}>
                <div className="territory-card-top"><span className={`territory-symbol symbol-${index}`}><MapPin size={17} /></span><span className={`data-status ${observation ? "available" : ""}`}><span /> {observation ? "IBGE · 2022" : "Sem dados neste filtro"}</span></div>
                <h3>{territory.name}</h3>
                <span className="territory-subtitle">Salvador, Bahia · código IBGE {territory.code}</span>
                <div className="territory-stats">
                  <div><span>População residente</span><strong>{observation ? formatNumber(observation.value) : "—"}</strong></div>
                  <div><span>Área</span><strong>{formatArea(territory.areaKm2)}</strong></div>
                  <div><span>Densidade</span><strong>{density ? `${formatNumber(density)} hab/km²` : "—"}</strong></div>
                </div>
                <button className="territory-link" onClick={() => onNavigate("demografica")}>Explorar indicadores <ArrowRight size={14} /></button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="dimension-section">
        <div className="section-heading">
          <div><span className="section-kicker">LEITURA MULTIDIMENSIONAL</span><h2>Dimensões de vulnerabilidade</h2></div>
          <span className="source-count"><BookOpen size={14} /> Escopo do projeto</span>
        </div>
        <div className="dimension-cards">
          {dimensions.map(({ id, label, icon: Icon }, index) => {
            const hasData = observations.some((item) => item.dimension === id);
            const hasContext = contextObservations.some((item) => item.dimension === id);
            const statusLabel = hasData ? "Com dados" : hasContext ? "Só contexto" : "A integrar";
            return (
            <button key={id} className={`dimension-card dimension-card-${index}`} onClick={() => onNavigate(id)}>
              <span className="dimension-icon"><Icon size={18} /></span><span className="dimension-card-title">{label}</span><span className={`dimension-card-status ${hasData || hasContext ? "status-ready" : ""}`}><i />{statusLabel}</span><ArrowRight className="dimension-arrow" size={15} />
            </button>
            );
          })}
        </div>
      </section>
    </>
  );
}

interface DimensionViewProps {
  dimensionId: Dimension;
  contextObservations: Observation[];
  observations: Observation[];
  chartData: { name: string; residents: number; territoryId: string }[];
  territories: DashboardData["territories"];
}

function ContextPanel({ observations }: { observations: Observation[] }) {
  const groups: Record<string, Observation[]> = {};
  for (const observation of observations) {
    const key = `${observation.indicatorKey}|${observation.territoryId}`;
    groups[key] = [...(groups[key] ?? []), observation];
  }
  return (
    <article className="panel observation-panel">
      <div className="panel-heading">
        <div>
          <span className="section-kicker">CONTEXTO, NÃO É DADO DO BAIRRO</span>
          <h2>Estado e município</h2>
          <p>Séries da Bahia (EPE) e de Salvador (IPEA). Servem de pano de fundo e não são atribuídas a Beiru nem a Pernambués.</p>
        </div>
      </div>
      <div className="context-grid">
        {Object.values(groups).map((group) => {
          const series = [...group].sort((left, right) => left.year - right.year);
          const first = series[0];
          const last = series[series.length - 1];
          return (
            <section className="context-card" key={`${first.indicatorKey}-${first.territoryId}`}>
              <h3>{first.indicatorName}</h3>
              <span className="context-scope">{first.territoryName} · {first.sourceName}</span>
              <div className="context-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="#edf0ee" />
                    <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: "#87918c", fontSize: 11 }} />
                    <YAxis width={52} axisLine={false} tickLine={false} tick={{ fill: "#87918c", fontSize: 11 }} domain={["auto", "auto"]} tickFormatter={(value: number) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: Math.abs(value) < 10 ? 2 : 1 }).format(value)} />
                    <Tooltip formatter={(value: number | string | Array<number | string>) => [formatObservationValue(Number(value), first.unit), first.indicatorName]} labelFormatter={(label) => `Ano ${label}`} />
                    <Line type="monotone" dataKey="value" stroke="#147d69" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="context-summary">
                {series.length > 1
                  ? `${first.year}: ${formatObservationValue(first.value, first.unit)} → ${last.year}: ${formatObservationValue(last.value, last.unit)}`
                  : `${first.year}: ${formatObservationValue(first.value, first.unit)}`}
              </p>
              {last.notes && <p className="context-note">{last.notes}</p>}
            </section>
          );
        })}
      </div>
    </article>
  );
}

function DimensionView({ dimensionId, contextObservations, observations, chartData, territories }: DimensionViewProps) {
  const content = dimensionContent[dimensionId];
  const isPopulation = dimensionId === "demografica";
  const dimensionObservations = observations.filter((item) => item.dimension === dimensionId);
  const tableObservations = dimensionObservations.filter(
    (item) => !isPopulation || item.indicatorKey !== "population_resident",
  );

  return (
    <section className="dimension-page">
      <div className="dimension-intro panel">
        <div className="dimension-intro-icon"><FileText size={20} /></div>
        <div><span className="section-kicker">INDICADORES & COBERTURA</span><h2>{content.heading}</h2><p>{content.description}</p></div>
        <div className={`coverage-pill ${dimensionObservations.length || contextObservations.length ? "coverage-active" : ""}`}><span />{dimensionObservations.length ? `${dimensionObservations.length} registros` : contextObservations.length ? `${contextObservations.length} registros de contexto` : "Dados a integrar"}</div>
      </div>

      {isPopulation && chartData.length > 0 && (
        <div className="population-detail-grid">
          <article className="panel detail-chart">
            <div className="panel-heading"><div><span className="section-kicker">CENSO DEMOGRÁFICO</span><h2>População por território</h2><p>Comparação dos registros disponíveis no recorte atual.</p></div></div>
            <div className="chart-area detail-chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ top: 10, right: 55, bottom: 0, left: 8 }} barCategoryGap={32}>
                  <CartesianGrid horizontal={false} stroke="#edf0ee" />
                  <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#87918c", fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={155} axisLine={false} tickLine={false} tick={{ fill: "#3d4944", fontSize: 12 }} />
                  <Tooltip formatter={(value: number | string | Array<number | string>) => [formatChartValue(value), "Residentes"]} />
                  <Bar dataKey="residents" radius={[0, 7, 7, 0]} maxBarSize={40}>
                    {chartData.map((item, index) => <Cell key={item.territoryId} fill={chartColors[index % chartColors.length]} />)}
                    <LabelList dataKey="residents" position="right" formatter={formatChartValue} style={{ fill: "#3e4b45", fontSize: 11, fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
          <article className="panel detail-method">
            <span className="section-kicker">INDICADORES DISPONÍVEIS</span>
            <h2>Leitura do território</h2>
            <p className="method-copy">A densidade é derivada da população residente e da área territorial do IBGE; não é um indicador separado no arquivo de origem.</p>
            {territories.map((territory) => {
              const observation = firstObservation(dimensionObservations, "population_resident", territory.id);
              const density = observation && territory.areaKm2 ? observation.value / territory.areaKm2 : null;
              return <div className="detail-stat" key={territory.id}><span>{territory.name}</span><strong>{density ? <>{formatNumber(density)} <small>hab/km²</small></> : "—"}</strong></div>;
            })}
          </article>
        </div>
      )}

      {tableObservations.length > 0 && <DimensionCharts observations={tableObservations} territories={territories} />}

      {tableObservations.length > 0 ? (
        <IndicatorTable
          kicker="DADOS IMPORTADOS"
          title="Indicadores por bairro"
          rows={buildRows(tableObservations, territories)}
          territories={territories}
          showDifference
          showNotes
        />
      ) : dimensionObservations.length === 0 && contextObservations.length === 0 ? (
        <div className="panel integration-panel">
          <div className="integration-icon"><Database size={20} /></div>
          <span className="section-kicker">CONJUNTO DE INDICADORES</span>
          <h2>Esta dimensão ainda não tem observações importadas.</h2>
          <p>As fontes e os indicadores estão catalogados para evitar comparações inventadas. Importe registros com território, ano e fonte para habilitar a análise.</p>
          <div className="planned-indicators">
            {content.indicators.map((indicator) => <span key={indicator}><span />{indicator}</span>)}
          </div>
          <div className="integration-source"><BookOpen size={15} /><span>Fonte prevista: <strong>{content.source}</strong></span></div>
        </div>
      ) : null}

      {contextObservations.length > 0 && <ContextPanel observations={contextObservations} />}
    </section>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div><Search size={19} /></div><strong>{title}</strong><span>{text}</span></div>;
}

function SourceCard({ acronym, name, role, url, status }: { acronym: string; name: string; role: string; url: string; status: string }) {
  return (
    <article className="source-card">
      <div className={`source-acronym acronym-${acronym.toLowerCase()}`}>{acronym}</div>
      <div className="source-card-main"><div className="source-card-title"><h3>{name}</h3><span className={status === "Disponível" ? "source-ready" : "source-pending"}><i />{status}</span></div><p>{role}</p><a href={url} target="_blank" rel="noreferrer">Acessar fonte <ArrowUpRight size={13} /></a></div>
    </article>
  );
}

export default App;
