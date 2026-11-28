import csv
import shutil
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

from openpyxl import load_workbook

from import_census import (
    DEFAULT_WORKBOOK,
    parse_decimal,
    read_target_rows,
    read_workbook_observations,
)


class CensusImportTests(unittest.TestCase):
    def test_parse_decimal_handles_brazilian_csv_and_missing_values(self):
        self.assertEqual(parse_decimal("1,6362079", "area"), Decimal("1.6362079"))
        self.assertEqual(parse_decimal("38329", "population"), Decimal("38329"))
        self.assertIsNone(parse_decimal(".", "optional"))
        self.assertIsNone(parse_decimal("", "optional"))

    def test_read_target_rows_keeps_only_the_two_target_neighborhoods(self):
        with tempfile.TemporaryDirectory() as directory:
            csv_path = Path(directory) / "sample.csv"
            columns = ["CD_BAIRRO", "NM_BAIRRO", "CD_MUN", "CD_UF", "AREA_KM2", "v0001"]
            rows = [
                ["2927408018", "Beiru / Tancredo Neves", "2927408", "29", "1,6362079", "38329"],
                ["2927408117", "Pernambués", "2927408", "29", "3,2073876", "52564"],
                ["2927408001", "Other neighborhood", "2927408", "29", "1,0", "100"],
            ]
            with csv_path.open("w", encoding="cp1252", newline="") as output:
                writer = csv.writer(output, delimiter=";")
                writer.writerow(columns)
                writer.writerows(rows)

            imported = read_target_rows(csv_path)

        self.assertEqual([row["code_ibge"] for row in imported], ["2927408018", "2927408117"])
        self.assertEqual([row["population"] for row in imported], [38329, 52564])
        self.assertAlmostEqual(imported[0]["area_km2"], 1.6362079)

    def test_read_target_rows_reports_missing_neighborhoods(self):
        with tempfile.TemporaryDirectory() as directory:
            csv_path = Path(directory) / "sample.csv"
            with csv_path.open("w", encoding="cp1252", newline="") as output:
                writer = csv.writer(output, delimiter=";")
                writer.writerow(["CD_BAIRRO", "NM_BAIRRO", "CD_MUN", "CD_UF", "AREA_KM2", "v0001"])
                writer.writerow(["2927408018", "Beiru / Tancredo Neves", "2927408", "29", "1,0", "1"])

            with self.assertRaisesRegex(ValueError, "Pernambués"):
                read_target_rows(csv_path)

    def test_workbook_import_extracts_documented_ibge_metrics_only(self):
        observations = read_workbook_observations(DEFAULT_WORKBOOK)
        by_key = {}
        for observation in observations:
            by_key.setdefault(observation["indicator_key"], {})[
                observation["code_ibge"]
            ] = observation

        self.assertEqual(len(observations), 20)
        self.assertEqual(
            [by_key["population_resident"][code]["value"] for code in ("2927408018", "2927408117")],
            [38329, 52564],
        )
        self.assertEqual(
            [by_key["occupied_private_dwellings"][code]["value"] for code in ("2927408018", "2927408117")],
            [15454, 21561],
        )
        self.assertAlmostEqual(
            by_key["water_supply_network_share"]["2927408018"]["value"],
            38240 / 38264 * 100,
        )
        self.assertIn("V00508", by_key["water_supply_network_share"]["2927408018"]["notes"])
        self.assertNotIn("household_income", by_key)
        self.assertNotIn("street_lighting", by_key)

    def test_workbook_import_rejects_unexpected_ibge_variable_code(self):
        with tempfile.TemporaryDirectory() as directory:
            workbook_path = Path(directory) / "changed.xlsx"
            shutil.copyfile(DEFAULT_WORKBOOK, workbook_path)
            workbook = load_workbook(workbook_path)
            workbook["Água e Lixo"]["F6"] = "V99999"
            workbook.save(workbook_path)

            with self.assertRaisesRegex(ValueError, "Variável IBGE inesperada"):
                read_workbook_observations(workbook_path)


if __name__ == "__main__":
    unittest.main()
