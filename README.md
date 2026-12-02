# ObservaSalvador

Observatório de Vulnerabilidade Socioenergética de Salvador/BA. Compara dois bairros, **Beiru / Tancredo Neves** (IBGE 2927408018) e **Pernambués** (IBGE 2927408117), com dados oficiais do IBGE, IPEA e EPE, respeitando a escala geográfica de cada fonte.

Aplicação publicada: <https://av-3-fullstack.vercel.app>

Fluxo: IBGE / IPEA / EPE → ETL (Python) → Supabase (PostgreSQL) → Dashboard React → Vercel.

## O que o sistema entrega

| Tela | Conteúdo |
| --- | --- |
| Visão geral | Indicadores em destaque, seleção de bairro, ano e fonte, e fontes de dados |
| Comparativo territorial | Gráficos de barras por tema, tabela com diferença absoluta e percentual, e as maiores diferenças entre os bairros |
| Mapa de vulnerabilidade | Limites oficiais dos bairros (IBGE, Censo 2022), camadas temáticas por dimensão e legenda |
| Análise territorial | Respostas às 8 perguntas do desafio analítico, com números lidos do banco, evidências, fontes e limite de cada leitura |
| Dimensões (Demografia, Renda, Social, Habitação, Infraestrutura, Energia) | Gráficos e tabela pesquisável de indicadores, com fonte, ano, fórmula e classificação |
| Metodologia e fontes | Dicionário de indicadores lido do banco, fontes e arquivos usados, e limitações |

Cada valor mostra fonte, ano, escala geográfica e classificação: **observado** (publicado pela fonte), **derivado** (cálculo documentado sobre variáveis oficiais) ou **proxy**.

## Fontes e escala

| Fonte | Escala | Uso |
| --- | --- | --- |
| IBGE, Censo 2022 (agregados por bairro e malha de bairros) | Bairro | Eixo principal da comparação |
| IPEA, Atlas da Vulnerabilidade Social (IVS, 2000 e 2010) | Município (Salvador) | Contexto social |
| EPE, Anuário Estatístico de Energia Elétrica (classe residencial, Bahia, 2011 a 2025) | Estado (Bahia) | Contexto energético |

Valores do estado ou do município nunca são atribuídos a um bairro: o banco recusa a gravação quando a escala do indicador difere da do território. Eles aparecem em painéis próprios de contexto.

Não há dado oficial de acesso à eletricidade nem de trabalho e ocupação por bairro nas fontes usadas. Esses indicadores ficam indisponíveis, sem estimativa.

O catálogo tem 36 indicadores, dos quais 34 têm dados. Fórmulas, escalas e limitações estão em [`docs/catalogo_indicadores.md`](./docs/catalogo_indicadores.md), e o resultado da última carga está em [`docs/relatorio_qualidade_etl.md`](./docs/relatorio_qualidade_etl.md).

## Estrutura do repositório

```
Etl/            ETL em Python (biblioteca padrão) e testes
database/       migrations SQL do Supabase
dados_brutos/   arquivos oficiais baixados (IBGE, IPEA, EPE)
docs/           catálogo de indicadores e relatório de qualidade
frontend/       React + Vite + Recharts + Leaflet
```

## Banco de dados (Supabase)

1. Crie um projeto Supabase e abra o SQL Editor.
2. Execute, nesta ordem, os arquivos de [`database/migrations/`](./database/migrations/):
   - `20261127_initial_schema.sql`: tabelas `territories`, `sources`, `indicators`, `observations` e `analyses`, políticas de acesso (leitura pública, escrita só com a chave privada) e a view `dashboard_observations`;
   - `20261202_catalog_alignment.sql`: catálogo de indicadores, escala geográfica e o gatilho que impede indicador de estado ou município em bairro;
   - `20261203_demography_literacy_indicators.sql`: indicadores de demografia e alfabetização.

## ETL

O ETL lê os arquivos de `dados_brutos/`, valida códigos, trata ausências, calcula os derivados e grava por upsert em `territory_id, indicator_id, source_id, year`. Pode ser repetido sem duplicar registros.

Configure as variáveis de ambiente (a chave `service_role` é privada: nunca a coloque no frontend, no repositório nem em variáveis `VITE_*`):

```powershell
$env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "chave-service-role"
```

```powershell
python .\Etl\import_catalog.py --dry-run --report .\docs\relatorio_qualidade_etl.md
python .\Etl\import_catalog.py
```

`--dry-run` só calcula e gera o relatório, sem gravar. Opções: `--only` (grupos `ibge`, `epe`, `ivs`) e `--report`.

`Etl/import_census.py` é o importador anterior, a partir da planilha de apoio `dados_brutos/Pernambues_TancredoNeves_Censo2022.xlsx`, e precisa de `openpyxl`:

```powershell
python -m pip install -r .\Etl\requirements.txt
```

Para gerar de novo os polígonos do mapa a partir do shapefile do IBGE:

```powershell
python .\Etl\shapefile_to_geojson.py
```

### Testes

```powershell
python -m unittest discover -s .\Etl -v
```

Os testes de `import_census.py` exigem `openpyxl`.

## Frontend

```powershell
cd .\frontend
npm install
Copy-Item .env.example .env.local
```

Preencha `.env.local` com `VITE_SUPABASE_URL` e a chave pública `VITE_SUPABASE_ANON_KEY`.

```powershell
npm run dev
npm run build
```

Sem configuração do Supabase, o app abre em modo de demonstração com a população dos dois bairros. Com as variáveis configuradas, ele lê a view `dashboard_observations` e as tabelas `indicators` e `sources`; falhas de conexão são mostradas, sem esconder o erro com dados de demonstração.

## Publicação (Vercel)

Projeto Vite com **Root Directory** `frontend`, **Build Command** `npm run build` e **Output Directory** `dist`. Cadastre apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis de ambiente. A migration e o ETL são executados à parte, e a chave privada nunca vai para o deploy. Cada push na branch de produção refaz o deploy.

## Limitações

- Estado e município são contexto: valores da Bahia (EPE) e de Salvador (IPEA) não medem os bairros.
- O IVS publicado é de 2000 e 2010 e usa UDH, que não coincide com o bairro do IBGE.
- Baixa renda não comprova pobreza energética de uma família. O rendimento é do responsável pelo domicílio, não renda per capita.
- Iluminação pública, pavimentação e arborização descrevem o entorno observado no Censo, não a continuidade nem a qualidade do fornecimento de energia.
- O mapa usa um polígono por bairro: as cores não mostram variação interna, e os setores censitários não foram importados.
- A população de Beiru difere entre dois arquivos do próprio IBGE (38.329 no básico e 38.323 na demografia); o projeto usa o arquivo básico.
