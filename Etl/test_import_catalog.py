import csv
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile

from import_catalog import (
    DEFAULT_DATA_DIR,
    FILE_PATTERNS,
    INDICATOR_SCALE,
    Observation,
    Quality,
    SupabaseRest,
    collect_observations,
    epe_observations,
    iter_xlsx_rows,
    ivs_observations,
    load_observations,
    parse_number,
    percentage,
    read_bairro_csv,
    to_float,
    validate_scales,
)

BEIRU = ("2927408018", "Beiru / Tancredo Neves")
PERNAMBUES = ("2927408117", "Pernambués")


def write_csv(path: Path, columns: list[str], rows: list[list[str]]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="latin-1", newline="") as output:
        writer = csv.writer(output, delimiter=";", quoting=csv.QUOTE_ALL)
        writer.writerow(columns)
        writer.writerows(rows)
    return path


def column_letter(index: int) -> str:
    letters = ""
    index += 1
    while index:
        index, remainder = divmod(index - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def make_xlsx(path: Path, sheets: dict[str, list[list[object]]], shared: bool = False) -> Path:
    """Cria um xlsx mínimo. Texto vai como inlineStr (ou sharedStrings); None omite a célula."""
    strings: list[str] = []
    sheet_xml: list[str] = []
    for rows in sheets.values():
        parts = []
        for row_number, row in enumerate(rows, start=1):
            cells = []
            for column, value in enumerate(row):
                if value is None:
                    continue
                reference = f"{column_letter(column)}{row_number}"
                if isinstance(value, (int, float, Decimal)):
                    cells.append(f'<c r="{reference}"><v>{value}</v></c>')
                elif shared:
                    strings.append(str(value))
                    cells.append(f'<c r="{reference}" t="s"><v>{len(strings) - 1}</v></c>')
                else:
                    cells.append(f'<c r="{reference}" t="inlineStr"><is><t>{value}</t></is></c>')
            parts.append(f'<row r="{row_number}">{"".join(cells)}</row>')
        sheet_xml.append(
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(parts)}</sheetData></worksheet>'
        )
    sheet_entries = "".join(
        f'<sheet name="{name}" sheetId="{i}" r:id="rId{i}"/>' for i, name in enumerate(sheets, start=1)
    )
    workbook = (
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{sheet_entries}</sheets></workbook>"
    )
    relations = "".join(
        f'<Relationship Id="rId{i}" Target="worksheets/sheet{i}.xml"/>' for i in range(1, len(sheets) + 1)
    )
    with ZipFile(path, "w") as archive:
        archive.writestr("xl/workbook.xml", workbook)
        archive.writestr(
            "xl/_rels/workbook.xml.rels",
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f"{relations}</Relationships>",
        )
        for i, xml in enumerate(sheet_xml, start=1):
            archive.writestr(f"xl/worksheets/sheet{i}.xml", xml)
        if shared:
            items = "".join(f"<si><t>{text}</t></si>" for text in strings)
            archive.writestr(
                "xl/sharedStrings.xml",
                f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">{items}</sst>',
            )
    return path


def build_ibge_files(directory: Path) -> dict[str, Path]:
    """Conjunto mínimo de CSVs do IBGE com valores fáceis de conferir à mão."""
    files = {
        "basico": directory / "basico.csv",
        "domicilio1": directory / "domicilio1.csv",
        "domicilio3": directory / "domicilio3.csv",
        "demografia": directory / "demografia.csv",
        "alfabetizacao": directory / "alfabetizacao.csv",
        "renda": directory / "renda.csv",
        "entorno": directory / "entorno.csv",
    }
    ids = ["CD_BAIRRO", "NM_BAIRRO"]
    other = ["2927408001", "Outro bairro"]

    def rows(extra: dict[str, list[str]]) -> list[list[str]]:
        return [[*BEIRU, *extra["b"]], [*PERNAMBUES, *extra["p"]], [*other, *extra["o"]]]

    write_csv(
        files["basico"],
        [*ids, "AREA_KM2", "v0001"],
        rows({"b": ["2,0", "40000"], "p": ["4,0", "52564"], "o": ["1,0", "1"]}),
    )
    write_csv(
        files["domicilio1"],
        [*ids, "V00001", "V00005"],
        rows({"b": ["15454", "38290"], "p": ["21561", "52552"], "o": ["1", "1"]}),
    )
    sewage_columns = [f"V{n:05d}" for n in range(580, 588)]
    write_csv(
        files["domicilio3"],
        [*ids, *sewage_columns],
        rows(
            {
                # rede=90, ligada=2, nao ligada=2, rudimentar=2, vala=2, rio=2, outra=0, inexistente=0 => 100
                "b": ["90", "2", "2", "2", "2", "2", "0", "0"],
                "p": ["50", "0", "0", "0", "0", "0", "0", "0"],
                "o": ["1"] * 8,
            }
        ),
    )
    demo_columns = [f"V{n:05d}" for n in range(1006, 1042)]

    def demo(total: int, men: int, women: int, bands: list[int]) -> list[str]:
        unused = ["0"] * 22  # V01009 a V01030 (sexo por idade), sem uso aqui
        return [str(v) for v in [total, men, women, *unused, *bands]]

    # faixas V01031..V01041: 0-4, 5-9, 10-14, 15-19, 20-24, 25-29, 30-39, 40-49, 50-59, 60-69, 70+
    write_csv(
        files["demografia"],
        [*ids, *demo_columns],
        rows(
            {
                "b": demo(38323, 40, 60, [10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 5]),
                "p": demo(52564, 50, 50, [20, 0, 0, 10, 10, 10, 10, 10, 10, 0, 20]),
                "o": demo(1, 1, 1, [1] * 11),
            }
        ),
    )
    lit_columns = [f"V{n:05d}" for n in [*range(644, 657), *range(748, 761), 900, 901]]

    def lit(literate: int, illiterate: int, per_age: int) -> list[str]:
        return [*["10"] * 13, *[str(per_age)] * 13, str(literate), str(illiterate)]

    write_csv(
        files["alfabetizacao"],
        [*ids, *lit_columns],
        rows({"b": lit(95, 5, 9), "p": lit(130, 0, 10), "o": lit(1, 1, 1)}),
    )
    write_csv(
        files["renda"],
        [*ids, "V06001", "V06002", "V06004", "V06006"],
        rows(
            {
                "b": ["15454", "38290", "2035,87", "1212"],
                "p": ["21561", "52552", "2316,25", "1212"],
                "o": ["1", "1", "1,00", "1"],
            }
        ),
    )
    env_columns = [f"V{n:05d}" for n in range(5200, 5235)]

    def env(values: dict[int, int]) -> list[str]:
        return [str(values.get(n, 0)) for n in range(5200, 5235)]

    write_csv(
        files["entorno"],
        [*ids, *env_columns],
        rows(
            {
                "b": env({5200: 110, 5212: 90, 5213: 10, 5206: 99, 5207: 1, 5209: 60, 5210: 40,
                          5221: 40, 5222: 60, 5230: 75, 5231: 10, 5232: 5, 5233: 10}),
                "p": env({5200: 110, 5212: 100, 5213: 0, 5206: 100, 5207: 0, 5209: 70, 5210: 30,
                          5221: 50, 5222: 50, 5230: 60, 5231: 20, 5232: 10, 5233: 10}),
                "o": env({}),
            }
        ),
    )
    return files


class NumberTests(unittest.TestCase):
    def test_parse_number_handles_comma_point_and_missing(self):
        self.assertEqual(parse_number("2035,87", "x"), Decimal("2035.87"))
        self.assertEqual(parse_number("0.449000", "x"), Decimal("0.449000"))
        self.assertEqual(parse_number("1.234,5", "x"), Decimal("1234.5"))
        self.assertIsNone(parse_number(".", "x"))
        self.assertIsNone(parse_number("", "x"))
        self.assertIsNone(parse_number(None, "x"))
        with self.assertRaises(ValueError):
            parse_number("abc", "x")

    def test_percentage_and_rounding(self):
        self.assertEqual(to_float(percentage(Decimal(1), Decimal(3), "x")), 33.333333)
        with self.assertRaises(ValueError):
            percentage(Decimal(1), Decimal(0), "x")


class XlsxReaderTests(unittest.TestCase):
    def test_reads_named_sheet_inline_and_shared_strings_with_gaps(self):
        with tempfile.TemporaryDirectory() as directory:
            for shared in (False, True):
                path = make_xlsx(
                    Path(directory) / f"a{shared}.xlsx",
                    {"Primeira": [["x"]], "Município": [["a", "b", "c"], ["1", None, 3], [4]]},
                    shared=shared,
                )
                rows = list(iter_xlsx_rows(path, "municipio"))
                self.assertEqual(rows[0], ["a", "b", "c"])
                self.assertEqual(rows[1][0], "1")
                self.assertIsNone(rows[1][1])
                self.assertEqual(rows[1][2], Decimal(3))
                self.assertEqual(rows[2], [Decimal(4)])
                self.assertEqual(list(iter_xlsx_rows(path, None))[0], ["x"])

    def test_unknown_sheet_is_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            path = make_xlsx(Path(directory) / "a.xlsx", {"Uma": [["x"]]})
            with self.assertRaisesRegex(ValueError, "Abas: Uma"):
                list(iter_xlsx_rows(path, "Outra"))


class IbgeTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.files = build_ibge_files(Path(self.directory.name))

    def collect(self):
        from import_catalog import ibge_observations

        quality = Quality()
        observations = ibge_observations(self.files, quality)
        values = {(o.territory_code, o.indicator_key): o.value for o in observations}
        return observations, values, quality

    def test_computed_values_match_hand_calculation(self):
        observations, values, _ = self.collect()
        beiru, pernambues = BEIRU[0], PERNAMBUES[0]
        self.assertEqual(len(observations), 32)
        self.assertEqual(values[(beiru, "territory_area_km2")], 2.0)
        self.assertEqual(values[(beiru, "population_density")], 20000.0)  # 40000 / 2,0
        self.assertEqual(values[(pernambues, "population_density")], 13141.0)  # 52564 / 4,0
        self.assertEqual(values[(beiru, "responsible_income_mean")], 2035.87)
        self.assertEqual(values[(beiru, "median_income_minimum_wage_ratio")], 1.0)
        self.assertEqual(values[(beiru, "sewage_network_share")], 90.0)  # 90 / 100
        self.assertEqual(values[(beiru, "sewage_inadequate_share")], 6.0)  # (2+2+2) / 100
        self.assertEqual(values[(pernambues, "sewage_network_share")], 100.0)
        self.assertAlmostEqual(values[(beiru, "street_lighting_share")], 90.0)  # 90 / (90+10)
        self.assertAlmostEqual(values[(beiru, "paved_street_share")], 99.0)
        self.assertAlmostEqual(values[(beiru, "storm_drain_share")], 60.0)
        self.assertAlmostEqual(values[(beiru, "sidewalk_share")], 40.0)
        self.assertAlmostEqual(values[(beiru, "no_trees_share")], 75.0)  # 75 / (75+10+5+10)
        self.assertEqual(values[(pernambues, "street_lighting_share")], 100.0)
        self.assertEqual(values[(beiru, "female_population_share")], 60.0)  # 60 / (40 + 60)
        self.assertEqual(values[(beiru, "child_population_share")], 30.0)  # (10+10+10) / 100
        self.assertEqual(values[(beiru, "elderly_population_share")], 10.0)  # (5+5) / 100
        self.assertEqual(values[(pernambues, "child_population_share")], 20.0)
        self.assertEqual(values[(pernambues, "elderly_population_share")], 20.0)  # (0+20) / 100
        self.assertEqual(values[(beiru, "literacy_rate_15_plus")], 95.0)  # 95 / (95 + 5)
        self.assertEqual(values[(pernambues, "literacy_rate_15_plus")], 100.0)

    def test_every_observation_has_a_source_year_and_note(self):
        observations, _, _ = self.collect()
        for observation in observations:
            self.assertEqual(observation.source_slug, "ibge-censo-2022")
            self.assertEqual(observation.year, 2022)
            self.assertTrue(observation.notes)

    def test_population_mismatch_between_files_is_a_warning_not_an_error(self):
        _, _, quality = self.collect()
        warnings = [c for c in quality.checks if c.status == "aviso" and c.title.startswith("População")]
        self.assertEqual(len(warnings), 1)  # Beiru: 40000 (básico) vs 38323 (demografia)
        self.assertIn("Beiru", warnings[0].title)

    def test_wrong_neighborhood_name_is_rejected(self):
        write_csv(
            self.files["basico"],
            ["CD_BAIRRO", "NM_BAIRRO", "AREA_KM2", "v0001"],
            [[BEIRU[0], "Nome trocado", "1", "1"]],
        )
        with self.assertRaisesRegex(ValueError, "não corresponde"):
            read_bairro_csv(self.files["basico"])

    def test_missing_neighborhood_is_reported(self):
        write_csv(
            self.files["basico"],
            ["CD_BAIRRO", "NM_BAIRRO", "AREA_KM2", "v0001"],
            [[*BEIRU, "1", "1"]],
        )
        with self.assertRaisesRegex(ValueError, "Pernambués"):
            read_bairro_csv(self.files["basico"])

    def test_missing_variable_column_is_reported(self):
        write_csv(
            self.files["renda"],
            ["CD_BAIRRO", "NM_BAIRRO", "V06001"],
            [[*BEIRU, "1"], [*PERNAMBUES, "1"]],
        )
        with self.assertRaisesRegex(ValueError, "V06002|V06004"):
            self.collect()


class EpeTests(unittest.TestCase):
    HEADER = [
        "Data", "TipoConsumidor", "Sistema", "UF", "Setor Econômico - N1", "Setor Econômico - N2",
        "Consumidores", "Consumo",
    ]

    def rows_for_year(self, year: int, months: range = range(1, 13), base: int = 100) -> list[list[object]]:
        rows: list[list[object]] = []
        for month in months:
            date = f"{year}{month:02d}01"
            rows.append([date, "Cativo", "Nordeste", "BA", "Residencial", "Convencional (Excepto Baixa Renda)", base, 10])
            rows.append([date, "Cativo", "Nordeste", "BA", "Residencial", "Baixa Renda", base // 4, 5])
            rows.append([date, "Cativo", "Nordeste", "BA", "Industrial", "TOTAL", 999, 999])
            rows.append([date, "Cativo", "Sul", "RS", "Residencial", "TOTAL", 999, 999])
        return rows

    def test_annual_aggregation_filters_bahia_residential(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = [self.HEADER, *self.rows_for_year(2024)]
            quality = Quality()
            observations = epe_observations(make_xlsx(Path(directory) / "e.xlsx", {"Sheet1": rows}), quality)
        values = {o.indicator_key: o.value for o in observations}
        self.assertEqual(values["residential_consumers"], 125.0)  # só dezembro: 100 + 25
        self.assertEqual(values["residential_energy_consumption"], 180.0)  # 12 x (10 + 5)
        self.assertEqual(values["social_tariff_consumers_share"], 20.0)  # 25 / 125
        self.assertEqual(values["residential_consumption_per_consumer"], 120.0)  # 180 x 1000 / 125 / 12
        self.assertTrue(all(o.territory_code == "29" and o.source_slug == "epe-anuario" for o in observations))

    def test_incomplete_year_has_no_annual_consumption_and_is_flagged(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = [self.HEADER, *self.rows_for_year(2024), *self.rows_for_year(2025, range(1, 7))]
            quality = Quality()
            observations = epe_observations(make_xlsx(Path(directory) / "e.xlsx", {"Sheet1": rows}), quality)
        keys_2025 = {o.indicator_key for o in observations if o.year == 2025}
        self.assertEqual(keys_2025, set())
        self.assertIn("anos incompletos", " ".join(c.title for c in quality.checks))

    def test_blank_cells_are_zero_and_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = [self.HEADER, *self.rows_for_year(2013)]
            rows.append(["20130101", "Cativo", "Nordeste", "BA", "Residencial", "Baixa Renda", 3])  # sem consumo
            quality = Quality()
            observations = epe_observations(make_xlsx(Path(directory) / "e.xlsx", {"Sheet1": rows}), quality)
        self.assertTrue(observations)
        self.assertIn("células vazias", " ".join(c.title for c in quality.checks))

    def test_tariff_jump_is_flagged(self):
        with tempfile.TemporaryDirectory() as directory:
            rows = [self.HEADER, *self.rows_for_year(2014, base=100)]
            for month in range(1, 13):  # 2015: baixa renda passa de 20% para 50% do total
                date = f"2015{month:02d}01"
                rows.append([date, "Cativo", "Nordeste", "BA", "Residencial", "Convencional (Excepto Baixa Renda)", 50, 1])
                rows.append([date, "Cativo", "Nordeste", "BA", "Residencial", "Baixa Renda", 50, 1])
            quality = Quality()
            epe_observations(make_xlsx(Path(directory) / "e.xlsx", {"Sheet1": rows}), quality)
        self.assertIn("saltos", " ".join(c.title for c in quality.checks))


class IvsTests(unittest.TestCase):
    HEADER = [
        "municipio", "ano", "label_cor", "label_sexo", "label_sit_dom",
        "ivs", "ivs_infraestrutura_urbana", "ivs_capital_humano", "ivs_renda_e_trabalho",
    ]

    def test_total_rows_for_salvador_with_mixed_decimal_formats(self):
        total = ["Total Cor", "Total Sexo", "Total Situação de Domicílio"]
        rows = [
            self.HEADER,
            ["2927408", 2010, *total, 0.35, "0,426", "0,300", "0,324"],
            ["2927408", 2000, *total, "0.449000", "0,456", "0,439", "0,451"],
            ["2927408", 2010, "Branco", *total[1:], 0.9, "0,9", "0,9", "0,9"],  # desagregação: ignorada
            ["2905701", 2010, *total, 0.1, "0,1", "0,1", "0,1"],  # outro município: ignorado
        ]
        with tempfile.TemporaryDirectory() as directory:
            quality = Quality()
            path = make_xlsx(Path(directory) / "i.xlsx", {"Dicionário": [["x"]], "Município": rows})
            observations = ivs_observations(path, quality)
        values = {(o.year, o.indicator_key): o.value for o in observations}
        self.assertEqual(len(observations), 8)
        self.assertEqual(values[(2010, "ivs")], 0.35)
        self.assertEqual(values[(2010, "ivs_urban_infrastructure")], 0.426)
        self.assertEqual(values[(2000, "ivs_income_work")], 0.451)
        self.assertTrue(all(o.territory_code == "2927408" for o in observations))

    def test_value_above_one_is_rejected(self):
        total = ["Total Cor", "Total Sexo", "Total Situação de Domicílio"]
        rows = [self.HEADER, ["2927408", 2010, *total, 1.5, "0,1", "0,1", "0,1"]]
        with tempfile.TemporaryDirectory() as directory:
            path = make_xlsx(Path(directory) / "i.xlsx", {"Município": rows})
            with self.assertRaisesRegex(ValueError, "fora de 0 a 1"):
                ivs_observations(path, Quality())


class ScaleTests(unittest.TestCase):
    def test_state_indicator_cannot_be_attached_to_a_neighborhood(self):
        wrong = Observation("2927408018", "residential_consumers", "epe-anuario", 2024, 1.0, "x")
        with self.assertRaisesRegex(ValueError, "escala state"):
            validate_scales([wrong])

    def test_municipal_indicator_cannot_be_attached_to_a_neighborhood(self):
        wrong = Observation("2927408117", "ivs", "ipea-atlas-ivs", 2010, 0.3, "x")
        with self.assertRaisesRegex(ValueError, "escala municipality"):
            validate_scales([wrong])

    def test_unknown_indicator_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "sem escala"):
            validate_scales([Observation("29", "inexistente", "epe-anuario", 2024, 1.0, "x")])

    def test_scale_table_has_the_24_indicators_of_this_etl(self):
        self.assertEqual(len(INDICATOR_SCALE), 24)


class FakeClient(SupabaseRest):
    """Cliente falso: registra as chamadas, sem rede."""

    def __init__(self, known: dict[str, dict[str, str]]):
        super().__init__("http://localhost", "chave-de-teste")
        self.known = known
        self.upserts: list[list[dict]] = []
        self.patches: list[tuple[dict, dict]] = []

    def id_map(self, table, key_column, keys):
        return {k: f"{table}-{k}" for k in keys if k in self.known[table]}

    def upsert(self, table, conflict, records):
        self.upserts.append(records)
        return len(records)

    def patch(self, table, filters, body):
        self.patches.append((filters, body))


class LoadTests(unittest.TestCase):
    OBS = [
        Observation("2927408018", "territory_area_km2", "ibge-censo-2022", 2022, 1.636208, "n"),
        Observation("29", "residential_consumers", "epe-anuario", 2024, 6077209.0, "n"),
    ]

    def known(self, indicators):
        return {
            "territories": {"2927408018": 1, "29": 1},
            "sources": {"ibge-censo-2022": 1, "epe-anuario": 1},
            "indicators": {k: 1 for k in indicators},
        }

    def test_load_upserts_and_marks_indicators_available(self):
        client = FakeClient(self.known(["territory_area_km2", "residential_consumers"]))
        written = load_observations(client, self.OBS)
        self.assertEqual(written, 2)
        row = client.upserts[0][0]
        self.assertEqual(
            set(row), {"territory_id", "indicator_id", "source_id", "year", "value", "notes"}
        )
        self.assertEqual(client.patches[0][1], {"availability": "available"})
        self.assertIn("residential_consumers", client.patches[0][0]["indicator_key"])

    def test_missing_indicator_asks_for_the_migration(self):
        client = FakeClient(self.known(["territory_area_km2"]))
        with self.assertRaisesRegex(RuntimeError, "20261202_catalog_alignment"):
            load_observations(client, self.OBS)
        self.assertEqual(client.upserts, [])


@unittest.skipUnless(
    all(any(DEFAULT_DATA_DIR.glob(pattern)) for pattern in FILE_PATTERNS.values()),
    "dados_brutos/ não está completo nesta máquina",
)
class RealDataTests(unittest.TestCase):
    """Confere os valores do catálogo (docs/catalogo_indicadores.md) contra os arquivos oficiais."""

    @classmethod
    def setUpClass(cls):
        cls.quality = Quality()
        cls.observations = collect_observations(DEFAULT_DATA_DIR, ["ibge", "epe", "ivs"], cls.quality)
        cls.values = {(o.territory_code, o.indicator_key, o.year): o.value for o in cls.observations}

    def test_counts(self):
        self.assertEqual(len(self.observations), 100)
        self.assertEqual(len({o.indicator_key for o in self.observations}), 24)

    def test_catalog_values_for_the_neighborhoods(self):
        beiru, pernambues = "2927408018", "2927408117"
        v = self.values
        self.assertAlmostEqual(v[(beiru, "population_density", 2022)], 23425.51, places=1)
        self.assertAlmostEqual(v[(pernambues, "population_density", 2022)], 16388.42, places=1)
        self.assertEqual(v[(beiru, "responsible_income_mean", 2022)], 2035.87)
        self.assertEqual(v[(pernambues, "responsible_income_mean", 2022)], 2316.25)
        self.assertEqual(v[(beiru, "responsible_income_median", 2022)], 1212.0)
        self.assertAlmostEqual(v[(beiru, "sewage_network_share", 2022)], 97.97, places=2)
        self.assertAlmostEqual(v[(pernambues, "sewage_network_share", 2022)], 98.49, places=2)
        self.assertAlmostEqual(v[(beiru, "street_lighting_share", 2022)], 97.81, places=2)
        self.assertAlmostEqual(v[(pernambues, "street_lighting_share", 2022)], 99.40, places=2)
        self.assertAlmostEqual(v[(beiru, "no_trees_share", 2022)], 74.60, places=2)
        self.assertAlmostEqual(v[(pernambues, "no_trees_share", 2022)], 65.63, places=2)

    def test_catalog_values_for_bahia_and_salvador(self):
        v = self.values
        self.assertEqual(v[("29", "residential_consumers", 2024)], 6077209.0)
        self.assertAlmostEqual(v[("29", "social_tariff_consumers_share", 2024)], 29.44, places=2)
        self.assertAlmostEqual(v[("29", "residential_consumption_per_consumer", 2024)], 111.92, places=2)
        self.assertEqual(v[("2927408", "ivs", 2010)], 0.35)
        self.assertEqual(v[("2927408", "ivs", 2000)], 0.449)


if __name__ == "__main__":
    unittest.main()
