-- Alinhamento do banco ao catálogo de indicadores (docs/catalogo_indicadores.md).
--
-- O que faz:
--   1. indicators: classification (observed/derived/proxy), geographic_scale,
--      availability e catalog_code.
--   2. dimension passa a aceitar 'socioenergetica'.
--   3. Trigger que impede registrar uma observação em território de escala
--      diferente da escala do indicador (dado estadual nunca vira dado de bairro).
--   4. Alinha os indicadores existentes ao catálogo e cadastra os que faltam.
--   5. Corrige datas e escopo das fontes.
--   6. dashboard_observations ganha colunas no final (as atuais não mudam).
--
-- É idempotente: pode ser executada mais de uma vez.
-- Única remoção: indicadores genéricos substituídos pelos do catálogo, apenas
-- quando não têm nenhuma observação (seção 5).
-- Observação: is_derived é mantido por compatibilidade com o ETL e o frontend.
-- A referência passa a ser classification; alinhar is_derived no ETL quando ele
-- for estendido.

-- 1. Novas colunas em indicators ------------------------------------------------

alter table public.indicators
  add column if not exists classification text,
  add column if not exists geographic_scale text not null default 'neighborhood',
  add column if not exists availability text not null default 'pending',
  add column if not exists catalog_code text;

alter table public.indicators drop constraint if exists indicators_classification_check;
alter table public.indicators
  add constraint indicators_classification_check
  check (classification in ('observed', 'derived', 'proxy'));

alter table public.indicators drop constraint if exists indicators_geographic_scale_check;
alter table public.indicators
  add constraint indicators_geographic_scale_check
  check (geographic_scale in ('neighborhood', 'municipality', 'state'));

alter table public.indicators drop constraint if exists indicators_availability_check;
alter table public.indicators
  add constraint indicators_availability_check
  check (availability in ('available', 'pending', 'unavailable'));

create unique index if not exists indicators_catalog_code_key
  on public.indicators (catalog_code)
  where catalog_code is not null;

-- Quando a classificação não é informada (por exemplo, pelo ETL atual), deriva-a
-- de is_derived.
create or replace function public.set_indicator_classification()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.classification is null then
    new.classification := case when new.is_derived then 'derived' else 'observed' end;
  end if;
  return new;
end;
$$;

drop trigger if exists indicators_set_classification on public.indicators;
create trigger indicators_set_classification
  before insert or update on public.indicators
  for each row execute function public.set_indicator_classification();

update public.indicators
set classification = case when is_derived then 'derived' else 'observed' end
where classification is null;

alter table public.indicators alter column classification set not null;

-- 2. Dimensão socioenergética ----------------------------------------------------

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.indicators'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%dimension%'
  loop
    execute format('alter table public.indicators drop constraint %I', c.conname);
  end loop;
end
$$;

alter table public.indicators
  add constraint indicators_dimension_check
  check (
    dimension in (
      'demografica', 'economica', 'social', 'habitacional', 'urbana',
      'energetica', 'socioenergetica'
    )
  );

-- 3. Escala do indicador x tipo de território -------------------------------------

create or replace function public.enforce_observation_scale()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  territory_scale text;
  indicator_scale text;
  indicator_name text;
begin
  select territory_type into territory_scale
  from public.territories where id = new.territory_id;

  select geographic_scale, indicator_key into indicator_scale, indicator_name
  from public.indicators where id = new.indicator_id;

  if territory_scale is distinct from indicator_scale then
    raise exception
      'Indicador % tem escala % e não pode ser registrado para território do tipo %',
      indicator_name, indicator_scale, territory_scale;
  end if;

  return new;
end;
$$;

drop trigger if exists observations_enforce_scale on public.observations;
create trigger observations_enforce_scale
  before insert or update of territory_id, indicator_id on public.observations
  for each row execute function public.enforce_observation_scale();

-- 4. Indicadores -----------------------------------------------------------------

-- 4.1 Indicadores genéricos substituídos pelos do catálogo (só se não tiverem dados).
delete from public.indicators i
where i.indicator_key in (
    'household_income', 'schooling', 'water_supply', 'sewage',
    'waste_collection', 'street_lighting', 'paving', 'tree_cover'
  )
  and not exists (select 1 from public.observations o where o.indicator_id = i.id);

-- 4.2 Indicadores já existentes: código do catálogo, classe e escala.
update public.indicators i
set catalog_code = v.code,
    classification = v.classification,
    geographic_scale = v.scale
from (
  values
    ('population_resident',               'D1',  'observed', 'neighborhood'),
    ('occupied_private_dwellings',        'D2',  'observed', 'neighborhood'),
    ('residents_in_occupied_dwellings',   'D3',  'observed', 'neighborhood'),
    ('average_residents_per_dwelling',    'D4',  'derived',  'neighborhood'),
    ('population_density',               'D6',  'derived',  'neighborhood'),
    ('water_supply_network_share',        'H1',  'derived',  'neighborhood'),
    ('piped_water_inside_dwelling_share', 'H2',  'derived',  'neighborhood'),
    ('waste_collection_at_door_share',    'H3',  'derived',  'neighborhood'),
    ('waste_collection_container_share',  'H4',  'derived',  'neighborhood'),
    ('waste_collection_share',            'H5',  'derived',  'neighborhood'),
    ('waste_disposal_public_space_share', 'H6',  'derived',  'neighborhood'),
    ('residential_energy_consumption',    'EN3', 'observed', 'state'),
    ('ivs',                               'IV1', 'observed', 'municipality')
) as v(key, code, classification, scale)
where i.indicator_key = v.key;

update public.indicators
set methodology = 'EPE, Anuário Estatístico de Energia Elétrica 2025: classe Residencial, UF BA, soma dos 12 meses do ano. Escala estadual, sem equivalente por bairro. Unidade MWh deduzida do valor; confirmar no dicionário da EPE.'
where indicator_key = 'residential_energy_consumption';

update public.indicators
set methodology = 'IPEA, Atlas da Vulnerabilidade Social, aba Município: Salvador (2927408), linha Total, Censos 2000 e 2010. O IPEA ainda não publicou o IVS com o Censo 2022. Não há IVS por bairro, porque a UDH não coincide com o bairro do IBGE.'
where indicator_key = 'ivs';

update public.indicators
set availability = 'unavailable',
    methodology = 'Sem fonte por bairro: os agregados do Censo 2022 por bairro não trazem acesso à eletricidade e a EPE publica só a escala estadual. Registrar como limitação.'
where indicator_key = 'electricity_access';

-- 4.3 Indicadores novos do catálogo.
insert into public.indicators (
  indicator_key, name, description, unit, dimension, methodology,
  is_derived, classification, geographic_scale, catalog_code
)
values
  ('territory_area_km2', 'Área territorial',
   'Área do bairro segundo a malha oficial do IBGE.', 'km²', 'demografica',
   'Campo AREA_KM2 do arquivo básico por bairro do Censo 2022.',
   false, 'observed', 'neighborhood', 'D5'),
  ('population_by_sex_age', 'População por sexo e faixa etária',
   'Moradores por sexo e faixa etária.', 'pessoas', 'demografica',
   'Arquivo de demografia por bairro do Censo 2022, variáveis V01007 em diante. Valores ainda não calculados.',
   false, 'observed', 'neighborhood', 'D7'),
  ('responsible_income_mean', 'Rendimento médio do responsável pelo domicílio',
   'Rendimento nominal médio mensal das pessoas responsáveis com rendimento.', 'R$', 'economica',
   'Variável V06004 do arquivo de rendimento do responsável, Censo 2022. Considera apenas responsáveis com rendimento; não é renda per capita.',
   false, 'observed', 'neighborhood', 'E1'),
  ('responsible_income_median', 'Rendimento mediano do responsável pelo domicílio',
   'Rendimento nominal mediano mensal das pessoas responsáveis com rendimento.', 'R$', 'economica',
   'Variável V06006 do arquivo de rendimento do responsável, Censo 2022.',
   false, 'observed', 'neighborhood', 'E2'),
  ('median_income_minimum_wage_ratio', 'Mediana do rendimento em salários mínimos',
   'Rendimento mediano do responsável dividido pelo salário mínimo de 2022 (R$ 1.212).', 'razão', 'economica',
   'Proxy de concentração de baixa renda: V06006 / 1.212. O IBGE não publica faixas de renda por bairro. Baixa renda não comprova pobreza energética de uma família.',
   true, 'proxy', 'neighborhood', 'E3'),
  ('literacy_by_age_group', 'Alfabetização por faixa etária',
   'Pessoas alfabetizadas por faixa etária.', 'pessoas', 'social',
   'Arquivo de alfabetização por bairro do Censo 2022, variáveis V00644 em diante. Taxa a calcular; denominador a confirmar.',
   false, 'observed', 'neighborhood', 'S1'),
  ('sewage_network_share', 'Esgoto por rede geral ou pluvial',
   'Percentual de moradores em domicílios ocupados com esgoto ligado à rede geral ou pluvial.', '%', 'habitacional',
   'V00580 / soma de V00580 a V00587 (moradores por destino do esgoto), Censo 2022.',
   true, 'derived', 'neighborhood', 'H7'),
  ('sewage_inadequate_share', 'Esgoto em fossa rudimentar, vala ou corpo d''água',
   'Percentual de moradores com esgoto em fossa rudimentar ou buraco, vala, rio, lago, córrego ou mar.', '%', 'habitacional',
   '(V00583 + V00584 + V00585) / soma de V00580 a V00587, Censo 2022. A classificação de inadequação é da equipe; o IBGE não a publica.',
   true, 'derived', 'neighborhood', 'H8'),
  ('street_lighting_share', 'Iluminação pública no entorno',
   'Percentual de moradores em faces de quadra com iluminação pública.', '%', 'urbana',
   'V05212 / (V05212 + V05213), arquivo de entorno por moradores, Censo 2022. Exclui "não declarado". Observação direta; não mede continuidade nem qualidade do fornecimento residencial.',
   true, 'derived', 'neighborhood', 'U1'),
  ('paved_street_share', 'Via pavimentada no entorno',
   'Percentual de moradores em faces de quadra com via pavimentada.', '%', 'urbana',
   'V05206 / (V05206 + V05207), arquivo de entorno por moradores, Censo 2022. Exclui "não declarado".',
   true, 'derived', 'neighborhood', 'U2'),
  ('storm_drain_share', 'Bueiro ou boca de lobo no entorno',
   'Percentual de moradores em faces de quadra com bueiro ou boca de lobo.', '%', 'urbana',
   'V05209 / (V05209 + V05210), arquivo de entorno por moradores, Censo 2022. Exclui "não declarado".',
   true, 'derived', 'neighborhood', 'U3'),
  ('sidewalk_share', 'Calçada no entorno',
   'Percentual de moradores em faces de quadra com calçada.', '%', 'urbana',
   'V05221 / (V05221 + V05222), arquivo de entorno por moradores, Censo 2022. Exclui "não declarado".',
   true, 'derived', 'neighborhood', 'U4'),
  ('no_trees_share', 'Face de quadra sem árvores',
   'Percentual de moradores em faces de quadra sem nenhuma árvore.', '%', 'urbana',
   'V05230 / soma de V05230 a V05233, arquivo de entorno por moradores, Censo 2022. Exclui "não declarado".',
   true, 'derived', 'neighborhood', 'U5'),
  ('residential_consumers', 'Consumidores residenciais de energia (Bahia)',
   'Unidades consumidoras da classe residencial na Bahia, em dezembro.', 'consumidores', 'energetica',
   'EPE, Anuário Estatístico de Energia Elétrica 2025: classe Residencial, UF BA, soma das faixas em dezembro de cada ano. Escala estadual.',
   false, 'observed', 'state', 'EN1'),
  ('social_tariff_consumers_share', 'Consumidores residenciais com tarifa social (Bahia)',
   'Participação da subclasse Baixa Renda no total de consumidores residenciais da Bahia.', '%', 'energetica',
   'Consumidores Baixa Renda / total residencial em dezembro (EPE). Há saltos em 2012, 2015 e 2020 que parecem mudanças de critério; não interpretar como tendência. Escala estadual.',
   true, 'derived', 'state', 'EN2'),
  ('residential_consumption_per_consumer', 'Consumo residencial médio por consumidor (Bahia)',
   'Consumo médio mensal por consumidor residencial na Bahia.', 'kWh/mês', 'energetica',
   'Consumo anual em MWh x 1.000 / consumidores em dezembro / 12 (EPE). Escala estadual.',
   true, 'derived', 'state', 'EN4'),
  ('ivs_urban_infrastructure', 'IVS Infraestrutura Urbana',
   'Subíndice de infraestrutura urbana do IVS de Salvador.', 'índice', 'social',
   'IPEA, Atlas da Vulnerabilidade Social, aba Município: Salvador, linha Total, Censos 2000 e 2010.',
   false, 'observed', 'municipality', 'IV2'),
  ('ivs_human_capital', 'IVS Capital Humano',
   'Subíndice de capital humano do IVS de Salvador.', 'índice', 'social',
   'IPEA, Atlas da Vulnerabilidade Social, aba Município: Salvador, linha Total, Censos 2000 e 2010.',
   false, 'observed', 'municipality', 'IV3'),
  ('ivs_income_work', 'IVS Renda e Trabalho',
   'Subíndice de renda e trabalho do IVS de Salvador.', 'índice', 'social',
   'IPEA, Atlas da Vulnerabilidade Social, aba Município: Salvador, linha Total, Censos 2000 e 2010.',
   false, 'observed', 'municipality', 'IV4')
on conflict (indicator_key) do update
set name = excluded.name,
    description = excluded.description,
    unit = excluded.unit,
    dimension = excluded.dimension,
    methodology = excluded.methodology,
    is_derived = excluded.is_derived,
    classification = excluded.classification,
    geographic_scale = excluded.geographic_scale,
    catalog_code = excluded.catalog_code;

-- 4.4 Disponibilidade: 'available' quando já há observação registrada.
update public.indicators i
set availability = 'available'
where i.availability <> 'unavailable'
  and exists (select 1 from public.observations o where o.indicator_id = i.id);

-- 5. Fontes ----------------------------------------------------------------------

update public.sources
set accessed_at = date '2026-12-02'
where source_slug in ('ibge-censo-2022', 'ipea-atlas-ivs', 'epe-anuario');

update public.sources
set data_level = 'municipality',
    source_url = 'https://ivs.ipea.gov.br/#/repositorio'
where source_slug = 'ipea-atlas-ivs';

update public.sources
set source_url = 'https://www.epe.gov.br/pt/publicacoes-dados-abertos/dados-abertos/dados-do-anuario-estatistico-de-energia-eletrica'
where source_slug = 'epe-anuario';

-- 6. View do dashboard (colunas novas no final) ----------------------------------

create or replace view public.dashboard_observations
with (security_invoker = true)
as
select
  o.id as observation_id,
  o.year,
  o.value,
  o.notes,
  t.id as territory_id,
  t.name as territory_name,
  t.code_ibge as territory_code,
  t.territory_type,
  t.area_km2,
  t.latitude,
  t.longitude,
  i.id as indicator_id,
  i.indicator_key,
  i.name as indicator_name,
  i.description as indicator_description,
  i.unit,
  i.dimension,
  i.methodology,
  s.id as source_id,
  s.name as source_name,
  s.source_slug,
  s.institution as source_institution,
  s.source_url,
  s.data_level as source_data_level,
  i.classification,
  i.catalog_code,
  i.geographic_scale
from public.observations o
join public.territories t on t.id = o.territory_id
join public.indicators i on i.id = o.indicator_id
join public.sources s on s.id = o.source_id;

grant select on public.dashboard_observations to anon, authenticated;
