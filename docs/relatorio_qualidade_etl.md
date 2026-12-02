# Relatório de qualidade do ETL do catálogo

Gerado por `Etl/import_catalog.py` em 02/12/2026 10:36. Grupos processados: ibge, epe, ivs.

## Resumo

- Observações calculadas: **100**.
- Indicadores distintos: **24**.
- Fonte `epe-anuario`: 60 observações.
- Fonte `ibge-censo-2022`: 32 observações.
- Fonte `ipea-atlas-ivs`: 8 observações.
- Escala validada: nenhum indicador de estado ou município foi associado a bairro.

## Verificações

| Status | Verificação | Detalhe |
|---|---|---|
| ok | Alfabetização por idade, Beiru / Tancredo Neves | Soma de V00748 a V00760 (29832) confere com V00900 (29856) em até 0,5%. |
| ok | Renda x domicílios, Beiru / Tancredo Neves | V06001 = V00001 (15454) e V06002 = V00005 (38290). |
| aviso | População, Beiru / Tancredo Neves | v0001 (básico) = 38329 e V01006 (demografia) = 38323; diferença de 6 no próprio IBGE. Usa-se v0001. |
| ok | Cobertura do esgoto, Beiru / Tancredo Neves | As respostas de esgoto somam 38260 de 38290 moradores em DPPO (99.92%). |
| ok | Cobertura do entorno, Beiru / Tancredo Neves | Moradores em setores com entorno aplicado: 37419; com iluminação declarada: 37035. |
| ok | Alfabetização por idade, Pernambués | Soma de V00748 a V00760 (42762) confere com V00900 (42803) em até 0,5%. |
| ok | Renda x domicílios, Pernambués | V06001 = V00001 (21561) e V06002 = V00005 (52552). |
| ok | População, Pernambués | v0001 = V01006 = 52564. |
| ok | Cobertura do esgoto, Pernambués | As respostas de esgoto somam 52506 de 52552 moradores em DPPO (99.91%). |
| ok | Cobertura do entorno, Pernambués | Moradores em setores com entorno aplicado: 52519; com iluminação declarada: 52082. |
| ok | Bairros-alvo | Os 2 bairros foram encontrados, com código e nome oficiais, nos 7 arquivos do IBGE. |
| ok | EPE, cobertura | Bahia/Residencial: 4338 linhas, anos 2011 a 2025. |
| aviso | EPE, células vazias | Linhas de Bahia/Residencial com consumo ou consumidores em branco, tratadas como zero: 2011 (18), 2012 (25), 2013 (53), 2014 (1). São categorias muito pequenas; os anos de 2015 em diante não têm vazios. |
| aviso | EPE, saltos na tarifa social | Variações de 8 pontos percentuais ou mais: 2011 para 2012 (26.8% para 41.4%); 2014 para 2015 (41.1% para 23.1%); 2019 para 2020 (19.5% para 28.2%). Parecem mudanças de critério. |
| ok | IVS, cobertura | Salvador, linha Total, anos 2000, 2010. |
| aviso | IVS, formatos numéricos | A planilha mistura ponto e vírgula decimal; ambos foram lidos e os valores ficam entre 0 e 1. |

## Valores calculados

| Indicador | Território | Ano | Valor | Fonte |
|---|---|---|---|---|
| `child_population_share` | Beiru / Tancredo Neves | 2022 | 18.007933 | `ibge-censo-2022` |
| `child_population_share` | Pernambués | 2022 | 15.813007 | `ibge-censo-2022` |
| `elderly_population_share` | Beiru / Tancredo Neves | 2022 | 14.986170 | `ibge-censo-2022` |
| `elderly_population_share` | Pernambués | 2022 | 15.036721 | `ibge-censo-2022` |
| `female_population_share` | Beiru / Tancredo Neves | 2022 | 54.244188 | `ibge-censo-2022` |
| `female_population_share` | Pernambués | 2022 | 53.928544 | `ibge-censo-2022` |
| `ivs` | Salvador | 2000 | 0.449000 | `ipea-atlas-ivs` |
| `ivs` | Salvador | 2010 | 0.350000 | `ipea-atlas-ivs` |
| `ivs_human_capital` | Salvador | 2000 | 0.439000 | `ipea-atlas-ivs` |
| `ivs_human_capital` | Salvador | 2010 | 0.300000 | `ipea-atlas-ivs` |
| `ivs_income_work` | Salvador | 2000 | 0.451000 | `ipea-atlas-ivs` |
| `ivs_income_work` | Salvador | 2010 | 0.324000 | `ipea-atlas-ivs` |
| `ivs_urban_infrastructure` | Salvador | 2000 | 0.456000 | `ipea-atlas-ivs` |
| `ivs_urban_infrastructure` | Salvador | 2010 | 0.426000 | `ipea-atlas-ivs` |
| `literacy_rate_15_plus` | Beiru / Tancredo Neves | 2022 | 95.040428 | `ibge-censo-2022` |
| `literacy_rate_15_plus` | Pernambués | 2022 | 96.756182 | `ibge-censo-2022` |
| `median_income_minimum_wage_ratio` | Beiru / Tancredo Neves | 2022 | 1.000000 | `ibge-censo-2022` |
| `median_income_minimum_wage_ratio` | Pernambués | 2022 | 1.000000 | `ibge-censo-2022` |
| `no_trees_share` | Beiru / Tancredo Neves | 2022 | 74.597003 | `ibge-censo-2022` |
| `no_trees_share` | Pernambués | 2022 | 65.631120 | `ibge-censo-2022` |
| `paved_street_share` | Beiru / Tancredo Neves | 2022 | 99.324963 | `ibge-censo-2022` |
| `paved_street_share` | Pernambués | 2022 | 99.591030 | `ibge-censo-2022` |
| `population_density` | Beiru / Tancredo Neves | 2022 | 23,425.507235 | `ibge-censo-2022` |
| `population_density` | Pernambués | 2022 | 16,388.415295 | `ibge-censo-2022` |
| `residential_consumers` | Bahia | 2011 | 4,492,604.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2012 | 4,615,393.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2013 | 4,760,737.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2014 | 4,943,346.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2015 | 5,078,127.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2016 | 5,164,008.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2017 | 5,215,019.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2018 | 5,288,507.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2019 | 5,402,274.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2020 | 5,507,706.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2021 | 5,648,429.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2022 | 5,786,918.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2023 | 5,932,752.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2024 | 6,077,209.000000 | `epe-anuario` |
| `residential_consumers` | Bahia | 2025 | 6,239,343.000000 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2011 | 99.554364 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2012 | 99.390651 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2013 | 107.538567 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2014 | 110.016289 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2015 | 109.731403 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2016 | 111.163283 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2017 | 109.341596 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2018 | 110.931209 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2019 | 113.252715 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2020 | 112.925711 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2021 | 112.598876 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2022 | 108.799277 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2023 | 111.516409 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2024 | 111.921117 | `epe-anuario` |
| `residential_consumption_per_consumer` | Bahia | 2025 | 107.500820 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2011 | 5,367,100.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2012 | 5,504,723.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2013 | 6,143,554.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2014 | 6,526,183.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2015 | 6,686,760.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2016 | 6,888,577.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2017 | 6,842,622.000000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2018 | 7,039,925.709000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2019 | 7,341,866.404000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2020 | 7,463,539.420000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2021 | 7,632,081.072000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2022 | 7,555,349.900000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2023 | 7,939,190.377000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2024 | 8,162,016.222000 | `epe-anuario` |
| `residential_energy_consumption` | Bahia | 2025 | 8,048,813.852000 | `epe-anuario` |
| `responsible_income_mean` | Beiru / Tancredo Neves | 2022 | 2,035.870000 | `ibge-censo-2022` |
| `responsible_income_mean` | Pernambués | 2022 | 2,316.250000 | `ibge-censo-2022` |
| `responsible_income_median` | Beiru / Tancredo Neves | 2022 | 1,212.000000 | `ibge-censo-2022` |
| `responsible_income_median` | Pernambués | 2022 | 1,212.000000 | `ibge-censo-2022` |
| `sewage_inadequate_share` | Beiru / Tancredo Neves | 2022 | 1.706743 | `ibge-censo-2022` |
| `sewage_inadequate_share` | Pernambués | 2022 | 0.731345 | `ibge-censo-2022` |
| `sewage_network_share` | Beiru / Tancredo Neves | 2022 | 97.966545 | `ibge-censo-2022` |
| `sewage_network_share` | Pernambués | 2022 | 98.491601 | `ibge-censo-2022` |
| `sidewalk_share` | Beiru / Tancredo Neves | 2022 | 40.294316 | `ibge-censo-2022` |
| `sidewalk_share` | Pernambués | 2022 | 39.935102 | `ibge-censo-2022` |
| `social_tariff_consumers_share` | Bahia | 2011 | 26.792680 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2012 | 41.422518 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2013 | 41.679387 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2014 | 41.125080 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2015 | 23.094125 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2016 | 22.602831 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2017 | 22.152307 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2018 | 19.516888 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2019 | 19.517151 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2020 | 28.195496 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2021 | 28.204763 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2022 | 28.217766 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2023 | 29.447076 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2024 | 29.441903 | `epe-anuario` |
| `social_tariff_consumers_share` | Bahia | 2025 | 32.856729 | `epe-anuario` |
| `storm_drain_share` | Beiru / Tancredo Neves | 2022 | 61.209667 | `ibge-censo-2022` |
| `storm_drain_share` | Pernambués | 2022 | 68.716639 | `ibge-censo-2022` |
| `street_lighting_share` | Beiru / Tancredo Neves | 2022 | 97.812880 | `ibge-censo-2022` |
| `street_lighting_share` | Pernambués | 2022 | 99.400945 | `ibge-censo-2022` |
| `territory_area_km2` | Beiru / Tancredo Neves | 2022 | 1.636208 | `ibge-censo-2022` |
| `territory_area_km2` | Pernambués | 2022 | 3.207388 | `ibge-censo-2022` |
