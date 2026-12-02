# Catálogo de indicadores

Observatório de Vulnerabilidade Socioenergética de Salvador: Beiru / Tancredo Neves e Pernambués.
Entrega da Etapa 2 (investigação das bases): catálogo de indicadores com disponibilidade verificada.

- **Territórios:** Beiru / Tancredo Neves (código IBGE `2927408018`) e Pernambués (`2927408117`). No IBGE, Beiru e Tancredo Neves formam um único bairro e um único polígono na malha oficial.
- **Verificação:** os valores abaixo foram lidos dos arquivos oficiais baixados em `dados_brutos/` (ver seção 5). Percentuais marcados como derivados foram calculados por nós com a fórmula indicada.
- **Classificação (exigida pelo roteiro):**
  - **Observado:** valor publicado diretamente pela fonte oficial para o território e o período.
  - **Derivado:** cálculo sobre variáveis oficiais, com fórmula documentada.
  - **Proxy:** aproximação de fenômeno não medido diretamente; exige justificativa e limitações.
- **Escala:** `Bairro` = valor do próprio território. `Salvador` e `Bahia` = **contexto**, nunca atribuído aos bairros.

## 1. Indicadores por bairro (Censo 2022, IBGE)

Ano de referência: 2022 (ponto único, o IBGE não publica série anual por bairro). Colunas de valor: Beiru / Tancredo Neves | Pernambués.

### Demográfica

| ID | Indicador | Beiru / TN | Pernambués | Classe | Variável / fórmula | No ETL |
|---|---|---|---|---|---|---|
| D1 | População residente | 38.329 | 52.564 | Observado | `v0001` (arquivo básico) | Sim |
| D2 | Domicílios particulares permanentes ocupados (DPPO) | 15.454 | 21.561 | Observado | `V00001` (domicílio 1) | Sim |
| D3 | Moradores em DPPO | 38.290 | 52.552 | Observado | `V00005` | Sim |
| D4 | Média de moradores por domicílio | 2,48 | 2,44 | Derivado | D3 ÷ D2 | Sim |
| D5 | Área territorial (km²) | 1,636 | 3,207 | Observado | `AREA_KM2` (arquivo básico) | Não |
| D6 | Densidade demográfica (hab/km²) | ≈ 23.426 | ≈ 16.388 | Derivado | D1 ÷ D5 | Não |
| D7 | Mulheres na população (%) | 54,24 | 53,93 | Derivado | `V01008` ÷ (`V01007` + `V01008`), arquivo demografia | Sim |
| D8 | População de 0 a 14 anos (%) | 18,01 | 15,81 | Derivado | (`V01031` + `V01032` + `V01033`) ÷ soma de `V01031` a `V01041` | Sim |
| D9 | População de 60 anos ou mais (%) | 14,99 | 15,04 | Derivado | (`V01040` + `V01041`) ÷ soma de `V01031` a `V01041` | Sim |

### Econômica

| ID | Indicador | Beiru / TN | Pernambués | Classe | Variável / fórmula | No ETL |
|---|---|---|---|---|---|---|
| E1 | Rendimento nominal médio mensal do responsável (R$) | 2.035,87 | 2.316,25 | Observado | `V06004` (pasta de renda do responsável) | Não |
| E2 | Rendimento nominal mediano mensal do responsável (R$) | 1.212 | 1.212 | Observado | `V06006` | Não |
| E3 | Mediana ÷ salário mínimo de 2022 (R$ 1.212) | 1,00 | 1,00 | Proxy | E2 ÷ 1.212. Indício de concentração de baixa renda, sem faixas de renda por bairro | Não |

### Social

| ID | Indicador | Beiru / TN | Pernambués | Classe | Variável / fórmula | No ETL |
|---|---|---|---|---|---|---|
| S1 | Taxa de alfabetização de 15 anos ou mais (%) | 95,04 | 96,76 | Derivado | `V00900` ÷ (`V00900` + `V00901`), arquivo alfabetização; conferido com a soma de `V00748` a `V00760` | Sim |

### Habitacional

Percentuais sobre moradores em DPPO. Detalhe de denominador: soma das categorias de cada quesito.

| ID | Indicador | Beiru / TN | Pernambués | Classe | Variável / fórmula | No ETL |
|---|---|---|---|---|---|---|
| H1 | Água por rede geral de distribuição | 99,9% | 99,8% | Derivado | `V00508` ÷ total do quesito | Sim |
| H2 | Água encanada até dentro do domicílio | 99,7% | 99,8% | Derivado | `V00540` ÷ total | Sim |
| H3 | Lixo coletado no domicílio | 29,8% | 41,8% | Derivado | `V00612` ÷ total | Sim |
| H4 | Lixo depositado em caçamba de serviço de limpeza | 67,7% | 54,0% | Derivado | `V00613` ÷ total | Sim |
| H5 | Coleta de lixo total (domicílio + caçamba) | 97,5% | 95,8% | Derivado | H3 + H4 | Sim |
| H6 | Lixo jogado em terreno baldio, encosta ou área pública | 2,2% | 4,1% | Derivado | `V00616` ÷ total | Sim |
| H7 | Esgoto por rede geral ou pluvial | 98,0% | 98,5% | Derivado | `V00580` ÷ soma de `V00580` a `V00587` (moradores) | Não |
| H8 | Esgoto em fossa rudimentar, vala ou rio/lago/mar | 1,7% | 0,7% | Derivado | (`V00583` + `V00584` + `V00585`) ÷ soma de `V00580` a `V00587` | Não |

### Urbana (entorno dos domicílios)

Pesquisa urbanística do entorno do Censo 2022, coletada por observação direta. Percentual de moradores, excluindo "não declarado". Base: Beiru 37.035 e Pernambués 52.082 moradores.

| ID | Indicador | Beiru / TN | Pernambués | Classe | Variável / fórmula | No ETL |
|---|---|---|---|---|---|---|
| U1 | Face com iluminação pública | 97,8% | 99,4% | Derivado | `V05212` ÷ (`V05212` + `V05213`) | Não |
| U2 | Face com via pavimentada | 99,3% | 99,6% | Derivado | `V05206` ÷ (`V05206` + `V05207`) | Não |
| U3 | Face com bueiro ou boca de lobo | 61,2% | 68,7% | Derivado | `V05209` ÷ (`V05209` + `V05210`) | Não |
| U4 | Face com calçada | 40,3% | 39,9% | Derivado | `V05221` ÷ (`V05221` + `V05222`) | Não |
| U5 | Face sem nenhuma árvore | 74,6% | 65,6% | Derivado | `V05230` ÷ soma de `V05230` a `V05233` | Não |

## 2. Contexto, não atribuível aos bairros

### Bahia (EPE, Anuário Estatístico de Energia Elétrica 2025), classe residencial

| ID | Indicador | Valor | Ano | Classe | Observação |
|---|---|---|---|---|---|
| EN1 | Consumidores residenciais (dezembro) | 6.077.209 | 2024 | Observado | Série mensal 2011-2025 disponível |
| EN2 | Consumidores com tarifa social (baixa renda) | 1.789.246 (29,4%) | 2024 | Derivado | % = baixa renda ÷ total de EN1 |
| EN3 | Consumo residencial anual | 8.162.016 MWh | 2024 | Observado | Unidade deduzida do valor; confirmar no dicionário da EPE |
| EN4 | Consumo médio por consumidor (kWh/mês) | ≈ 112 | 2024 | Derivado | EN3 × 1.000 ÷ EN1 ÷ 12 |

Limites: escala estadual. A parcela de baixa renda tem saltos (2011-12, 2014-15, 2019-20) que parecem mudanças de critério da tarifa social, e **não devem ser lidos como tendência**.

### Salvador (IPEA, Atlas da Vulnerabilidade Social)

| ID | Indicador | 2000 | 2010 | Classe | Observação |
|---|---|---|---|---|---|
| IV1 | IVS (índice geral) | 0,449 | 0,350 | Observado | Município, Censos 2000 e 2010 |
| IV2 | IVS Infraestrutura Urbana | 0,456 | 0,426 | Observado | |
| IV3 | IVS Capital Humano | 0,439 | 0,300 | Observado | |
| IV4 | IVS Renda e Trabalho | 0,451 | 0,324 | Observado | |

Limites: município e Censo 2010. As UDHs do IPEA **não coincidem com os bairros do IBGE** (por exemplo, a UDH "Arenoso / Beiru-Tancredo Neves" tem 74.717 habitantes), então **não há IVS por bairro**. O IVS com Censo 2022 ainda não foi lançado pelo IPEA.

## 3. Indisponíveis ou derivados ainda não calculados

| ID | Indicador pedido | Situação | Tratamento |
|---|---|---|---|
| X1 | Acesso à eletricidade por bairro | Sem fonte por bairro (não consta nos agregados por bairro do Censo; a EPE é estadual) | Registrar como limitação |
| X2 | Consumo residencial por bairro ou domicílio, tarifa e qualidade do fornecimento | Não existe em base pública | Limitação; responde à pergunta 7 do desafio |
| X3 | Concentração de baixa renda em faixas | Só média, mediana e variância por bairro | Usar E3 como proxy, com a ressalva |
| X4 | IEVS (índice exploratório, desafio adicional) | Não calculado | Só após importar renda, habitação e entorno. Declarar variáveis, normalização, pesos e sensibilidade, e **não apresentar como índice oficial** |

## 4. Resumo por dimensão

| Dimensão | Indicadores por bairro | Contexto | Observação |
|---|---|---|---|
| Demográfica | D1 a D7 | n/a | Completa |
| Econômica | E1 a E3 | n/a | Renda oficial confere com a planilha de apoio |
| Social | S1 | IVS (IV1 a IV4) | Sem nível de instrução por bairro |
| Habitacional | H1 a H8 | n/a | Completa |
| Urbana | U1 a U5 | n/a | Substitui a estimativa de iluminação da planilha |
| Energética | nenhum | EN1 a EN4 | Só contexto estadual |
| Socioenergética | nenhum | n/a | Depende de X4 |

Totais: **34 indicadores catalogados**: 26 por bairro (D 9, E 3, S 1, H 8, U 5) e 8 de contexto (4 EPE e 4 IVS). Todos os 26 por bairro estão no ETL (a coluna "No ETL" de algumas linhas acima ficou desatualizada: a rodada de 02/12/2026 acrescentou D7 a D9 e S1). Além deles, o banco tem dois indicadores sem dados por falta de fonte nos agregados do Censo 2022: E4 (trabalho e ocupação) e acesso à eletricidade por bairro.

Observação: cada observação guarda um valor, então a composição por sexo e idade foi resumida em D7, D8 e D9. A pirâmide etária completa pode ser montada direto do arquivo de demografia (`V01009` a `V01030`) se o relatório exigir.

## 5. Fontes

Data de acesso a todas as fontes: 02/12/2026. Os IDs (F1, F2, ...) são usados na seção 5.4 para ligar cada indicador à sua fonte.

### 5.1 Fontes de dados usadas (arquivos baixados em `dados_brutos/`)

| ID | Instituição | Base / arquivo | Pasta local | Escala | Ano | Origem |
|---|---|---|---|---|---|---|
| F1 | IBGE | Censo 2022, agregados por bairro, **básico** (`Agregados_por_bairros_basico_BR_20260520`) | `ibge_bairros/` | Bairro | 2022 | [diretório](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/) |
| F2 | IBGE | Censo 2022, por bairro, **características do domicílio 1** (`..._caracteristicas_domicilio1_BR_20261021`) | `ibge_bairros/` | Bairro | 2022 | idem F1 |
| F3 | IBGE | Censo 2022, por bairro, **características do domicílio 2** (`..._caracteristicas_domicilio2_BR_20250417`) | `ibge_bairros/` | Bairro | 2022 | idem F1 |
| F4 | IBGE | Censo 2022, por bairro, **características do domicílio 3** (`..._caracteristicas_domicilio3_BR_20250417`): água, esgoto e lixo | `ibge_bairros/` | Bairro | 2022 | idem F1 |
| F5 | IBGE | Censo 2022, por bairro, **demografia** (`..._demografia_BR`) | `ibge_bairros/` | Bairro | 2022 | idem F1 |
| F6 | IBGE | Censo 2022, por bairro, **alfabetização** (`..._alfabetizacao_BR`) | `ibge_bairros/` | Bairro | 2022 | idem F1 |
| F7 | IBGE | Censo 2022, **rendimento do responsável**, por bairro (`Agregados_por_bairros_renda_responsavel_BR_20260508_csv`) | `ibge_bairros/renda/` | Bairro | 2022 | [diretório](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios_Rendimento_do_Responsavel/) |
| F8 | IBGE | Censo 2022, **entorno dos domicílios**, por bairro: arquivos de moradores, domicílios e faces | `ibge_bairros/entorno/` | Bairro | 2022 | [diretório](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios_Caracteristicas_urbanisticas_do_entorno_dos_domicilios/) |
| F9 | IBGE | **Malha de bairros** da Bahia, `BA_bairros_CD2022` (shapefile, SIRGAS 2000) | `malha_bairros/` | Bairro (polígono) | 2022 | [diretório](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/malha_com_atributos/bairros/) |
| F10 | EPE | **Anuário Estatístico de Energia Elétrica 2025**, dados brutos (`dados_brutos_anuario_epe.xlsx`): classe residencial, UF Bahia | `epe/` | UF (Bahia) | 2011-2025 | [dados abertos](https://www.epe.gov.br/pt/publicacoes-dados-abertos/dados-abertos/dados-do-anuario-estatistico-de-energia-eletrica) |
| F11 | IPEA | **Atlas da Vulnerabilidade Social**, dados brutos da RM Salvador (`atlasivs_dadosbrutos_Salvador_v2.xlsx`), aba município | `ipea_ivs/` | Município (Salvador) | 2000, 2010 | [repositório](https://ivs.ipea.gov.br/#/repositorio) |
| F12 | Projeto (equipe) | Planilha de apoio `Pernambues_TancredoNeves_Censo2022.xlsx`: população, DPPO, água e lixo (IBGE) e renda e iluminação (fontes secundárias). Usada como entrada do ETL | `dados_brutos/` | Bairro | 2022 | Preparada pela equipe a partir do IBGE e de fontes secundárias |

### 5.2 Documentação e dicionários usados

| ID | Instituição | Documento | Uso | Origem |
|---|---|---|---|---|
| D1 | IBGE | Dicionário de dados dos agregados por setores censitários (`dicionario_de_dados_agregados_por_setores_censitarios_20261113.xlsx`) | Significado das variáveis `Vnnnnn` dos arquivos F2 a F6 | [arquivo](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/dicionario_de_dados_agregados_por_setores_censitarios_20261113.xlsx) |
| D2 | IBGE | Dicionário de dados da renda do responsável (`dicionario_de_dados_renda_responsavel_20260508.xlsx`) | Variáveis `V06001` a `V06006` | idem F7 |
| D3 | IBGE | Dicionários do entorno dos domicílios (`dicionarios_de_dados_entorno.zip`: domicílios, faces e pessoas) | Variáveis `V05200` em diante | idem F8 |
| D4 | EPE | Dicionário de dados do Anuário Estatístico de Energia Elétrica 2025 (`Anuario-Dicionario-de-Dados.pdf`) | Campos do arquivo F10 | idem F10 |
| D5 | IPEA | Dicionário de variáveis do Atlas IVS (`Dicionario-variaveis-ivs.xlsx`) | Campos do arquivo F11 | idem F11 |
| D6 | IBGE | [Pesquisa Urbanística do Entorno dos Domicílios, Censo 2022](https://censo2022.ibge.gov.br/sobre/pesquisa-urbanistica-do-entorno-dos-domicilios.html) | Método do entorno: 10 quesitos, observação direta | Consultada na web (não baixada) |
| D7 | IBGE | [Notas metodológicas 02/2025, Censo 2022](https://biblioteca.ibge.gov.br/visualizacao/livros/liv102175.pdf) | Como o rendimento do responsável foi captado | Consultada na web (não baixada) |
| D8 | IPEA | Plataforma [Atlas da Vulnerabilidade Social](https://ivs.ipea.gov.br/#/atlas): metodologia do IVS e definição de UDH | Método do IVS; UDH pode ser parte de um bairro | Consultada na web (não baixada) |
| D9 | IPEA | [Trabalhos preparatórios para atualização do IVS a partir do Censo 2022](https://repositorio.ipea.gov.br/entities/publication/d7c71761-7276-4cd4-8a38-3ce7b5554b15) (Boletim Regional, Urbano e Ambiental n. 34, 2025) | Situação do IVS com Censo 2022 (ainda não lançado) | Consultada na web (não baixada) |
| D10 | Docente | Roteiro "Situação de Aprendizagem: Observatório de Vulnerabilidade Socioenergética de Salvador" (`Situacao_Aprendizagem.pdf`, AV3, UC Desenvolvimento Fullstack) | Escopo, indicadores a investigar e critérios | Material da disciplina |

### 5.3 Fontes consultadas e não usadas

| Fonte | Motivo |
|---|---|
| IPEA, UDHs da RM Salvador (shapefile `RM_Salvador` baixado em `ipea_ivs/shp_rm_salvador/`; aba UDH de F11) | UDH não coincide com o bairro do IBGE (por exemplo, "Arenoso / Beiru-Tancredo Neves" tem 74.717 habitantes em 2010). Decisão da equipe: IVS só como contexto municipal |
| IBGE, agregados por setor censitário e por distrito/subdistrito | Fora do escopo; o roteiro usa o bairro. Podem servir a um refinamento do mapa |
| IBGE, "Dados percentuais das características urbanísticas do entorno" (por setor) | Não baixado; calculamos os percentuais a partir das contagens por bairro |
| IPEA, base completa municipal do IVS | Arquivo grande (201 MB) e desnecessário; só Salvador interessa |
| Prefeitura de Salvador, IDESH (ArcGIS), citado no `README.md` | Usa dados do Censo 2010 em escala de setor/ZEIS; não é medição dos bairros em 2022 |
| Valores municipais de Salvador na planilha F12 (população 2.417.678, DPPO 958.539, renda média R$ 3.160,73) | Fonte secundária, sem conferência no IBGE |
| Renda e iluminação da planilha F12 | Renda conferida e substituída por F7; iluminação (estimativa) substituída por F8 |

### 5.4 Fonte de cada indicador

| Indicadores | Fonte de dados | Dicionário / método |
|---|---|---|
| D1 (população), D5 (área) | F1 | D1 |
| D2, D3, D4 | F2 (conferido com F12) | D1 |
| D6 (densidade) | F1 (população e área) | D1 |
| D7 (sexo e faixa etária) | F5 | D1 |
| S1 (alfabetização) | F6 | D1 |
| E1, E2, E3 | F7 | D2, D7 |
| H1 a H6 | F4 (valores conferidos com F12) | D1 |
| H7, H8 (esgoto) | F4 | D1 |
| U1 a U5 | F8 | D3, D6 |
| EN1 a EN4 | F10 | D4 |
| IV1 a IV4 | F11 | D5, D8, D9 |
| Mapa (limites dos bairros) | F9 | n/a |

## 6. Pendências de qualidade

1. **População de Beiru:** 38.329 no arquivo básico, 38.323 no arquivo de demografia (diferença interna do IBGE). Usar o valor do básico e registrar a diferença.
2. **Planilha de apoio:** a renda confere com o IBGE. A iluminação pública da planilha (96,5% e 98,5%, "estimativa") **diverge** do dado oficial (U1). Usar U1.
3. **Variância de renda de Beiru** (`V06005`) é muito maior que a de Pernambués e parece atípica. Não usar sem investigar.
4. **Unidade do consumo da EPE** (EN3) deduzida, não confirmada no dicionário.
5. **Formatos numéricos** do arquivo do IPEA misturam ponto e vírgula decimal. Normalizar no ETL.
6. **Esquema do banco:** a coluna `dimension` aceita demografica, economica, social, habitacional, urbana e energetica, mas **não "socioenergetica"**, e `is_derived` não distingue **proxy**. Ajustar na próxima migration (campo `classification` com `observed`, `derived`, `proxy`).
