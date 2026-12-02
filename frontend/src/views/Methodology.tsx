import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { availabilityLabels, classificationLabels, scaleLabels } from "../lib/format";
import type { Catalog, CatalogIndicator, Observation } from "../types";

const dimensionTitles: Record<string, string> = {
  demografica: "Demografia",
  economica: "Renda",
  social: "Social",
  habitacional: "Habitação",
  urbana: "Infraestrutura urbana",
  energetica: "Energia",
  socioenergetica: "Socioenergética",
};

const sourceFiles: Record<string, string> = {
  "ibge-censo-2022":
    "Agregados por bairro do Censo 2022 (CSV): básico, características do domicílio 1 e 3, demografia, alfabetização, rendimento do responsável e entorno dos domicílios. Limites: malha de bairros BA_bairros_CD2022 (shapefile).",
  "ipea-atlas-ivs": "atlasivs_dadosbrutos_Salvador_v2.xlsx, aba Município, linha Total (Censo 2000 e 2010).",
  "epe-anuario": "dados_brutos_anuario_epe.xlsx: classe Residencial, UF Bahia, 2011 a 2025.",
};

const limitations = [
  "Estado e município são contexto. Valores da Bahia (EPE) e de Salvador (IPEA) nunca são atribuídos a Beiru ou Pernambués; o banco recusa esse cruzamento por escala.",
  "Não há dado oficial de acesso à eletricidade nem de trabalho e ocupação por bairro nas fontes usadas. Esses indicadores ficam indisponíveis, sem estimativa.",
  "O IVS publicado é de 2000 e 2010 e usa UDH, que não coincide com o bairro do IBGE. Por isso entra só como contexto municipal.",
  "Renda baixa não comprova pobreza energética de uma família. O rendimento é do responsável pelo domicílio, não renda per capita; a mediana nos dois bairros é igual ao salário mínimo de 2022 (R$ 1.212).",
  "Iluminação pública, pavimentação e arborização descrevem o entorno observado no Censo; não medem a continuidade nem a qualidade do fornecimento residencial.",
  "A população de Beiru difere entre dois arquivos do próprio IBGE (38.329 no básico e 38.323 na demografia). Usamos o arquivo básico.",
  "A participação de tarifa social da EPE tem saltos em 2012, 2015 e 2020 que parecem mudanças de critério, não tendência.",
];

interface MethodologyProps {
  catalog: Catalog;
  observations: Observation[];
}

export function Methodology({ catalog, observations }: MethodologyProps) {
  const [dimension, setDimension] = useState("all");
  const [classification, setClassification] = useState("all");
  const [scale, setScale] = useState("all");
  const [query, setQuery] = useState("");

  const yearsByIndicator = useMemo(() => {
    const years: Record<string, Set<number>> = {};
    for (const observation of observations) {
      (years[observation.indicatorKey] ??= new Set()).add(observation.year);
    }
    return years;
  }, [observations]);

  const indicators: CatalogIndicator[] = useMemo(() => {
    if (catalog.indicators.length) return catalog.indicators;
    const seen: Record<string, CatalogIndicator> = {};
    for (const observation of observations) {
      seen[observation.indicatorKey] ??= {
        key: observation.indicatorKey,
        code: observation.catalogCode ?? null,
        name: observation.indicatorName,
        description: null,
        unit: observation.unit,
        dimension: observation.dimension,
        methodology: observation.notes,
        classification: observation.classification ?? null,
        scale: observation.geographicScale ?? null,
        availability: "available",
      };
    }
    return Object.values(seen);
  }, [catalog.indicators, observations]);

  const sources = catalog.sources.length
    ? catalog.sources
    : Array.from(new Set(observations.map((item) => item.sourceSlug))).map((slug) => {
        const sample = observations.find((item) => item.sourceSlug === slug)!;
        return { slug, name: sample.sourceName, institution: sample.sourceName, url: sample.sourceUrl, level: null, accessedAt: null };
      });

  const filtered = indicators
    .filter((item) => dimension === "all" || item.dimension === dimension)
    .filter((item) => classification === "all" || item.classification === classification)
    .filter((item) => scale === "all" || item.scale === scale)
    .filter((item) => {
      const text = query.trim().toLowerCase();
      return !text || `${item.code ?? ""} ${item.name} ${item.description ?? ""} ${item.methodology ?? ""}`.toLowerCase().includes(text);
    })
    .sort((left, right) => (left.code ?? "~").localeCompare(right.code ?? "~", "pt-BR", { numeric: true }));

  const count = (value: string) => indicators.filter((item) => item.classification === value).length;
  const dimensionsPresent = Array.from(new Set(indicators.map((item) => item.dimension)));

  return (
    <section className="dimension-page methodology-page">
      <div className="dimension-intro panel">
        <div className="dimension-intro-icon">§</div>
        <div>
          <span className="section-kicker">TRANSPARÊNCIA</span>
          <h2>Metodologia e fontes</h2>
          <p>Origem, escala geográfica, ano, fórmula e limitações de cada indicador. O dicionário abaixo é lido do banco, a mesma base que alimenta os gráficos.</p>
        </div>
        <div className="coverage-pill coverage-active"><span />{indicators.length} indicadores</div>
      </div>

      <article className="panel">
        <div className="panel-heading"><div><span className="section-kicker">CLASSIFICAÇÃO OBRIGATÓRIA</span><h2>Observado, derivado ou proxy</h2></div></div>
        <div className="class-grid">
          <div className="class-card"><span className="badge badge-observed">Observado · {count("observed")}</span><p>Valor publicado diretamente pela fonte oficial para o território e o período.</p></div>
          <div className="class-card"><span className="badge badge-derived">Derivado · {count("derived")}</span><p>Cálculo sobre variáveis oficiais, com fórmula documentada (percentuais, densidade, médias).</p></div>
          <div className="class-card"><span className="badge badge-proxy">Proxy · {count("proxy")}</span><p>Aproximação de algo não medido diretamente; exige justificativa e traz limitações.</p></div>
        </div>
      </article>

      <article className="panel observation-panel">
        <div className="panel-heading"><div><span className="section-kicker">FONTES</span><h2>De onde vêm os dados</h2><p>Escala é o menor território que a fonte publica.</p></div></div>
        <div className="observation-table-scroll">
          <table className="observation-table">
            <thead><tr><th>Instituição e base</th><th>Escala</th><th>Anos</th><th>Acesso</th><th>Arquivos usados</th></tr></thead>
            <tbody>
              {sources.map((source) => {
                const years = Array.from(new Set(observations.filter((item) => item.sourceSlug === source.slug).map((item) => item.year))).sort((a, b) => a - b);
                return (
                  <tr key={source.slug}>
                    <td><strong>{source.institution}</strong><span>{source.name}</span>{source.url && <a className="inline-link" href={source.url} target="_blank" rel="noreferrer">Acessar fonte <ArrowUpRight size={12} /></a>}</td>
                    <td>{source.level ? scaleLabels[source.level] ?? source.level : "—"}</td>
                    <td>{years.length ? (years.length > 3 ? `${years[0]} a ${years[years.length - 1]}` : years.join(", ")) : "—"}</td>
                    <td>{source.accessedAt ? new Date(`${source.accessedAt}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</td>
                    <td>{sourceFiles[source.slug] ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      <article className="panel observation-panel">
        <div className="panel-heading"><div><span className="section-kicker">DICIONÁRIO DE INDICADORES</span><h2>Fórmulas, escala e disponibilidade</h2><p>{filtered.length} de {indicators.length} indicadores.</p></div></div>
        <div className="dictionary-filters">
          <label className="filter-field"><span className="filter-caption">DIMENSÃO</span><span className="select-wrap"><select value={dimension} onChange={(event) => setDimension(event.target.value)}><option value="all">Todas</option>{dimensionsPresent.map((item) => <option key={item} value={item}>{dimensionTitles[item] ?? item}</option>)}</select></span></label>
          <label className="filter-field"><span className="filter-caption">CLASSE</span><span className="select-wrap"><select value={classification} onChange={(event) => setClassification(event.target.value)}><option value="all">Todas</option>{Object.entries(classificationLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></span></label>
          <label className="filter-field"><span className="filter-caption">ESCALA</span><span className="select-wrap"><select value={scale} onChange={(event) => setScale(event.target.value)}><option value="all">Todas</option>{Object.entries(scaleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></span></label>
          <label className="filter-field dictionary-search"><span className="filter-caption">BUSCAR</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="nome, código ou fórmula" /></label>
        </div>
        <div className="observation-table-scroll">
          <table className="observation-table dictionary-table">
            <thead><tr><th>Código</th><th>Indicador</th><th>Classe</th><th>Escala</th><th>Unidade</th><th>Anos</th><th>Fórmula / metodologia</th><th>Situação</th></tr></thead>
            <tbody>
              {filtered.map((item) => {
                const years = Array.from(yearsByIndicator[item.key] ?? []).sort((a, b) => a - b);
                return (
                  <tr key={item.key}>
                    <td className="observation-value">{item.code ?? "—"}</td>
                    <td><strong>{item.name}</strong><span>{dimensionTitles[item.dimension] ?? item.dimension}{item.description ? ` · ${item.description}` : ""}</span></td>
                    <td>{item.classification ? <span className={`badge badge-${item.classification}`}>{classificationLabels[item.classification] ?? item.classification}</span> : "—"}</td>
                    <td>{item.scale ? scaleLabels[item.scale] ?? item.scale : "—"}</td>
                    <td>{item.unit}</td>
                    <td>{years.length ? (years.length > 3 ? `${years[0]} a ${years[years.length - 1]}` : years.join(", ")) : "—"}</td>
                    <td>{item.methodology ?? "—"}</td>
                    <td><span className={`availability availability-${item.availability ?? "pending"}`}>{availabilityLabels[item.availability ?? "pending"] ?? item.availability}</span></td>
                  </tr>
                );
              })}
              {!filtered.length && <tr><td colSpan={8}>Nenhum indicador com esses filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      </article>

      <article className="panel">
        <div className="panel-heading"><div><span className="section-kicker">LIMITAÇÕES</span><h2>O que os dados não dizem</h2></div></div>
        <ul className="limitation-list">{limitations.map((item) => <li key={item}>{item}</li>)}</ul>
      </article>

      <article className="panel">
        <div className="panel-heading"><div><span className="section-kicker">PIPELINE</span><h2>Do dado oficial à tela</h2></div></div>
        <ol className="pipeline-list">
          <li><strong>Arquivos oficiais</strong><span>IBGE, IPEA e EPE baixados em dados_brutos/.</span></li>
          <li><strong>ETL em Python</strong><span>import_catalog.py valida códigos, trata ausências, calcula derivados e gera relatório de qualidade.</span></li>
          <li><strong>Supabase (PostgreSQL)</strong><span>Territórios, fontes, indicadores e observações; leitura pública, escrita só com chave privada.</span></li>
          <li><strong>Dashboard React</strong><span>Consulta o banco e mostra fonte, ano e escala de cada valor.</span></li>
        </ol>
      </article>
    </section>
  );
}
