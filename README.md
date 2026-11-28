# ObservaSalvador

Dashboard comparativo de vulnerabilidade socioenergética para Beiru / Tancredo Neves e Pernambués, em Salvador/BA. O projeto segue o roteiro da situação de aprendizagem: React + Vite, Supabase/PostgreSQL, visualizações, mapa, fontes oficiais e análise que respeita a escala geográfica dos dados.

## O que já funciona

- Painel responsivo com filtros por território, ano, fonte e dimensão.
- Comparação de população, domicílios ocupados e indicadores habitacionais do Censo 2022, com base na planilha consolidada fornecida.
- Mapa de contexto com pontos aproximados dos bairros e atribuição do OpenStreetMap. Os pontos não representam limites oficiais.
- Catálogo de dimensões e fontes. Indicadores sem observações importadas são explicitamente mostrados como pendentes, sem estimar ou inventar valores.
- Banco Supabase com territórios, fontes, indicadores, observações e análises; leitura pública somente e importação privilegiada no ETL.
- Importador reexecutável para carregar os indicadores documentados na planilha para os dois bairros.

A planilha `dados_brutos/Pernambues_TancredoNeves_Censo2022.xlsx` é a entrada padrão do ETL. São importados população residente, domicílios ocupados, moradores nesses domicílios, média de moradores por domicílio e os percentuais de abastecimento de água, água encanada e destinação/coleta de resíduos identificados pelas variáveis IBGE `V00508`, `V00540`, `V00612`, `V00613` e `V00616`. O ETL valida os nomes dos bairros e os códigos das variáveis antes de gravar, e mantém no campo de notas de cada observação o denominador utilizado nos percentuais.

Valores de renda e iluminação pública não são importados: a própria planilha os identifica como provenientes de fontes secundárias ou estimativas. Os indicadores do IPEA e da EPE permanecem catalogados, mas sem valores carregados. Dados de energia publicados para a Bahia são contexto estadual e não devem ser apresentados como medição dos bairros.

Os indicadores pendentes de renda/trabalho, infraestrutura urbana e energia foram conferidos contra os [agregados do Censo 2022 por bairro](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/) e o [dicionário oficial de variáveis](https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/dicionario_de_dados_agregados_por_setores_censitarios_20261113.xlsx). Esses arquivos não oferecem, para esses indicadores, observações diretas dos dois bairros. O [IDESH municipal](https://geo.salvador.ba.gov.br/arcgis/rest/services/Hosted/idesh_zeis_priorizacao_a/FeatureServer) usa dados do Censo 2010 em escala de setor censitário/ZEIS, e a fonte de energia catalogada é estadual; por isso, nenhum desses valores foi inserido como se fosse uma medição dos bairros. Esses indicadores permanecem pendentes até surgir uma fonte compatível.

## Supabase

1. Crie um projeto Supabase e abra o SQL Editor.
2. Execute [`database/migrations/20261127_initial_schema.sql`](./database/migrations/20261127_initial_schema.sql).
3. Configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no ambiente local do ETL. A chave `service_role` é privada e nunca deve ser copiada para o frontend, para o repositório ou para variáveis `VITE_*`.
4. Instale a dependência de leitura da planilha e execute:

   ```powershell
   python -m pip install -r .\Etl\requirements.txt
   python .\Etl\import_census.py
   ```

   Opcionalmente, um CSV oficial pode complementar a importação com população e área territorial:

   ```powershell
   python .\Etl\import_census.py --csv "C:\caminho\Agregados_por_bairros_basico_BR.csv"
   ```

O ETL importa somente os bairros identificados pelos códigos IBGE `2927408018` e `2927408117`. A operação usa upsert e pode ser repetida sem duplicar observações.

## Frontend

```powershell
cd .\frontend
npm install
Copy-Item .env.example .env.local
```

Preencha `.env.local` com `VITE_SUPABASE_URL` e a chave pública `VITE_SUPABASE_ANON_KEY` do projeto. Nunca use a chave `service_role` neste arquivo.

```powershell
npm run dev
npm run build
```

Sem configuração Supabase, o frontend inicia em modo de demonstração com os valores de população dos dois bairros. Quando as variáveis estiverem configuradas, carrega as observações da view `dashboard_observations`, incluindo notas metodológicas; erros de conexão são exibidos, sem esconder a falha com dados de demonstração.

## Publicação

Configure `frontend` como diretório do projeto na Vercel, com `npm run build` como comando de build e `dist` como diretório de saída. Cadastre somente `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis do frontend. A migration e o ETL são executados separadamente; não exponha a chave privada no deploy público.

## Testes do ETL

```powershell
python -m unittest discover -s .\Etl -v
```

## Próximos dados a integrar

| Dimensão | Fonte prevista | Situação |
| --- | --- | --- |
| Demográfica | IBGE · Censo 2022 | População e indicadores domiciliares disponíveis na planilha |
| Econômica e social | IBGE / IPEA · Atlas IVS | Indicadores catalogados, valores a importar |
| Habitacional | IBGE · Censo 2022 | Água e destinação/coleta de resíduos disponíveis na planilha |
| Urbana | IBGE · Censo 2022 | Indicadores catalogados, valores a importar |
| Energética | IBGE / EPE | Verificar cobertura e escala antes de comparar |
