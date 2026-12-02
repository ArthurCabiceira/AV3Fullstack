import { useMemo } from "react";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { classificationLabels, formatNumber, formatObservationValue } from "../lib/format";
import type { Dimension, Observation, Territory } from "../types";

type Target = "comparativo" | "mapa" | Dimension;

interface AnalysisProps {
  observations: Observation[];
  territories: Territory[];
  onNavigate: (target: Target) => void;
}

interface Comparison {
  top: Territory;
  low: Territory;
  topObs: Observation;
  lowObs: Observation;
  diff: number;
}

const questions = [
  "Qual é o perfil demográfico de Beiru / Tancredo Neves e Pernambués?",
  "Como se distribuem os indicadores de rendimento?",
  "Quais condições habitacionais podem representar vulnerabilidade?",
  "Quais diferenças existem na infraestrutura urbana?",
  "Quais indicadores permitem discutir riscos de vulnerabilidade energética?",
  "Como os dados energéticos da Bahia contextualizam os territórios?",
  "Que informações adicionais seriam necessárias para medir vulnerabilidade energética familiar diretamente?",
  "Que intervenções poderiam ser priorizadas, considerando evidências e limitações?",
];

const missingData = [
  ["Consumo de energia por domicílio ou por bairro", "A EPE publica consumo só por estado. Com o consumo por ligação residencial no bairro, dá para medir o peso da conta de luz."],
  ["Gasto com energia em relação à renda familiar", "É a medida mais direta de restrição econômica ao uso de energia. Exige renda per capita ou familiar e a fatura, que o Censo por bairro não traz."],
  ["Famílias na tarifa social e cadastradas em programas de baixa renda", "A EPE traz a tarifa social só para a Bahia. A contagem por bairro mostraria quem já está protegido e quem ainda não está."],
  ["Acesso à eletricidade e ligações irregulares por bairro", "Os agregados do Censo por bairro não trazem o item. Sem ele, não há como medir ausência de acesso formal."],
  ["Continuidade e qualidade do fornecimento", "Indicadores de interrupção por área de atendimento da distribuidora mostrariam falhas que a iluminação pública não revela."],
  ["Condições térmicas dos domicílios", "Material da construção, cobertura, ventilação e acesso a refrigeração ajudam a medir desconforto térmico, que o roteiro cita como dimensão da vulnerabilidade."],
  ["Faixas de renda por setor censitário", "Mostrariam a concentração de baixa renda dentro de cada bairro, que a média e a mediana escondem."],
];

function Evidence({ rows, pair, get }: { rows: string[]; pair: [Territory, Territory]; get: (key: string, territory: Territory) => Observation | undefined }) {
  const lines = rows
    .map((key) => ({ key, first: get(key, pair[0]), second: get(key, pair[1]) }))
    .filter((line) => line.first || line.second);
  if (!lines.length) return null;
  const show = (observation?: Observation) => (observation ? formatObservationValue(observation.value, observation.unit) : "—");
  return (
    <div className="observation-table-scroll analysis-evidence">
      <table className="observation-table">
        <thead>
          <tr>
            <th>Indicador</th>
            <th>{pair[0].name}</th>
            <th>{pair[1].name}</th>
            <th>Classe</th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ key, first, second }) => {
            const reference = first ?? second!;
            return (
              <tr key={key}>
                <td>
                  <strong>{reference.catalogCode ? `${reference.catalogCode} · ` : ""}{reference.indicatorName}</strong>
                  <span>{reference.sourceName}, {reference.year}</span>
                </td>
                <td className="observation-value">{show(first)}</td>
                <td className="observation-value">{show(second)}</td>
                <td>{reference.classification ? <span className={`badge badge-${reference.classification}`}>{classificationLabels[reference.classification] ?? reference.classification}</span> : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Question({
  number,
  children,
  evidence,
  limit,
}: {
  number: number;
  children: ReactNode;
  evidence?: ReactNode;
  limit?: ReactNode;
}) {
  return (
    <article className="panel analysis-card" id={`pergunta-${number}`}>
      <header className="analysis-card-head">
        <span className="analysis-number">{number}</span>
        <div>
          <span className="section-kicker">PERGUNTA {number} DE 8</span>
          <h2>{questions[number - 1]}</h2>
        </div>
      </header>
      <div className="analysis-answer">{children}</div>
      {evidence}
      {limit && <p className="analysis-limit"><strong>Limite da leitura.</strong> {limit}</p>}
    </article>
  );
}

function MiniLine({ title, data, color }: { title: string; data: Observation[]; color: string }) {
  if (data.length < 2) return null;
  const unit = data[0].unit;
  return (
    <div className="analysis-mini-chart">
      <strong>{title}</strong>
      <div className="analysis-mini-box">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="#edf0ee" />
            <XAxis dataKey="year" axisLine={false} tickLine={false} tick={{ fill: "#68766e", fontSize: 12 }} />
            <YAxis width={56} axisLine={false} tickLine={false} tick={{ fill: "#68766e", fontSize: 12 }} domain={["auto", "auto"]} tickFormatter={(value: number) => new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value)} />
            <Tooltip formatter={(value: number | string | Array<number | string>) => [formatObservationValue(Number(value), unit), title]} labelFormatter={(label) => `Ano ${label}`} />
            <Line type="monotone" dataKey="value" stroke={color} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function Analysis({ observations, territories, onNavigate }: AnalysisProps) {
  const latest = useMemo(() => {
    const map: Record<string, Observation> = {};
    for (const observation of observations) {
      const key = `${observation.indicatorKey}|${observation.territoryId}`;
      if (!map[key] || observation.year > map[key].year) map[key] = observation;
    }
    return map;
  }, [observations]);

  const ordered = [...territories].sort((left, right) => left.code.localeCompare(right.code));
  if (ordered.length < 2) {
    return (
      <section className="dimension-page">
        <article className="panel analysis-card">
          <p className="analysis-answer">A análise compara os dois bairros. Carregue os dados de Beiru / Tancredo Neves e de Pernambués para ver as respostas.</p>
        </article>
      </section>
    );
  }
  const pair: [Territory, Territory] = [ordered[0], ordered[1]];
  const [a, b] = pair;

  const get = (key: string, territory: Territory) => latest[`${key}|${territory.id}`];
  const val = (key: string, territory: Territory) => {
    const observation = get(key, territory);
    return observation ? formatObservationValue(observation.value, observation.unit) : "—";
  };
  const higher = (key: string): Comparison | null => {
    const first = get(key, a);
    const second = get(key, b);
    if (!first || !second) return null;
    return first.value >= second.value
      ? { top: a, low: b, topObs: first, lowObs: second, diff: first.value - second.value }
      : { top: b, low: a, topObs: second, lowObs: first, diff: second.value - first.value };
  };
  const pp = (value: number) => `${formatNumber(value, 1)} pontos percentuais`;
  const people = (territory: Territory) => {
    const observation = get("average_residents_per_dwelling", territory);
    return observation ? formatNumber(observation.value, 2) : "—";
  };
  const both = (key: string, test: (value: number) => boolean) => {
    const first = get(key, a);
    const second = get(key, b);
    return Boolean(first && second && test(first.value) && test(second.value));
  };
  const states = (key: string) =>
    observations.filter((item) => item.indicatorKey === key && item.geographicScale === "state").sort((left, right) => left.year - right.year);
  const municipal = (key: string) =>
    observations.filter((item) => item.indicatorKey === key && item.geographicScale === "municipality").sort((left, right) => left.year - right.year);
  const ev = (rows: string[]) => <Evidence rows={rows} pair={pair} get={get} />;
  const go = (label: string, target: Target) => (
    <button type="button" className="analysis-link" onClick={() => onNavigate(target)}>{label} <ArrowUpRight size={13} /></button>
  );

  const population = higher("population_resident");
  const area = higher("territory_area_km2");
  const density = higher("population_density");
  const children = higher("child_population_share");
  const elderly = higher("elderly_population_share");

  const medianA = get("responsible_income_median", a);
  const medianB = get("responsible_income_median", b);
  const meanA = get("responsible_income_mean", a);
  const meanB = get("responsible_income_mean", b);
  const meanTop = higher("responsible_income_mean");
  const ratioA = get("median_income_minimum_wage_ratio", a);
  const meanOverMedian = (mean?: Observation, median?: Observation) =>
    mean && median && median.value > 0 ? (mean.value / median.value - 1) * 100 : null;
  const gapA = meanOverMedian(meanA, medianA);
  const gapB = meanOverMedian(meanB, medianB);

  const sewage = higher("sewage_inadequate_share");
  const publicWaste = higher("waste_disposal_public_space_share");
  const container = higher("waste_collection_container_share");
  const door = higher("waste_collection_at_door_share");

  const urbanKeys: { key: string; label: string }[] = [
    { key: "street_lighting_share", label: "iluminação pública" },
    { key: "paved_street_share", label: "via pavimentada" },
    { key: "storm_drain_share", label: "bueiro ou boca de lobo" },
    { key: "sidewalk_share", label: "calçada" },
    { key: "no_trees_share", label: "faces sem nenhuma árvore" },
  ];
  const urbanGaps = urbanKeys
    .map((item) => ({ ...item, comparison: higher(item.key) }))
    .filter((item): item is { key: string; label: string; comparison: Comparison } => item.comparison !== null)
    .sort((left, right) => right.comparison.diff - left.comparison.diff);
  const drain = higher("storm_drain_share");
  const trees = higher("no_trees_share");

  const consumers = states("residential_consumers");
  const tariff = states("social_tariff_consumers_share");
  const energy = states("residential_energy_consumption");
  const perConsumer = states("residential_consumption_per_consumer");
  const ivs = municipal("ivs");
  const lastOf = (list: Observation[]) => list[list.length - 1];
  const firstOf = (list: Observation[]) => list[0];
  const change = (list: Observation[]) =>
    list.length > 1 && firstOf(list).value > 0 ? (lastOf(list).value / firstOf(list).value - 1) * 100 : null;

  return (
    <section className="dimension-page analysis-page">
      <div className="dimension-intro panel">
        <div className="dimension-intro-icon">?</div>
        <div>
          <span className="section-kicker">DESAFIO ANALÍTICO</span>
          <h2>Análise territorial: as 8 perguntas</h2>
          <p>Cada resposta usa os valores do banco, mostra fonte e classificação e termina com o limite da leitura. Dados da Bahia e de Salvador aparecem só como contexto.</p>
        </div>
      </div>

      <nav className="panel analysis-index" aria-label="Perguntas">
        {questions.map((question, index) => (
          <button
            key={question}
            type="button"
            onClick={() => document.getElementById(`pergunta-${index + 1}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
          >
            <span>{index + 1}</span>{question.replace(/\?$/, "")}
          </button>
        ))}
      </nav>

      <Question
        number={1}
        evidence={ev(["population_resident", "occupied_private_dwellings", "average_residents_per_dwelling", "territory_area_km2", "population_density", "female_population_share", "child_population_share", "elderly_population_share"])}
        limit="O Censo 2022 dá um retrato de um único ano. Beiru e Tancredo Neves formam um só bairro na malha do IBGE, então não dá para separá-los."
      >
        {population && <p><strong>{population.top.name}</strong> é o mais populoso: {formatObservationValue(population.topObs.value, population.topObs.unit)} contra {formatObservationValue(population.lowObs.value, population.lowObs.unit)}.</p>}
        {area && density && (
          <p>
            <strong>{area.top.name}</strong> tem a maior área ({formatObservationValue(area.topObs.value, area.topObs.unit)} contra {formatObservationValue(area.lowObs.value, area.lowObs.unit)}), e <strong>{density.top.name}</strong> é o mais denso ({formatObservationValue(density.topObs.value, density.topObs.unit)} contra {formatObservationValue(density.lowObs.value, density.lowObs.unit)}).
          </p>
        )}
        {children && (
          <p>
            {children.diff >= 1
              ? <>A proporção de crianças de 0 a 14 anos é maior em <strong>{children.top.name}</strong> ({formatObservationValue(children.topObs.value, "%")} contra {formatObservationValue(children.lowObs.value, "%")})</>
              : <>A proporção de crianças de 0 a 14 anos é parecida nos dois bairros ({val("child_population_share", a)} e {val("child_population_share", b)})</>}
            {elderly && (elderly.diff >= 0.5
              ? <>; a de pessoas com 60 anos ou mais é maior em <strong>{elderly.top.name}</strong> ({formatObservationValue(elderly.topObs.value, "%")} contra {formatObservationValue(elderly.lowObs.value, "%")}).</>
              : <>; a de pessoas com 60 anos ou mais é praticamente a mesma ({val("elderly_population_share", a)} e {val("elderly_population_share", b)}).</>)}
          </p>
        )}
        {both("female_population_share", (value) => value > 50) && <p>As mulheres são a maioria nos dois bairros ({val("female_population_share", a)} e {val("female_population_share", b)}).</p>}
        <div className="analysis-links">{go("Ver demografia", "demografica")}{go("Ver comparativo", "comparativo")}</div>
      </Question>

      <Question
        number={2}
        evidence={ev(["responsible_income_mean", "responsible_income_median", "median_income_minimum_wage_ratio"])}
        limit="O Censo por bairro traz média e mediana, mas não faixas de renda. A concentração de baixa renda só pode ser lida pelo proxy mediana ÷ salário mínimo. O rendimento é do responsável pelo domicílio, não renda per capita."
      >
        {medianA && medianB && (
          medianA.value === medianB.value
            ? <p>A mediana do rendimento do responsável é a <strong>mesma nos dois bairros</strong>: {formatObservationValue(medianA.value, medianA.unit)}{ratioA ? `, o equivalente a ${formatNumber(ratioA.value, 2)} salário mínimo de 2022` : ""}. Ou seja, metade dos responsáveis recebe até esse valor.</p>
            : <p>A mediana do rendimento do responsável é {formatObservationValue(medianA.value, medianA.unit)} em {a.name} e {formatObservationValue(medianB.value, medianB.unit)} em {b.name}.</p>
        )}
        {meanTop && <p><strong>{meanTop.top.name}</strong> tem o maior rendimento médio ({formatObservationValue(meanTop.topObs.value, meanTop.topObs.unit)} contra {formatObservationValue(meanTop.lowObs.value, meanTop.lowObs.unit)}).</p>}
        {gapA !== null && gapB !== null && gapA > 0 && gapB > 0 && (
          <p>Nos dois bairros a média fica acima da mediana ({formatNumber(gapA, 0)}% em {a.name} e {formatNumber(gapB, 0)}% em {b.name}). Isso indica que poucos rendimentos altos puxam a média, e que o valor típico é menor que ela.</p>
        )}
        <div className="analysis-links">{go("Ver renda", "economica")}{go("Ver comparativo", "comparativo")}</div>
      </Question>

      <Question
        number={3}
        evidence={ev(["water_supply_network_share", "piped_water_inside_dwelling_share", "sewage_network_share", "sewage_inadequate_share", "waste_collection_share", "waste_collection_at_door_share", "waste_collection_container_share", "waste_disposal_public_space_share"])}
        limit="Os percentuais são sobre moradores em domicílios particulares permanentes ocupados. Cobertura de rede não mede a regularidade do serviço."
      >
        <p>
          {both("water_supply_network_share", (value) => value >= 95) && both("sewage_network_share", (value) => value >= 95)
            ? <>Água pela rede geral ({val("water_supply_network_share", a)} e {val("water_supply_network_share", b)}) e esgoto por rede ou pluvial ({val("sewage_network_share", a)} e {val("sewage_network_share", b)}) têm cobertura quase universal nos dois bairros. A vulnerabilidade habitacional está nos detalhes.</>
            : <>Água pela rede geral ({val("water_supply_network_share", a)} e {val("water_supply_network_share", b)}) e esgoto por rede ou pluvial ({val("sewage_network_share", a)} e {val("sewage_network_share", b)}) ainda deixam lacunas.</>}
        </p>
        {sewage && <p>Esgoto em solução inadequada (fossa rudimentar, vala, rio, lago ou mar) é maior em <strong>{sewage.top.name}</strong> ({formatObservationValue(sewage.topObs.value, "%")} contra {formatObservationValue(sewage.lowObs.value, "%")}).</p>}
        {publicWaste && <p>Lixo jogado em terreno baldio, encosta ou área pública é maior em <strong>{publicWaste.top.name}</strong> ({formatObservationValue(publicWaste.topObs.value, "%")} contra {formatObservationValue(publicWaste.lowObs.value, "%")}).</p>}
        {container && door && (
          <p>
            A coleta em caçamba pesa mais em <strong>{container.top.name}</strong> ({formatObservationValue(container.topObs.value, "%")} contra {formatObservationValue(container.lowObs.value, "%")}), enquanto a coleta porta a porta é maior em <strong>{door.top.name}</strong> ({formatObservationValue(door.topObs.value, "%")} contra {formatObservationValue(door.lowObs.value, "%")}). Depender de caçamba pode indicar ruas onde o caminhão não chega.
          </p>
        )}
        <div className="analysis-links">{go("Ver habitação", "habitacional")}{go("Ver mapa", "mapa")}</div>
      </Question>

      <Question
        number={4}
        evidence={ev(["street_lighting_share", "paved_street_share", "storm_drain_share", "sidewalk_share", "no_trees_share"])}
        limit="São dados da pesquisa urbanística do entorno do Censo 2022: descrevem a face do quarteirão observada, não a qualidade nem a manutenção do serviço."
      >
        {urbanGaps.length >= 2 && (
          <p>
            As maiores diferenças estão em <strong>{urbanGaps[0].label}</strong> ({a.name} {val(urbanGaps[0].key, a)}, {b.name} {val(urbanGaps[0].key, b)}) e em <strong>{urbanGaps[1].label}</strong> ({a.name} {val(urbanGaps[1].key, a)}, {b.name} {val(urbanGaps[1].key, b)}), com diferenças de {pp(urbanGaps[0].comparison.diff)} e {pp(urbanGaps[1].comparison.diff)}.
          </p>
        )}
        {trees && <p>Faces sem nenhuma árvore são mais comuns em <strong>{trees.top.name}</strong> ({formatObservationValue(trees.topObs.value, "%")} contra {formatObservationValue(trees.lowObs.value, "%")}).</p>}
        {drain && <p>Bueiro ou boca de lobo existe em mais faces de <strong>{drain.top.name}</strong> ({formatObservationValue(drain.topObs.value, "%")} contra {formatObservationValue(drain.lowObs.value, "%")}).</p>}
        {both("street_lighting_share", (value) => value >= 95) && both("paved_street_share", (value) => value >= 95) && (
          <p>Iluminação pública e pavimentação são altas nos dois bairros (acima de 95%), por isso não os diferenciam.</p>
        )}
        {both("sidewalk_share", (value) => value < 50) && <p>Calçada existe em menos da metade das faces nos dois bairros ({val("sidewalk_share", a)} e {val("sidewalk_share", b)}).</p>}
        <div className="analysis-links">{go("Ver infraestrutura", "urbana")}{go("Ver mapa", "mapa")}</div>
      </Question>

      <Question
        number={5}
        evidence={ev(["responsible_income_median", "median_income_minimum_wage_ratio", "average_residents_per_dwelling", "population_density", "no_trees_share", "street_lighting_share"])}
        limit="Baixa renda não comprova pobreza energética de uma família, e iluminação pública não mede a continuidade nem a qualidade do fornecimento residencial. Nenhum indicador usado mede energia no nível do bairro."
      >
        <p>Nenhum indicador por bairro mede vulnerabilidade energética diretamente. Estes permitem discuti-la como <strong>indício</strong>:</p>
        <ul className="analysis-list">
          <li><strong>Restrição econômica:</strong> a mediana de rendimento do responsável é {val("responsible_income_median", a)} em {a.name} e {val("responsible_income_median", b)} em {b.name}, perto do salário mínimo. Renda baixa pode limitar o uso de serviços energéticos.</li>
          <li><strong>Pressão de uso:</strong> a densidade é de {val("population_density", a)} e {val("population_density", b)}, com {people(a)} e {people(b)} pessoas por domicílio. Mais gente por casa pode elevar o consumo e o calor interno.</li>
          <li><strong>Conforto térmico urbano:</strong> faces sem nenhuma árvore somam {val("no_trees_share", a)} em {a.name} e {val("no_trees_share", b)} em {b.name}. Pouca sombra pode agravar o calor.</li>
          <li><strong>Infraestrutura:</strong> a iluminação pública cobre {val("street_lighting_share", a)} e {val("street_lighting_share", b)} das faces, o que descreve a rua e não o fornecimento dentro das casas.</li>
          {tariff.length > 0 && <li><strong>Contexto estadual:</strong> {formatObservationValue(lastOf(tariff).value, "%")} dos consumidores residenciais da Bahia estavam na tarifa social em {lastOf(tariff).year}. É um dado do estado e não vale para os bairros.</li>}
        </ul>
        <div className="analysis-links">{go("Ver energia", "energetica")}{go("Ver comparativo", "comparativo")}</div>
      </Question>

      <Question
        number={6}
        limit="São dados da classe residencial da Bahia (EPE) e do município de Salvador (IPEA, Censos 2000 e 2010). Eles não foram atribuídos a nenhum bairro. A tarifa social tem saltos em 2012, 2015 e 2020 que parecem mudanças de critério, não tendência."
      >
        {consumers.length > 0 && energy.length > 0 && perConsumer.length > 0 && (
          <p>
            Na Bahia, em {lastOf(consumers).year}, havia {formatObservationValue(lastOf(consumers).value, lastOf(consumers).unit)} residenciais, com consumo de {formatObservationValue(lastOf(energy).value, lastOf(energy).unit)} e média de {formatObservationValue(lastOf(perConsumer).value, lastOf(perConsumer).unit)} por consumidor.
            {tariff.length > 0 && <> A tarifa social alcançava {formatObservationValue(lastOf(tariff).value, "%")} dos consumidores.</>}
          </p>
        )}
        {change(consumers) !== null && perConsumer.length > 1 && (
          <p>
            Desde {firstOf(consumers).year}, o número de consumidores residenciais cresceu {formatNumber(change(consumers)!, 0)}%, e o consumo médio por consumidor foi de {formatObservationValue(firstOf(perConsumer).value, firstOf(perConsumer).unit)} para {formatObservationValue(lastOf(perConsumer).value, lastOf(perConsumer).unit)}.
          </p>
        )}
        {ivs.length > 1 && (
          <p>
            No município, o IVS (índice de 0 a 1, em que valores menores indicam menor vulnerabilidade) passou de {formatNumber(firstOf(ivs).value, 3)} em {firstOf(ivs).year} para {formatNumber(lastOf(ivs).value, 3)} em {lastOf(ivs).year}, {lastOf(ivs).value < firstOf(ivs).value ? "uma redução" : "um aumento"} da vulnerabilidade média de Salvador.
          </p>
        )}
        <p>O contexto estadual ajuda a ver a escala do mercado de energia, mas não diz quanto consome nem quanto paga uma família de Beiru ou de Pernambués.</p>
        <div className="analysis-charts">
          <MiniLine title="Consumo médio por consumidor residencial (kWh/mês), Bahia" data={perConsumer} color="#147d69" />
          <MiniLine title="Consumidores residenciais com tarifa social (%), Bahia" data={tariff} color="#e7a653" />
        </div>
        <div className="analysis-links">{go("Ver energia", "energetica")}</div>
      </Question>

      <Question number={7} limit="Estas são lacunas das fontes públicas usadas. Preencher parte delas depende de dados de distribuidoras e de pesquisas domiciliares.">
        <p>Para medir vulnerabilidade energética de uma família diretamente, seriam necessárias estas informações, que não existem por bairro nas fontes usadas:</p>
        <ul className="analysis-list">
          {missingData.map(([title, reason]) => <li key={title}><strong>{title}.</strong> {reason}</li>)}
        </ul>
      </Question>

      <Question
        number={8}
        limit="São sugestões para discussão, ordenadas pela força da evidência disponível. Não são recomendação técnica: cada uma exige validar a situação em campo e ouvir os moradores."
      >
        <ol className="analysis-list analysis-steps">
          <li>
            <strong>Levantar dados de energia por bairro antes de agir sobre a conta de luz.</strong> Nenhuma fonte usada mede consumo, acesso ou qualidade do fornecimento nos bairros (pergunta 7). Sem isso, ações de tarifa ou eficiência ficariam sem base.
          </li>
          {trees && drain && (
            <li>
              <strong>Arborização e drenagem do entorno.</strong> {trees.top.name} tem mais faces sem nenhuma árvore ({formatObservationValue(trees.topObs.value, "%")} contra {formatObservationValue(trees.lowObs.value, "%")}), e {drain.low.id === trees.top.id ? "também" : drain.low.name} tem menos faces com bueiro ({formatObservationValue(drain.lowObs.value, "%")} contra {formatObservationValue(drain.topObs.value, "%")}). Sombra ajuda no conforto térmico; o dado de drenagem não indica risco de alagamento por si só.
            </li>
          )}
          {publicWaste && container && (
            <li>
              <strong>Coleta de resíduos.</strong> {publicWaste.top.name} tem mais lixo em área pública ({formatObservationValue(publicWaste.topObs.value, "%")} contra {formatObservationValue(publicWaste.lowObs.value, "%")}), e {container.top.name} depende mais de caçamba ({formatObservationValue(container.topObs.value, "%")} contra {formatObservationValue(container.lowObs.value, "%")}). Vale ampliar o alcance da coleta onde o caminhão não chega.
            </li>
          )}
          {sewage && (
            <li>
              <strong>Esgotamento residual.</strong> A cobertura de rede é alta, mas {sewage.top.name} ainda tem {formatObservationValue(sewage.topObs.value, "%")} dos moradores em solução inadequada, contra {formatObservationValue(sewage.lowObs.value, "%")}. É um problema pequeno e localizável.
            </li>
          )}
          {both("sidewalk_share", (value) => value < 50) && (
            <li>
              <strong>Calçadas.</strong> Elas existem em {val("sidewalk_share", a)} e {val("sidewalk_share", b)} das faces. É a lacuna de infraestrutura mais parecida nos dois bairros.
            </li>
          )}
          {medianA && medianB && (
            <li>
              <strong>Apoio a famílias de baixa renda.</strong> A mediana de rendimento é {val("responsible_income_median", a)} em {a.name} e {val("responsible_income_median", b)} em {b.name}. Uma busca ativa por famílias que tenham direito à tarifa social seria um passo, depois de confirmar quantas já estão no programa.
            </li>
          )}
        </ol>
        <div className="analysis-links">{go("Ver mapa", "mapa")}{go("Ver comparativo", "comparativo")}</div>
      </Question>

      <article className="panel analysis-card analysis-summary">
        <header className="analysis-card-head">
          <span className="analysis-number">✓</span>
          <div>
            <span className="section-kicker">CONCLUSÃO</span>
            <h2>O que os dados sustentam e o que não sustentam</h2>
          </div>
        </header>
        <div className="analysis-answer">
          <p>Nos dados atuais, os dois bairros têm cobertura quase universal de água e esgoto e a mesma mediana de rendimento. As diferenças aparecem no adensamento, na arborização, na drenagem e na forma de coleta de resíduos, e são de poucos pontos percentuais.</p>
          <p>Os dados oficiais usados permitem apontar <strong>indícios</strong> de vulnerabilidade social e urbana, mas <strong>não medem</strong> vulnerabilidade energética familiar. Essa lacuna é o principal resultado da análise e está detalhada na pergunta 7.</p>
          <p>O IEVS exploratório (desafio adicional) não foi calculado nesta versão.</p>
        </div>
      </article>
    </section>
  );
}
