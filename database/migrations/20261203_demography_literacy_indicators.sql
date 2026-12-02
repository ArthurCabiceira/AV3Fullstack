-- Fecha os indicadores D7 e S1 e trata o indicador genérico de trabalho.
-- Cada observação guarda um único valor; por isso a composição por sexo e idade (D7)
-- vira três percentuais (D7, D8, D9) e a alfabetização (S1) vira uma taxa de 15 anos ou mais.
-- Rode depois de 20261202_catalog_alignment.sql e antes de Etl/import_catalog.py.

begin;

-- D7: de "população por sexo e faixa etária" para a participação feminina.
update public.indicators
set indicator_key = 'female_population_share',
    name = 'Mulheres na população',
    description = 'Percentual de moradores do sexo feminino.',
    unit = '%',
    methodology = 'V01008 / (V01007 + V01008), arquivo de demografia por bairro, Censo 2022.',
    is_derived = true,
    classification = 'derived'
where catalog_code = 'D7';

insert into public.indicators (
  indicator_key, name, description, unit, dimension, methodology,
  is_derived, classification, geographic_scale, catalog_code
)
values
  ('child_population_share', 'População de 0 a 14 anos',
   'Percentual de moradores de 0 a 14 anos.', '%', 'demografica',
   '(V01031 + V01032 + V01033) / soma de V01031 a V01041, arquivo de demografia por bairro, Censo 2022.',
   true, 'derived', 'neighborhood', 'D8'),
  ('elderly_population_share', 'População de 60 anos ou mais',
   'Percentual de moradores de 60 anos ou mais.', '%', 'demografica',
   '(V01040 + V01041) / soma de V01031 a V01041, arquivo de demografia por bairro, Censo 2022.',
   true, 'derived', 'neighborhood', 'D9')
on conflict (indicator_key) do nothing;

-- S1: taxa de alfabetização de 15 anos ou mais.
update public.indicators
set indicator_key = 'literacy_rate_15_plus',
    name = 'Taxa de alfabetização de 15 anos ou mais',
    description = 'Percentual de pessoas de 15 anos ou mais que sabem ler e escrever.',
    unit = '%',
    methodology = 'V00900 / (V00900 + V00901), arquivo de alfabetização por bairro, Censo 2022. Conferido com a soma de V00748 a V00760.',
    is_derived = true,
    classification = 'derived'
where catalog_code = 'S1';

-- Trabalho e ocupação: o Censo 2022 por bairro não traz esse tema nos agregados baixados.
update public.indicators
set catalog_code = 'E4',
    name = 'Trabalho e ocupação',
    description = 'Ocupação e vínculo de trabalho dos moradores.',
    methodology = 'Sem fonte por bairro nos agregados do Censo 2022 usados no projeto. O IVS traz apenas o subíndice municipal de renda e trabalho (IV4).',
    classification = 'observed',
    availability = 'unavailable'
where indicator_key = 'employment' and catalog_code is null;

commit;
