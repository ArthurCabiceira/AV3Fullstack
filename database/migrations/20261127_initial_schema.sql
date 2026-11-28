create extension if not exists pgcrypto;

create table if not exists public.territories (
  id uuid primary key default gen_random_uuid(),
  code_ibge text not null unique,
  name text not null,
  territory_type text not null check (territory_type in ('state', 'municipality', 'neighborhood')),
  parent_id uuid references public.territories (id) on delete restrict,
  area_km2 numeric(14, 7) check (area_km2 is null or area_km2 > 0),
  latitude numeric(10, 7),
  longitude numeric(10, 7),
  created_at timestamptz not null default now(),
  constraint territory_coordinates_pair check (
    (latitude is null) = (longitude is null)
    and (latitude is null or latitude between -90 and 90)
    and (longitude is null or longitude between -180 and 180)
  )
);

create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  source_slug text not null unique,
  name text not null,
  institution text not null,
  source_url text not null,
  data_level text not null check (data_level in ('neighborhood', 'municipality', 'state', 'national', 'mixed')),
  accessed_at date,
  created_at timestamptz not null default now()
);

create table if not exists public.indicators (
  id uuid primary key default gen_random_uuid(),
  indicator_key text not null unique,
  name text not null,
  description text not null,
  unit text not null,
  dimension text not null check (
    dimension in ('demografica', 'economica', 'social', 'habitacional', 'urbana', 'energetica')
  ),
  methodology text,
  is_derived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.observations (
  id uuid primary key default gen_random_uuid(),
  territory_id uuid not null references public.territories (id) on delete restrict,
  indicator_id uuid not null references public.indicators (id) on delete restrict,
  source_id uuid not null references public.sources (id) on delete restrict,
  year smallint not null check (year between 1900 and 2200),
  value numeric(20, 6) not null check (value >= 0),
  notes text,
  created_at timestamptz not null default now(),
  constraint observations_natural_key unique (territory_id, indicator_id, source_id, year)
);

create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  territory_ids uuid[] not null default '{}',
  indicator_keys text[] not null default '{}',
  year_start smallint,
  year_end smallint,
  created_at timestamptz not null default now(),
  constraint analysis_year_range check (
    year_start is null or year_end is null or year_start <= year_end
  )
);

create index if not exists observations_year_idx on public.observations (year);
create index if not exists observations_territory_year_idx on public.observations (territory_id, year);
create index if not exists observations_indicator_year_idx on public.observations (indicator_id, year);
create index if not exists territories_parent_idx on public.territories (parent_id);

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
  s.data_level as source_data_level
from public.observations o
join public.territories t on t.id = o.territory_id
join public.indicators i on i.id = o.indicator_id
join public.sources s on s.id = o.source_id;

alter table public.territories enable row level security;
alter table public.sources enable row level security;
alter table public.indicators enable row level security;
alter table public.observations enable row level security;
alter table public.analyses enable row level security;

drop policy if exists "Public can read territories" on public.territories;
create policy "Public can read territories"
  on public.territories for select to anon, authenticated using (true);

drop policy if exists "Public can read sources" on public.sources;
create policy "Public can read sources"
  on public.sources for select to anon, authenticated using (true);

drop policy if exists "Public can read indicators" on public.indicators;
create policy "Public can read indicators"
  on public.indicators for select to anon, authenticated using (true);

drop policy if exists "Public can read observations" on public.observations;
create policy "Public can read observations"
  on public.observations for select to anon, authenticated using (true);

drop policy if exists "Public can read analyses" on public.analyses;
create policy "Public can read analyses"
  on public.analyses for select to anon, authenticated using (true);

revoke all on public.territories, public.sources, public.indicators, public.observations, public.analyses from anon, authenticated;
grant select on public.territories, public.sources, public.indicators, public.observations, public.analyses to anon, authenticated;
grant select on public.dashboard_observations to anon, authenticated;
grant all on public.territories, public.sources, public.indicators, public.observations, public.analyses to service_role;

insert into public.territories (code_ibge, name, territory_type)
values ('29', 'Bahia', 'state')
on conflict (code_ibge) do update set name = excluded.name, territory_type = excluded.territory_type;

insert into public.territories (code_ibge, name, territory_type, parent_id)
select '2927408', 'Salvador', 'municipality', id
from public.territories
where code_ibge = '29'
on conflict (code_ibge) do update
set name = excluded.name, territory_type = excluded.territory_type, parent_id = excluded.parent_id;

insert into public.territories (
  code_ibge, name, territory_type, parent_id, area_km2, latitude, longitude
)
select
  seed.code_ibge,
  seed.name,
  'neighborhood',
  city.id,
  seed.area_km2,
  seed.latitude,
  seed.longitude
from public.territories city
cross join (
  values
    ('2927408018', 'Beiru / Tancredo Neves', 1.6362079::numeric, -12.9464211::numeric, -38.4466288::numeric),
    ('2927408117', 'Pernambués', 3.2073876::numeric, -12.9699369::numeric, -38.4661334::numeric)
) as seed(code_ibge, name, area_km2, latitude, longitude)
where city.code_ibge = '2927408'
on conflict (code_ibge) do update
set name = excluded.name,
    territory_type = excluded.territory_type,
    parent_id = excluded.parent_id,
    area_km2 = excluded.area_km2,
    latitude = excluded.latitude,
    longitude = excluded.longitude;

insert into public.sources (source_slug, name, institution, source_url, data_level)
values
  (
    'ibge-censo-2022',
    'Censo Demográfico 2022',
    'IBGE',
    'https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/',
    'neighborhood'
  ),
  (
    'ipea-atlas-ivs',
    'Atlas da Vulnerabilidade Social',
    'IPEA',
    'https://ivs.ipea.gov.br/',
    'mixed'
  ),
  (
    'epe-anuario',
    'Anuário Estatístico de Energia Elétrica',
    'EPE',
    'https://www.epe.gov.br/pt/publicacoes-dados-abertos/publicacoes/anuario-estatistico-de-energia-eletrica',
    'state'
  )
on conflict (source_slug) do update
set name = excluded.name,
    institution = excluded.institution,
    source_url = excluded.source_url,
    data_level = excluded.data_level;

insert into public.indicators (indicator_key, name, description, unit, dimension, methodology, is_derived)
values
  (
    'population_resident',
    'População residente',
    'Total de moradores residentes no território.',
    'pessoas',
    'demografica',
    'Valor v0001 do agregado por bairro do Censo Demográfico 2022.',
    false
  ),
  (
    'occupied_private_dwellings',
    'Domicílios particulares permanentes ocupados',
    'Total de domicílios particulares permanentes ocupados.',
    'domicílios',
    'demografica',
    'Variável V00001 da fonte IBGE indicada na planilha consolidada.',
    false
  ),
  (
    'residents_in_occupied_dwellings',
    'Moradores em domicílios ocupados',
    'Moradores em domicílios particulares permanentes ocupados.',
    'pessoas',
    'demografica',
    'Variável V00005 da fonte IBGE indicada na planilha consolidada.',
    false
  ),
  (
    'average_residents_per_dwelling',
    'Média de moradores por domicílio',
    'Moradores em domicílios ocupados divididos pelo número de domicílios.',
    'pessoas/domicílio',
    'demografica',
    'Moradores em domicílios ocupados / domicílios ocupados.',
    true
  ),
  (
    'water_supply_network_share',
    'Abastecimento pela rede geral',
    'Percentual de moradores em domicílios ocupados com abastecimento pela rede geral.',
    '%',
    'habitacional',
    'Variável V00508; percentual sobre respostas válidas da planilha.',
    false
  ),
  (
    'piped_water_inside_dwelling_share',
    'Água encanada dentro do domicílio',
    'Percentual de moradores em domicílios ocupados com água encanada dentro do domicílio.',
    '%',
    'habitacional',
    'Variável V00540; percentual sobre respostas válidas da planilha.',
    false
  ),
  (
    'waste_collection_at_door_share',
    'Lixo coletado no domicílio',
    'Percentual de moradores cujo lixo é coletado no domicílio.',
    '%',
    'habitacional',
    'Variável V00612; percentual sobre respostas válidas da planilha.',
    false
  ),
  (
    'waste_collection_container_share',
    'Lixo depositado em caçamba',
    'Percentual de moradores cujo lixo é depositado em caçamba de serviço de limpeza.',
    '%',
    'habitacional',
    'Variável V00613; percentual sobre respostas válidas da planilha.',
    false
  ),
  (
    'waste_collection_share',
    'Coleta total de resíduos',
    'Percentual de moradores com lixo coletado no domicílio ou depositado em caçamba.',
    '%',
    'habitacional',
    'Soma das variáveis V00612 e V00613 sobre respostas válidas de destino do lixo.',
    true
  ),
  (
    'waste_disposal_public_space_share',
    'Descarte em área pública',
    'Percentual de moradores cujo lixo é jogado em terreno baldio, encosta ou área pública.',
    '%',
    'habitacional',
    'Variável V00616; percentual sobre respostas válidas da planilha.',
    false
  ),
  (
    'population_density',
    'Densidade demográfica',
    'População residente dividida pela área territorial.',
    'hab/km²',
    'demografica',
    'Indicador derivado: população residente / área em km². Não é uma variável original da fonte.',
    true
  ),
  ('household_income', 'Rendimento domiciliar', 'Rendimento dos domicílios segundo a definição da fonte.', 'R$', 'economica', null, false),
  ('employment', 'Trabalho e ocupação', 'Indicadores de trabalho e ocupação conforme a fonte.', '%', 'economica', null, false),
  ('ivs', 'Índice de Vulnerabilidade Social', 'Indicador composto publicado pelo IPEA, respeitando sua escala geográfica.', 'índice', 'social', null, false),
  ('schooling', 'Escolaridade', 'Indicadores de escolaridade disponíveis para o território.', '%', 'social', null, false),
  ('water_supply', 'Abastecimento de água', 'Domicílios por forma de abastecimento de água.', '%', 'habitacional', null, false),
  ('sewage', 'Esgotamento sanitário', 'Domicílios por forma de esgotamento sanitário.', '%', 'habitacional', null, false),
  ('waste_collection', 'Coleta de resíduos', 'Domicílios atendidos por coleta de resíduos.', '%', 'habitacional', null, false),
  ('street_lighting', 'Iluminação pública', 'Característica do entorno relacionada a iluminação pública.', '%', 'urbana', null, false),
  ('paving', 'Pavimentação', 'Característica do entorno relacionada a pavimentação.', '%', 'urbana', null, false),
  ('tree_cover', 'Arborização', 'Característica do entorno relacionada a arborização.', '%', 'urbana', null, false),
  ('electricity_access', 'Acesso à eletricidade', 'Domicílios com acesso à eletricidade conforme a fonte.', '%', 'energetica', null, false),
  ('residential_energy_consumption', 'Consumo residencial de energia', 'Consumo residencial publicado para a escala geográfica da fonte.', 'MWh', 'energetica', null, false)
on conflict (indicator_key) do update
set name = excluded.name,
    description = excluded.description,
    unit = excluded.unit,
    dimension = excluded.dimension,
    methodology = excluded.methodology,
    is_derived = excluded.is_derived;
