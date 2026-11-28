#!/usr/bin/env python3
"""Import the two target neighborhoods' population from the IBGE CSV into Supabase."""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zipfile import BadZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CSV = ROOT / "dados_brutos" / "Agregados_por_bairros_basico_BR.csv"
DEFAULT_WORKBOOK = ROOT / "dados_brutos" / "Pernambues_TancredoNeves_Censo2022.xlsx"
YEAR = 2022
SOURCE = {
    "source_slug": "ibge-censo-2022",
    "name": "Censo Demográfico 2022",
    "institution": "IBGE",
    "source_url": (
        "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/"
        "Agregados_por_Setores_Censitarios/Agregados_por_Bairro_csv/"
    ),
    "data_level": "neighborhood",
}
INDICATOR = {
    "indicator_key": "population_resident",
    "name": "População residente",
    "description": "Total de moradores residentes no território.",
    "unit": "pessoas",
    "dimension": "demografica",
    "methodology": "Valor v0001 do agregado por bairro do Censo Demográfico 2022.",
    "is_derived": False,
}
TARGETS = {
    "2927408018": "Beiru / Tancredo Neves",
    "2927408117": "Pernambués",
}
WORKBOOK_INDICATORS = [
      {
          "indicator_key": "population_resident",
          "name": "População residente",
          "description": "Total de moradores residentes no território.",
          "unit": "pessoas",
          "dimension": "demografica",
          "methodology": "IBGE Censo 2022; valor da aba Resumo da planilha consolidada.",
          "is_derived": False,
      },
      {
          "indicator_key": "occupied_private_dwellings",
          "name": "Domicílios particulares permanentes ocupados",
          "description": "Total de domicílios particulares permanentes ocupados.",
          "unit": "domicílios",
          "dimension": "demografica",
          "methodology": "Variável V00001 da fonte IBGE indicada na planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "residents_in_occupied_dwellings",
          "name": "Moradores em domicílios ocupados",
          "description": "Moradores em domicílios particulares permanentes ocupados.",
          "unit": "pessoas",
          "dimension": "demografica",
          "methodology": "Variável V00005 da fonte IBGE indicada na planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "average_residents_per_dwelling",
          "name": "Média de moradores por domicílio",
          "description": "Moradores em domicílios ocupados divididos pelo número de domicílios.",
          "unit": "pessoas/domicílio",
          "dimension": "demografica",
          "methodology": "Indicador derivado: moradores em domicílios ocupados / domicílios ocupados.",
          "is_derived": True,
      },
      {
          "indicator_key": "water_supply_network_share",
          "name": "Abastecimento pela rede geral",
          "description": "Percentual de moradores em domicílios ocupados com abastecimento pela rede geral.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Variável V00508; percentual sobre respostas válidas da planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "piped_water_inside_dwelling_share",
          "name": "Água encanada dentro do domicílio",
          "description": "Percentual de moradores em domicílios ocupados com água encanada dentro do domicílio.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Variável V00540; percentual sobre respostas válidas da planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "waste_collection_at_door_share",
          "name": "Lixo coletado no domicílio",
          "description": "Percentual de moradores cujo lixo é coletado no domicílio.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Variável V00612; percentual sobre respostas válidas da planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "waste_collection_container_share",
          "name": "Lixo depositado em caçamba",
          "description": "Percentual de moradores cujo lixo é depositado em caçamba de serviço de limpeza.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Variável V00613; percentual sobre respostas válidas da planilha.",
          "is_derived": False,
      },
      {
          "indicator_key": "waste_collection_share",
          "name": "Coleta total de resíduos",
          "description": "Percentual de moradores com lixo coletado no domicílio ou depositado em caçamba.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Soma das variáveis V00612 e V00613 sobre respostas válidas de destino do lixo.",
          "is_derived": True,
      },
      {
          "indicator_key": "waste_disposal_public_space_share",
          "name": "Descarte em área pública",
          "description": "Percentual de moradores cujo lixo é jogado em terreno baldio, encosta ou área pública.",
          "unit": "%",
          "dimension": "habitacional",
          "methodology": "Variável V00616; percentual sobre respostas válidas da planilha.",
          "is_derived": False,
      },
]
WATER_VARIABLES = {6: "V00508", 17: "V00540", 23: "V00612", 24: "V00613", 27: "V00616"}


def parse_decimal(raw_value: str | None, field_name: str) -> Decimal | None:
    """Parse the CSV's Brazilian decimal notation; missing values stay explicit."""
    value = (raw_value or "").strip()
    if not value or value == ".":
        return None
    try:
        return Decimal(value.replace(".", "").replace(",", ".")) if "," in value else Decimal(value)
    except InvalidOperation as error:
        raise ValueError(f"Valor inválido em {field_name}: {raw_value!r}") from error


def read_target_rows(csv_path: Path) -> list[dict[str, Any]]:
    """Read only the two specified Salvador neighborhoods and documented fields."""
    found: dict[str, dict[str, Any]] = {}
    with csv_path.open("r", encoding="cp1252", newline="") as source_file:
        reader = csv.DictReader(source_file, delimiter=";")
        required_fields = {"CD_BAIRRO", "NM_BAIRRO", "CD_MUN", "CD_UF", "AREA_KM2", "v0001"}
        missing_fields = required_fields.difference(reader.fieldnames or [])
        if missing_fields:
            raise ValueError(f"O CSV não possui as colunas esperadas: {', '.join(sorted(missing_fields))}")

        for row in reader:
            code = (row.get("CD_BAIRRO") or "").strip()
            if code not in TARGETS or row.get("CD_MUN") != "2927408" or row.get("CD_UF") != "29":
                continue
            if row.get("NM_BAIRRO", "").strip() != TARGETS[code]:
                raise ValueError(f"O código IBGE {code} não corresponde ao bairro esperado.")

            population = parse_decimal(row.get("v0001"), "v0001")
            area = parse_decimal(row.get("AREA_KM2"), "AREA_KM2")
            if population is None or population < 0 or population != population.to_integral_value():
                raise ValueError(f"População ausente ou inválida para {TARGETS[code]}.")
            if area is None or area <= 0:
                raise ValueError(f"Área ausente ou inválida para {TARGETS[code]}.")
            found[code] = {
                "code_ibge": code,
                "name": TARGETS[code],
                "territory_type": "neighborhood",
                "area_km2": float(area),
                "parent_code": "2927408",
                "population": int(population),
            }

    missing_targets = set(TARGETS).difference(found)
    if missing_targets:
        missing_names = ", ".join(TARGETS[code] for code in sorted(missing_targets))
        raise ValueError(f"O CSV não contém os bairros esperados: {missing_names}")
    return [found[code] for code in TARGETS]


def parse_excel_count(value: Any, cell: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"Valor ausente ou não numérico na célula {cell}.")
    parsed = Decimal(str(value))
    if not parsed.is_finite() or parsed < 0 or parsed != parsed.to_integral_value():
        raise ValueError(f"Contagem inválida na célula {cell}.")
    return int(parsed)


def read_workbook_observations(workbook_path: Path) -> list[dict[str, Any]]:
    """Extract documented IBGE neighborhood metrics and retain their denominators."""
    workbook = load_workbook(workbook_path, read_only=True, data_only=True)
    try:
        expected_sheets = {"Resumo", "Água e Lixo"}
        if not expected_sheets.issubset(workbook.sheetnames):
            raise ValueError("A planilha precisa conter as abas 'Resumo' e 'Água e Lixo'.")

        summary = workbook["Resumo"]
        water_and_waste = workbook["Água e Lixo"]
        targets = [
            {
                "code_ibge": "2927408018",
                "name": TARGETS["2927408018"],
                "summary_column": "B",
                "water_column": "B",
            },
            {
                "code_ibge": "2927408117",
                "name": TARGETS["2927408117"],
                "summary_column": "C",
                "water_column": "D",
            },
        ]
        expected_names = {"B4": TARGETS["2927408018"], "C4": TARGETS["2927408117"]}
        for cell, expected_name in expected_names.items():
            if str(summary[cell].value).strip() != expected_name:
                raise ValueError(f"A planilha não contém o território esperado em Resumo!{cell}.")

        for row, expected_variable in WATER_VARIABLES.items():
            actual_variable = str(water_and_waste[f"F{row}"].value).strip().upper()
            if actual_variable != expected_variable:
                raise ValueError(
                    f"Variável IBGE inesperada em Água e Lixo!F{row}: {actual_variable!r}."
                )

        observations: list[dict[str, Any]] = []
        for target in targets:
            summary_column = target["summary_column"]
            water_column = target["water_column"]
            dppo = parse_excel_count(summary[f"{summary_column}7"].value, f"Resumo!{summary_column}7")
            residents = parse_excel_count(summary[f"{summary_column}8"].value, f"Resumo!{summary_column}8")
            population = parse_excel_count(summary[f"{summary_column}6"].value, f"Resumo!{summary_column}6")
            if dppo == 0:
                raise ValueError(f"Não é possível calcular moradores por domicílio em {target['name']}.")

            metrics: list[tuple[str, float, str]] = [
                (
                    "population_resident",
                    population,
                    f"IBGE Censo 2022; aba Resumo, célula {summary_column}6.",
                ),
                (
                    "occupied_private_dwellings",
                    dppo,
                    f"Variável V00001 conforme fonte declarada; aba Resumo, célula {summary_column}7.",
                ),
                (
                    "residents_in_occupied_dwellings",
                    residents,
                    f"Variável V00005 conforme fonte declarada; aba Resumo, célula {summary_column}8.",
                ),
                (
                    "average_residents_per_dwelling",
                    float(Decimal(residents) / Decimal(dppo)),
                    f"Derivado de Resumo!{summary_column}8 / Resumo!{summary_column}7.",
                ),
            ]

            water_rows = range(6, 14)
            piped_rows = range(17, 20)
            waste_rows = range(23, 29)
            water_total = sum(
                parse_excel_count(water_and_waste[f"{water_column}{row}"].value, f"{water_column}{row}")
                for row in water_rows
            )
            piped_total = sum(
                parse_excel_count(water_and_waste[f"{water_column}{row}"].value, f"{water_column}{row}")
                for row in piped_rows
            )
            waste_total = sum(
                parse_excel_count(water_and_waste[f"{water_column}{row}"].value, f"{water_column}{row}")
                for row in waste_rows
            )
            if min(water_total, piped_total, waste_total) == 0:
                raise ValueError(f"Denominador sem respostas válidas para {target['name']}.")
            collected_total = sum(
                parse_excel_count(water_and_waste[f"{water_column}{row}"].value, f"{water_column}{row}")
                for row in (23, 24)
            )

            def percentage(numerator_row: int, denominator: int, description: str) -> tuple[float, str]:
                numerator = parse_excel_count(
                    water_and_waste[f"{water_column}{numerator_row}"].value,
                    f"{water_column}{numerator_row}",
                )
                variable = WATER_VARIABLES.get(numerator_row)
                variable_label = f"variável {variable}; " if variable else ""
                note = (
                    f"{description}: {numerator}/{denominator} moradores com resposta válida; "
                    f"{variable_label}aba Água e Lixo."
                )
                return float(Decimal(numerator) * 100 / Decimal(denominator)), note

            metrics.extend(
                [
                    ("water_supply_network_share", *percentage(6, water_total, "Abastecimento pela rede geral")),
                    ("piped_water_inside_dwelling_share", *percentage(17, piped_total, "Água encanada dentro do domicílio")),
                    ("waste_collection_at_door_share", *percentage(23, waste_total, "Coleta no domicílio")),
                    ("waste_collection_container_share", *percentage(24, waste_total, "Depósito em caçamba")),
                    (
                        "waste_collection_share",
                        float(Decimal(collected_total) * 100 / Decimal(waste_total)),
                        (
                            f"Coleta total: {collected_total}/{waste_total} moradores com resposta válida; "
                            "soma das variáveis V00612 e V00613."
                        ),
                    ),
                    ("waste_disposal_public_space_share", *percentage(27, waste_total, "Descarte em área pública")),
                ]
            )

            observations.extend(
                {
                    "code_ibge": target["code_ibge"],
                    "indicator_key": indicator_key,
                    "value": value,
                    "notes": notes,
                }
                for indicator_key, value, notes in metrics
            )
        return observations
    finally:
        workbook.close()


def upsert(
    supabase_url: str,
    service_key: str,
    table: str,
    conflict_column: str,
    records: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Upsert records through PostgREST and require a returned representation."""
    query = urlencode({"on_conflict": conflict_column})
    request = Request(
        f"{supabase_url.rstrip('/')}/rest/v1/{table}?{query}",
        data=json.dumps(records, ensure_ascii=False).encode("utf-8"),
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=30) as response:
            result = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Supabase rejeitou a importação ({error.code}): {details}") from error
    except URLError as error:
        raise RuntimeError(f"Não foi possível conectar ao Supabase: {error.reason}") from error
    except TimeoutError as error:
        raise RuntimeError("A conexão com o Supabase excedeu 30 segundos.") from error

    if not isinstance(result, list) or len(result) != len(records):
        raise RuntimeError(f"Resposta inesperada ao importar {table}; esperado {len(records)} registros.")
    return result


def import_csv(csv_path: Path, supabase_url: str, service_key: str) -> int:
    rows = read_target_rows(csv_path)

    states = upsert(
        supabase_url,
        service_key,
        "territories",
        "code_ibge",
        [{"code_ibge": "29", "name": "Bahia", "territory_type": "state"}],
    )
    municipalities = upsert(
        supabase_url,
        service_key,
        "territories",
        "code_ibge",
        [
            {
                "code_ibge": "2927408",
                "name": "Salvador",
                "territory_type": "municipality",
                "parent_id": states[0]["id"],
            }
        ],
    )
    territories = upsert(
        supabase_url,
        service_key,
        "territories",
        "code_ibge",
        [
            {
                "code_ibge": row["code_ibge"],
                "name": row["name"],
                "territory_type": row["territory_type"],
                "parent_id": municipalities[0]["id"],
                "area_km2": row["area_km2"],
            }
            for row in rows
        ],
    )
    sources = upsert(supabase_url, service_key, "sources", "source_slug", [SOURCE])
    indicators = upsert(supabase_url, service_key, "indicators", "indicator_key", [INDICATOR])

    territory_ids = {row["code_ibge"]: row["id"] for row in territories}
    observations = [
        {
            "territory_id": territory_ids[row["code_ibge"]],
            "indicator_id": indicators[0]["id"],
            "source_id": sources[0]["id"],
            "year": YEAR,
            "value": row["population"],
            "notes": "Importado da variável v0001 do agregado oficial por bairro.",
        }
        for row in rows
    ]
    upsert(
        supabase_url,
        service_key,
        "observations",
        "territory_id,indicator_id,source_id,year",
        observations,
    )
    return len(observations)


def import_workbook(workbook_path: Path, supabase_url: str, service_key: str) -> int:
    records = read_workbook_observations(workbook_path)
    territories = upsert(
        supabase_url,
        service_key,
        "territories",
        "code_ibge",
        [
            {
                "code_ibge": code,
                "name": name,
                "territory_type": "neighborhood",
            }
            for code, name in TARGETS.items()
        ],
    )
    sources = upsert(supabase_url, service_key, "sources", "source_slug", [SOURCE])
    indicators = upsert(
        supabase_url,
        service_key,
        "indicators",
        "indicator_key",
        WORKBOOK_INDICATORS,
    )
    territory_ids = {row["code_ibge"]: row["id"] for row in territories}
    indicator_ids = {row["indicator_key"]: row["id"] for row in indicators}
    observations = [
        {
            "territory_id": territory_ids[record["code_ibge"]],
            "indicator_id": indicator_ids[record["indicator_key"]],
            "source_id": sources[0]["id"],
            "year": YEAR,
            "value": record["value"],
            "notes": record["notes"],
        }
        for record in records
    ]
    upsert(
        supabase_url,
        service_key,
        "observations",
        "territory_id,indicator_id,source_id,year",
        observations,
    )
    return len(observations)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--workbook",
        type=Path,
        default=DEFAULT_WORKBOOK,
        help="Planilha consolidada fornecida para a importação.",
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=None,
        help="CSV opcional do IBGE para atualizar população e área.",
    )
    args = parser.parse_args()

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        print(
            "Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente. "
            "A chave service_role nunca deve ser usada no frontend.",
            file=sys.stderr,
        )
        return 2
    if not args.workbook.is_file():
        print(f"Planilha não encontrada: {args.workbook}", file=sys.stderr)
        return 2
    if args.csv is not None and not args.csv.is_file():
        print(f"Arquivo CSV não encontrado: {args.csv}", file=sys.stderr)
        return 2

    try:
        workbook_count = import_workbook(args.workbook, supabase_url, service_key)
        csv_count = import_csv(args.csv, supabase_url, service_key) if args.csv is not None else 0
    except (OSError, ValueError, RuntimeError, BadZipFile, InvalidFileException) as error:
        print(f"Falha na importação: {error}", file=sys.stderr)
        return 1
    print(
        f"Importação concluída: {workbook_count} observações da planilha ({YEAR})"
        + (f" e {csv_count} observações do CSV." if csv_count else ".")
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
