#!/usr/bin/env python3
"""Importa os indicadores do catálogo (IBGE por bairro, EPE e IPEA) para o Supabase.

Complementa `import_census.py` (que carrega a planilha de apoio). Lê os arquivos
oficiais baixados em `dados_brutos/`, calcula os indicadores derivados com as
fórmulas de `docs/catalogo_indicadores.md` e grava em `observations` por upsert,
sem duplicar. Usa só a biblioteca padrão.

Uso:
    python Etl/import_catalog.py --dry-run --report docs/relatorio_qualidade_etl.md
    python Etl/import_catalog.py            # exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY

A migration `database/migrations/20261202_catalog_alignment.sql` precisa estar
aplicada: ela cadastra os indicadores e o gatilho que impede gravar um indicador
em território de escala diferente da dele.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from typing import Any, Iterator
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA_DIR = ROOT / "dados_brutos"

CENSUS_YEAR = 2022
BAHIA_CODE = "29"
SALVADOR_CODE = "2927408"
TARGETS = {
    "2927408018": "Beiru / Tancredo Neves",
    "2927408117": "Pernambués",
}
TERRITORY_TYPES = {
    BAHIA_CODE: "state",
    SALVADOR_CODE: "municipality",
    **{code: "neighborhood" for code in TARGETS},
}
MINIMUM_WAGE_2022 = Decimal("1212")

SOURCE_IBGE = "ibge-censo-2022"
SOURCE_EPE = "epe-anuario"
SOURCE_IPEA = "ipea-atlas-ivs"

# Escala de cada indicador; deve coincidir com `indicators.geographic_scale` no banco.
INDICATOR_SCALE = {
    "territory_area_km2": "neighborhood",
    "population_density": "neighborhood",
    "responsible_income_mean": "neighborhood",
    "responsible_income_median": "neighborhood",
    "median_income_minimum_wage_ratio": "neighborhood",
    "sewage_network_share": "neighborhood",
    "sewage_inadequate_share": "neighborhood",
    "street_lighting_share": "neighborhood",
    "paved_street_share": "neighborhood",
    "storm_drain_share": "neighborhood",
    "sidewalk_share": "neighborhood",
    "no_trees_share": "neighborhood",
    "female_population_share": "neighborhood",
    "child_population_share": "neighborhood",
    "elderly_population_share": "neighborhood",
    "literacy_rate_15_plus": "neighborhood",
    "residential_consumers": "state",
    "social_tariff_consumers_share": "state",
    "residential_energy_consumption": "state",
    "residential_consumption_per_consumer": "state",
    "ivs": "municipality",
    "ivs_urban_infrastructure": "municipality",
    "ivs_human_capital": "municipality",
    "ivs_income_work": "municipality",
}

IVS_COLUMNS = {
    "ivs": "ivs",
    "ivs_infraestrutura_urbana": "ivs_urban_infrastructure",
    "ivs_capital_humano": "ivs_human_capital",
    "ivs_renda_e_trabalho": "ivs_income_work",
}

# Arquivos esperados (padrões relativos a --data-dir). Cada padrão deve achar um só arquivo.
FILE_PATTERNS = {
    "basico": "ibge_bairros/*bairros_basico_BR*.csv",
    "domicilio1": "ibge_bairros/*caracteristicas_domicilio1_BR*.csv",
    "domicilio3": "ibge_bairros/*caracteristicas_domicilio3_BR*.csv",
    "demografia": "ibge_bairros/*bairros_demografia_BR*.csv",
    "alfabetizacao": "ibge_bairros/*bairros_alfabetizacao_BR*.csv",
    "renda": "ibge_bairros/renda/*renda_responsavel_BR*.csv",
    "entorno": "ibge_bairros/entorno/*entorno_moradores_BR*.csv",
    "epe": "epe/dados_brutos_anuario_epe.xlsx",
    "ivs": "ipea_ivs/atlasivs_dadosbrutos_Salvador_v2.xlsx",
}
GROUPS = {
    "ibge": ("basico", "domicilio1", "domicilio3", "demografia", "alfabetizacao", "renda", "entorno"),
    "epe": ("epe",),
    "ivs": ("ivs",),
}


@dataclass(frozen=True)
class Observation:
    territory_code: str
    indicator_key: str
    source_slug: str
    year: int
    value: float
    notes: str


@dataclass
class Check:
    status: str  # "ok" ou "aviso"
    title: str
    detail: str


@dataclass
class Quality:
    checks: list[Check] = field(default_factory=list)

    def ok(self, title: str, detail: str = "") -> None:
        self.checks.append(Check("ok", title, detail))

    def warn(self, title: str, detail: str = "") -> None:
        self.checks.append(Check("aviso", title, detail))


# --------------------------------------------------------------------------- números


def parse_number(raw: Any, field_name: str) -> Decimal | None:
    """Lê número em notação brasileira ('2035,87') ou ponto decimal ('0.35'); vazio vira None."""
    if raw is None:
        return None
    if isinstance(raw, Decimal):
        return raw
    value = str(raw).strip()
    if not value or value in {".", "X", "-"}:
        return None
    try:
        return Decimal(value.replace(".", "").replace(",", ".")) if "," in value else Decimal(value)
    except InvalidOperation as error:
        raise ValueError(f"Valor inválido em {field_name}: {raw!r}") from error


def required_number(raw: Any, field_name: str) -> Decimal:
    number = parse_number(raw, field_name)
    if number is None or not number.is_finite() or number < 0:
        raise ValueError(f"Valor ausente ou negativo em {field_name}: {raw!r}")
    return number


def to_float(number: Decimal) -> float:
    """Arredonda para 6 casas, a precisão de `observations.value` (numeric(20, 6))."""
    return float(number.quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP))


def percentage(numerator: Decimal, denominator: Decimal, label: str) -> Decimal:
    if denominator <= 0:
        raise ValueError(f"Denominador sem respostas válidas em {label}.")
    return numerator * 100 / denominator


# --------------------------------------------------------------------------- arquivos


def find_file(data_dir: Path, key: str) -> Path:
    matches = sorted(data_dir.glob(FILE_PATTERNS[key]))
    if not matches:
        raise FileNotFoundError(f"Arquivo não encontrado em {data_dir}: {FILE_PATTERNS[key]}")
    if len(matches) > 1:
        names = ", ".join(path.name for path in matches)
        raise ValueError(f"Mais de um arquivo para {FILE_PATTERNS[key]}: {names}")
    return matches[0]


def read_bairro_csv(path: Path) -> dict[str, dict[str, str]]:
    """Lê só os dois bairros-alvo, validando código e nome oficiais do IBGE."""
    found: dict[str, dict[str, str]] = {}
    with path.open("r", encoding="latin-1", newline="") as source_file:
        reader = csv.DictReader(source_file, delimiter=";")
        columns = set(reader.fieldnames or [])
        if not {"CD_BAIRRO", "NM_BAIRRO"}.issubset(columns):
            raise ValueError(f"{path.name}: faltam as colunas CD_BAIRRO e NM_BAIRRO.")
        for row in reader:
            code = (row.get("CD_BAIRRO") or "").strip()
            if code not in TARGETS:
                continue
            if (row.get("NM_BAIRRO") or "").strip() != TARGETS[code]:
                raise ValueError(f"{path.name}: o código {code} não corresponde ao bairro esperado.")
            if code in found:
                raise ValueError(f"{path.name}: o código {code} aparece mais de uma vez.")
            found[code] = row
    missing = [TARGETS[code] for code in TARGETS if code not in found]
    if missing:
        raise ValueError(f"{path.name}: bairros ausentes: {', '.join(missing)}")
    return found


def cell(row: dict[str, str], column: str, path: Path) -> Decimal:
    if column not in row:
        raise ValueError(f"{path.name}: coluna {column} ausente.")
    return required_number(row[column], f"{path.name}:{column}")


# --------------------------------------------------------------------------- xlsx (stdlib)

_M = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_PR = "http://schemas.openxmlformats.org/package/2006/relationships"


def normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).casefold().strip()


def _column_index(reference: str) -> int:
    index = 0
    for char in reference:
        if not char.isalpha():
            break
        index = index * 26 + (ord(char.upper()) - 64)
    return index - 1


def _shared_strings(archive: ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in archive.namelist():
        return []
    strings: list[str] = []
    with archive.open("xl/sharedStrings.xml") as handle:
        for _, element in ET.iterparse(handle):
            if element.tag == f"{{{_M}}}si":
                strings.append("".join(t.text or "" for t in element.iter(f"{{{_M}}}t")))
                element.clear()
    return strings


def _sheet_path(archive: ZipFile, sheet_name: str | None) -> str:
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    sheets = workbook.find(f"{{{_M}}}sheets")
    entries = list(sheets) if sheets is not None else []
    if not entries:
        raise ValueError("A planilha não tem abas.")
    chosen = entries[0]
    if sheet_name is not None:
        wanted = normalize(sheet_name)
        matches = [s for s in entries if normalize(s.get("name") or "") == wanted]
        if not matches:
            names = ", ".join(s.get("name") or "?" for s in entries)
            raise ValueError(f"Aba {sheet_name!r} não encontrada. Abas: {names}")
        chosen = matches[0]
    relation_id = chosen.get(f"{{{_R}}}id")
    relations = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    for relation in relations.findall(f"{{{_PR}}}Relationship"):
        if relation.get("Id") == relation_id:
            target = relation.get("Target") or ""
            return target.lstrip("/") if target.startswith("/") else f"xl/{target}"
    raise ValueError("Não foi possível localizar a aba no arquivo.")


def _cell_value(element: ET.Element, shared: list[str]) -> Any:
    kind = element.get("t")
    if kind == "inlineStr":
        return "".join(t.text or "" for t in element.iter(f"{{{_M}}}t"))
    value_element = element.find(f"{{{_M}}}v")
    if value_element is None or value_element.text is None:
        return None
    text = value_element.text
    if kind == "s":
        return shared[int(text)]
    if kind in {"str", "e"}:
        return text if kind == "str" else None
    if kind == "b":
        return text == "1"
    try:
        return Decimal(text)
    except InvalidOperation:
        return text


def iter_xlsx_rows(path: Path, sheet_name: str | None) -> Iterator[list[Any]]:
    """Percorre as linhas de uma aba sem carregar o arquivo inteiro (usa só a biblioteca padrão)."""
    try:
        with ZipFile(path) as archive:
            shared = _shared_strings(archive)
            sheet = _sheet_path(archive, sheet_name)
            with archive.open(sheet) as handle:
                for _, element in ET.iterparse(handle):
                    if element.tag != f"{{{_M}}}row":
                        continue
                    values: dict[int, Any] = {}
                    for cell_element in element.findall(f"{{{_M}}}c"):
                        values[_column_index(cell_element.get("r") or "A1")] = _cell_value(
                            cell_element, shared
                        )
                    element.clear()
                    if values:
                        yield [values.get(i) for i in range(max(values) + 1)]
    except BadZipFile as error:
        raise ValueError(f"{path.name} não é um arquivo xlsx válido.") from error


def _header_index(header: list[Any], required: list[str], path: Path) -> dict[str, int]:
    index = {normalize(str(name)): i for i, name in enumerate(header) if name is not None}
    missing = [name for name in required if name not in index]
    if missing:
        raise ValueError(f"{path.name}: colunas ausentes: {', '.join(missing)}")
    return index


def _value(row: list[Any], position: int) -> Any:
    """Valor da célula, ou None quando a linha termina antes (o xlsx omite células vazias no fim)."""
    return row[position] if position < len(row) else None


def _text(row: list[Any], position: int) -> str:
    return str(row[position]).strip() if position < len(row) and row[position] is not None else ""


# --------------------------------------------------------------------------- IBGE (bairro)


def ibge_observations(files: dict[str, Path], quality: Quality) -> list[Observation]:
    basico = read_bairro_csv(files["basico"])
    domicilio1 = read_bairro_csv(files["domicilio1"])
    domicilio3 = read_bairro_csv(files["domicilio3"])
    demografia = read_bairro_csv(files["demografia"])
    alfabetizacao = read_bairro_csv(files["alfabetizacao"])
    renda = read_bairro_csv(files["renda"])
    entorno = read_bairro_csv(files["entorno"])

    observations: list[Observation] = []

    def add(code: str, key: str, value: Decimal, notes: str) -> None:
        observations.append(Observation(code, key, SOURCE_IBGE, CENSUS_YEAR, to_float(value), notes))

    for code, name in TARGETS.items():
        # D5 e D6: área e densidade.
        area = cell(basico[code], "AREA_KM2", files["basico"])
        population = cell(basico[code], "v0001", files["basico"])
        if area <= 0:
            raise ValueError(f"Área inválida para {name}.")
        add(code, "territory_area_km2", area, "Campo AREA_KM2 do arquivo básico por bairro, Censo 2022.")
        add(
            code,
            "population_density",
            population / area,
            f"Derivado: v0001 / AREA_KM2 = {population} / {area} (arquivo básico).",
        )

        # E1, E2, E3: renda do responsável.
        mean = cell(renda[code], "V06004", files["renda"])
        median = cell(renda[code], "V06006", files["renda"])
        add(
            code,
            "responsible_income_mean",
            mean,
            "V06004: rendimento nominal médio mensal dos responsáveis com rendimento; não é renda per capita.",
        )
        add(code, "responsible_income_median", median, "V06006: rendimento nominal mediano mensal do responsável.")
        add(
            code,
            "median_income_minimum_wage_ratio",
            median / MINIMUM_WAGE_2022,
            f"Proxy: V06006 / salário mínimo de 2022 (R$ {MINIMUM_WAGE_2022}) = {median} / {MINIMUM_WAGE_2022}.",
        )

        # H7 e H8: esgotamento sanitário, em moradores (V00580 a V00587).
        sewage = {n: cell(domicilio3[code], f"V{n:05d}", files["domicilio3"]) for n in range(580, 588)}
        sewage_total = sum(sewage.values(), Decimal(0))
        add(
            code,
            "sewage_network_share",
            percentage(sewage[580], sewage_total, f"esgoto de {name}"),
            f"V00580 / soma de V00580 a V00587: {sewage[580]}/{sewage_total} moradores em DPPO.",
        )
        inadequate = sewage[583] + sewage[584] + sewage[585]
        add(
            code,
            "sewage_inadequate_share",
            percentage(inadequate, sewage_total, f"esgoto inadequado de {name}"),
            f"(V00583 + V00584 + V00585) / soma de V00580 a V00587: {inadequate}/{sewage_total} moradores.",
        )

        # U1 a U5: entorno dos domicílios (moradores), excluindo "não declarado".
        env = lambda n: cell(entorno[code], f"V{n:05d}", files["entorno"])  # noqa: E731
        for key, yes, no, label in (
            ("street_lighting_share", 5212, 5213, "iluminação pública"),
            ("paved_street_share", 5206, 5207, "via pavimentada"),
            ("storm_drain_share", 5209, 5210, "bueiro ou boca de lobo"),
            ("sidewalk_share", 5221, 5222, "calçada"),
        ):
            have, lack = env(yes), env(no)
            add(
                code,
                key,
                percentage(have, have + lack, f"{label} de {name}"),
                f"V0{yes} / (V0{yes} + V0{no}): {have}/{have + lack} moradores; exclui 'não declarado'.",
            )
        trees = {n: env(n) for n in range(5230, 5234)}
        no_trees_total = sum(trees.values(), Decimal(0))
        add(
            code,
            "no_trees_share",
            percentage(trees[5230], no_trees_total, f"arborização de {name}"),
            f"V05230 / soma de V05230 a V05233: {trees[5230]}/{no_trees_total} moradores; exclui 'não declarado'.",
        )

        # D7, D8, D9: composição por sexo e idade (arquivo de demografia).
        demo = lambda n: cell(demografia[code], f"V{n:05d}", files["demografia"])  # noqa: E731
        sex_total = demo(1007) + demo(1008)
        age_total = sum((demo(n) for n in range(1031, 1042)), Decimal(0))
        children = sum((demo(n) for n in (1031, 1032, 1033)), Decimal(0))
        elderly = demo(1040) + demo(1041)
        add(
            code,
            "female_population_share",
            percentage(demo(1008), sex_total, f"mulheres de {name}"),
            f"V01008 / (V01007 + V01008): {demo(1008)}/{sex_total} moradores.",
        )
        add(
            code,
            "child_population_share",
            percentage(children, age_total, f"0 a 14 anos de {name}"),
            f"(V01031 + V01032 + V01033) / soma de V01031 a V01041: {children}/{age_total} moradores.",
        )
        add(
            code,
            "elderly_population_share",
            percentage(elderly, age_total, f"60 anos ou mais de {name}"),
            f"(V01040 + V01041) / soma de V01031 a V01041: {elderly}/{age_total} moradores.",
        )

        # S1: taxa de alfabetização de 15 anos ou mais (arquivo de alfabetização).
        lit = lambda n: cell(alfabetizacao[code], f"V{n:05d}", files["alfabetizacao"])  # noqa: E731
        literate, illiterate = lit(900), lit(901)
        add(
            code,
            "literacy_rate_15_plus",
            percentage(literate, literate + illiterate, f"alfabetização de {name}"),
            f"V00900 / (V00900 + V00901): {literate}/{literate + illiterate} pessoas de 15 anos ou mais.",
        )
        by_age = sum((lit(n) for n in range(748, 761)), Decimal(0))
        if abs(by_age - literate) <= literate * Decimal("0.005"):
            quality.ok(
                f"Alfabetização por idade, {name}",
                f"Soma de V00748 a V00760 ({by_age}) confere com V00900 ({literate}) em até 0,5%.",
            )
        else:
            quality.warn(
                f"Alfabetização por idade, {name}",
                f"Soma de V00748 a V00760 = {by_age} e V00900 = {literate}.",
            )

        # Verificações de qualidade.
        households = cell(domicilio1[code], "V00001", files["domicilio1"])
        residents = cell(domicilio1[code], "V00005", files["domicilio1"])
        responsibles = cell(renda[code], "V06001", files["renda"])
        income_residents = cell(renda[code], "V06002", files["renda"])
        if responsibles == households and income_residents == residents:
            quality.ok(
                f"Renda x domicílios, {name}",
                f"V06001 = V00001 ({households}) e V06002 = V00005 ({residents}).",
            )
        else:
            quality.warn(
                f"Renda x domicílios, {name}",
                f"V06001={responsibles} vs V00001={households}; V06002={income_residents} vs V00005={residents}.",
            )
        demography_total = cell(demografia[code], "V01006", files["demografia"])
        if demography_total == population:
            quality.ok(f"População, {name}", f"v0001 = V01006 = {population}.")
        else:
            quality.warn(
                f"População, {name}",
                f"v0001 (básico) = {population} e V01006 (demografia) = {demography_total}; "
                f"diferença de {population - demography_total} no próprio IBGE. Usa-se v0001.",
            )
        coverage = sewage_total * 100 / residents
        quality.ok(
            f"Cobertura do esgoto, {name}",
            f"As respostas de esgoto somam {sewage_total} de {residents} moradores em DPPO ({coverage:.2f}%).",
        )
        env_base = env(5200)
        env_valid = env(5212) + env(5213)
        quality.ok(
            f"Cobertura do entorno, {name}",
            f"Moradores em setores com entorno aplicado: {env_base}; com iluminação declarada: {env_valid}.",
        )

    quality.ok("Bairros-alvo", "Os 2 bairros foram encontrados, com código e nome oficiais, nos 7 arquivos do IBGE.")
    return observations


# --------------------------------------------------------------------------- EPE (Bahia)


def epe_observations(path: Path, quality: Quality) -> list[Observation]:
    rows = iter_xlsx_rows(path, None)
    header = next(rows, None)
    if header is None:
        raise ValueError(f"{path.name} está vazio.")
    required = [
        "data",
        "uf",
        "setor economico - n1",
        "setor economico - n2",
        "consumidores",
        "consumo",
    ]
    index = _header_index(header, required, path)

    consumers = defaultdict(Decimal)
    social_tariff = defaultdict(Decimal)
    consumption = defaultdict(Decimal)
    months: dict[int, set[int]] = defaultdict(set)
    blanks: dict[int, int] = defaultdict(int)
    matched = 0
    for row in rows:
        if _text(row, index["uf"]) != "BA" or _text(row, index["setor economico - n1"]) != "Residencial":
            continue
        date = _text(row, index["data"])
        if len(date) != 8 or not date.isdigit():
            raise ValueError(f"{path.name}: data inesperada {date!r}.")
        year, month = int(date[:4]), int(date[4:6])
        matched += 1
        months[year].add(month)
        consumo_raw = _value(row, index["consumo"])
        count_raw = _value(row, index["consumidores"])
        if consumo_raw is None or count_raw is None:
            blanks[year] += 1
        # Célula vazia vira zero (são categorias muito pequenas); a ocorrência vai ao relatório.
        consumption[year] += required_number(consumo_raw if consumo_raw is not None else 0, "Consumo")
        if month == 12:
            count = required_number(count_raw if count_raw is not None else 0, "Consumidores")
            consumers[year] += count
            if _text(row, index["setor economico - n2"]).startswith("Baixa Renda"):
                social_tariff[year] += count
    if not matched:
        raise ValueError(f"{path.name}: nenhuma linha de Bahia/Residencial.")

    observations: list[Observation] = []
    shares: dict[int, Decimal] = {}

    def add(key: str, year: int, value: Decimal, notes: str) -> None:
        observations.append(Observation(BAHIA_CODE, key, SOURCE_EPE, year, to_float(value), notes))

    partial: list[str] = []
    for year in sorted(months):
        complete = len(months[year]) == 12
        has_december = 12 in months[year]
        if not complete:
            partial.append(f"{year} ({len(months[year])} meses)")
        if complete:
            add(
                "residential_energy_consumption",
                year,
                consumption[year],
                "Soma dos 12 meses, classe Residencial, UF BA (EPE). Unidade MWh deduzida do valor.",
            )
        if has_december and consumers[year] > 0:
            add(
                "residential_consumers",
                year,
                consumers[year],
                "Unidades consumidoras residenciais da Bahia em dezembro (EPE).",
            )
            share = percentage(social_tariff[year], consumers[year], f"tarifa social {year}")
            shares[year] = share
            add(
                "social_tariff_consumers_share",
                year,
                share,
                f"Subclasse Baixa Renda / total em dezembro: {social_tariff[year]}/{consumers[year]}. "
                "Há mudanças de critério na série; não ler como tendência.",
            )
            if complete:
                add(
                    "residential_consumption_per_consumer",
                    year,
                    consumption[year] * 1000 / consumers[year] / 12,
                    "Consumo anual em MWh x 1.000 / consumidores em dezembro / 12 (kWh por mês).",
                )

    first, last = min(months), max(months)
    quality.ok("EPE, cobertura", f"Bahia/Residencial: {matched} linhas, anos {first} a {last}.")
    if blanks:
        quality.warn(
            "EPE, células vazias",
            "Linhas de Bahia/Residencial com consumo ou consumidores em branco, tratadas como zero: "
            + ", ".join(f"{year} ({count})" for year, count in sorted(blanks.items()))
            + ". São categorias muito pequenas; os anos de 2015 em diante não têm vazios.",
        )
    if partial:
        quality.warn("EPE, anos incompletos", "Sem consumo anual e derivados: " + ", ".join(partial) + ".")
    jumps = [
        f"{y - 1} para {y} ({shares[y - 1]:.1f}% para {shares[y]:.1f}%)"
        for y in sorted(shares)
        if y - 1 in shares and abs(shares[y] - shares[y - 1]) >= 8
    ]
    if jumps:
        quality.warn(
            "EPE, saltos na tarifa social",
            "Variações de 8 pontos percentuais ou mais: " + "; ".join(jumps) + ". Parecem mudanças de critério.",
        )
    return observations


# --------------------------------------------------------------------------- IPEA (Salvador)


def ivs_observations(path: Path, quality: Quality) -> list[Observation]:
    rows = iter_xlsx_rows(path, "Município")
    header = next(rows, None)
    if header is None:
        raise ValueError(f"{path.name}: aba Município vazia.")
    index = _header_index(
        header,
        ["municipio", "ano", "label_cor", "label_sexo", "label_sit_dom", *IVS_COLUMNS],
        path,
    )
    observations: list[Observation] = []
    seen: set[int] = set()
    for row in rows:
        if _text(row, index["municipio"]) != SALVADOR_CODE:
            continue
        if not all(_text(row, index[c]).startswith("Total") for c in ("label_cor", "label_sexo", "label_sit_dom")):
            continue
        year = int(required_number(_value(row, index["ano"]), "ano"))
        if year in seen:
            raise ValueError(f"{path.name}: ano {year} duplicado para Salvador.")
        seen.add(year)
        for column, key in IVS_COLUMNS.items():
            value = required_number(_value(row, index[column]), f"{column} {year}")
            if value > 1:
                raise ValueError(f"{path.name}: {column} {year} fora de 0 a 1: {value}")
            observations.append(
                Observation(
                    SALVADOR_CODE,
                    key,
                    SOURCE_IPEA,
                    year,
                    to_float(value),
                    f"Atlas IVS, aba Município, Salvador, linha Total; Censo {year}. Escala municipal.",
                )
            )
    if not seen:
        raise ValueError(f"{path.name}: nenhuma linha Total de Salvador na aba Município.")
    quality.ok("IVS, cobertura", f"Salvador, linha Total, anos {', '.join(map(str, sorted(seen)))}.")
    quality.warn(
        "IVS, formatos numéricos",
        "A planilha mistura ponto e vírgula decimal; ambos foram lidos e os valores ficam entre 0 e 1.",
    )
    return observations


# --------------------------------------------------------------------------- orquestração


def validate_scales(observations: list[Observation]) -> None:
    """Espelha o gatilho do banco: a escala do indicador deve ser a do território."""
    for observation in observations:
        scale = INDICATOR_SCALE.get(observation.indicator_key)
        territory_type = TERRITORY_TYPES.get(observation.territory_code)
        if scale is None:
            raise ValueError(f"Indicador sem escala declarada: {observation.indicator_key}")
        if scale != territory_type:
            raise ValueError(
                f"{observation.indicator_key} tem escala {scale} e não pode ser gravado "
                f"para o território {observation.territory_code} ({territory_type})."
            )
        if observation.value < 0:
            raise ValueError(f"Valor negativo em {observation.indicator_key}.")


def collect_observations(
    data_dir: Path, groups: list[str], quality: Quality
) -> list[Observation]:
    observations: list[Observation] = []
    for group in groups:
        files = {key: find_file(data_dir, key) for key in GROUPS[group]}
        if group == "ibge":
            observations += ibge_observations(files, quality)
        elif group == "epe":
            observations += epe_observations(files["epe"], quality)
        elif group == "ivs":
            observations += ivs_observations(files["ivs"], quality)
    validate_scales(observations)
    seen: set[tuple[str, str, str, int]] = set()
    for obs in observations:
        natural_key = (obs.territory_code, obs.indicator_key, obs.source_slug, obs.year)
        if natural_key in seen:
            raise ValueError(f"Observação duplicada: {natural_key}")
        seen.add(natural_key)
    return observations


# --------------------------------------------------------------------------- Supabase


class SupabaseRest:
    def __init__(self, url: str, service_key: str) -> None:
        self.base = url.rstrip("/") + "/rest/v1"
        self.service_key = service_key

    def _call(self, method: str, path: str, body: Any = None, prefer: str | None = None) -> Any:
        headers = {
            "apikey": self.service_key,
            "Authorization": f"Bearer {self.service_key}",
            "Content-Type": "application/json",
        }
        if prefer:
            headers["Prefer"] = prefer
        data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
        request = Request(f"{self.base}/{path}", data=data, headers=headers, method=method)
        try:
            with urlopen(request, timeout=60) as response:
                payload = response.read().decode("utf-8")
        except HTTPError as error:
            details = error.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Supabase recusou a operação em {path} ({error.code}): {details}") from error
        except URLError as error:
            raise RuntimeError(f"Não foi possível conectar ao Supabase: {error.reason}") from error
        return json.loads(payload) if payload else None

    def id_map(self, table: str, key_column: str, keys: list[str]) -> dict[str, str]:
        query = urlencode({"select": f"id,{key_column}", key_column: f"in.({','.join(keys)})"})
        rows = self._call("GET", f"{table}?{query}")
        return {row[key_column]: row["id"] for row in rows}

    def upsert(self, table: str, conflict: str, records: list[dict[str, Any]]) -> int:
        query = urlencode({"on_conflict": conflict})
        result = self._call(
            "POST",
            f"{table}?{query}",
            records,
            "resolution=merge-duplicates,return=representation",
        )
        if not isinstance(result, list) or len(result) != len(records):
            raise RuntimeError(f"Resposta inesperada ao gravar {table}: esperado {len(records)} registros.")
        return len(result)

    def patch(self, table: str, filters: dict[str, str], body: dict[str, Any]) -> None:
        self._call("PATCH", f"{table}?{urlencode(filters)}", body, "return=minimal")


def load_observations(client: SupabaseRest, observations: list[Observation]) -> int:
    def ids(table: str, column: str, wanted: set[str], hint: str) -> dict[str, str]:
        found = client.id_map(table, column, sorted(wanted))
        missing = sorted(wanted - set(found))
        if missing:
            raise RuntimeError(f"{hint} não cadastrado(s) em {table}: {', '.join(missing)}.")
        return found

    migration = " Aplique a migration 20261202_catalog_alignment.sql antes."
    territories = ids("territories", "code_ibge", {o.territory_code for o in observations}, "Território(s)")
    sources = ids("sources", "source_slug", {o.source_slug for o in observations}, "Fonte(s)")
    indicators = ids(
        "indicators", "indicator_key", {o.indicator_key for o in observations}, "Indicador(es)" + migration
    )
    rows = [
        {
            "territory_id": territories[o.territory_code],
            "indicator_id": indicators[o.indicator_key],
            "source_id": sources[o.source_slug],
            "year": o.year,
            "value": o.value,
            "notes": o.notes,
        }
        for o in observations
    ]
    written = 0
    for start in range(0, len(rows), 200):
        written += client.upsert(
            "observations", "territory_id,indicator_id,source_id,year", rows[start : start + 200]
        )
    keys = sorted({o.indicator_key for o in observations})
    client.patch("indicators", {"indicator_key": f"in.({','.join(keys)})"}, {"availability": "available"})
    return written


# --------------------------------------------------------------------------- relatório


def write_report(path: Path, observations: list[Observation], quality: Quality, groups: list[str]) -> None:
    by_source: dict[str, int] = defaultdict(int)
    for obs in observations:
        by_source[obs.source_slug] += 1
    names = {**TARGETS, BAHIA_CODE: "Bahia", SALVADOR_CODE: "Salvador"}
    lines = [
        "# Relatório de qualidade do ETL do catálogo",
        "",
        f"Gerado por `Etl/import_catalog.py` em {datetime.now():%d/%m/%Y %H:%M}. Grupos processados: {', '.join(groups)}.",
        "",
        "## Resumo",
        "",
        f"- Observações calculadas: **{len(observations)}**.",
        f"- Indicadores distintos: **{len({o.indicator_key for o in observations})}**.",
        *[f"- Fonte `{slug}`: {count} observações." for slug, count in sorted(by_source.items())],
        "- Escala validada: nenhum indicador de estado ou município foi associado a bairro.",
        "",
        "## Verificações",
        "",
        "| Status | Verificação | Detalhe |",
        "|---|---|---|",
        *[f"| {c.status} | {c.title} | {c.detail} |" for c in quality.checks],
        "",
        "## Valores calculados",
        "",
        "| Indicador | Território | Ano | Valor | Fonte |",
        "|---|---|---|---|---|",
        *[
            f"| `{o.indicator_key}` | {names[o.territory_code]} | {o.year} | {o.value:,.6f} | `{o.source_slug}` |"
            for o in sorted(observations, key=lambda o: (o.indicator_key, o.territory_code, o.year))
        ],
        "",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8", newline="\n")


# --------------------------------------------------------------------------- CLI


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="Pasta dados_brutos/.")
    parser.add_argument("--only", nargs="+", choices=sorted(GROUPS), default=list(GROUPS), help="Grupos a processar.")
    parser.add_argument("--dry-run", action="store_true", help="Calcula e mostra, sem gravar no banco.")
    parser.add_argument("--report", type=Path, default=None, help="Grava o relatório de qualidade neste arquivo (.md).")
    args = parser.parse_args(argv)

    supabase_url = os.environ.get("SUPABASE_URL", "").strip()
    service_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not args.dry_run and (not supabase_url or not service_key):
        print(
            "Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou use --dry-run). "
            "A chave service_role nunca deve ser usada no frontend.",
            file=sys.stderr,
        )
        return 2

    quality = Quality()
    try:
        observations = collect_observations(args.data_dir, args.only, quality)
        if args.report:
            write_report(args.report, observations, quality, args.only)
        if args.dry_run:
            for obs in observations:
                print(f"{obs.source_slug:16} {obs.territory_code:10} {obs.year} {obs.indicator_key:38} {obs.value:>16,.6f}")
            print(f"Dry-run: {len(observations)} observações calculadas; nada foi gravado.")
            for check in quality.checks:
                print(f"[{check.status}] {check.title}: {check.detail}")
            return 0
        written = load_observations(SupabaseRest(supabase_url, service_key), observations)
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Falha na importação: {error}", file=sys.stderr)
        return 1
    print(f"Importação concluída: {written} observações gravadas (upsert).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
