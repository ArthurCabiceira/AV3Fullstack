"""Converte a malha de bairros do IBGE (shapefile) em GeoJSON só com os bairros do projeto.

Usa apenas a biblioteca padrão. A malha está em SIRGAS 2000 (graus), que para mapas web
equivale a WGS 84 (diferença de centímetros), então as coordenadas não são reprojetadas.

    python Etl/shapefile_to_geojson.py
    python Etl/shapefile_to_geojson.py --shapefile caminho.shp --output saida.geojson
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SHAPEFILE = ROOT / "dados_brutos" / "malha_bairros" / "BA_bairros_CD2022.shp"
DEFAULT_OUTPUT = ROOT / "frontend" / "src" / "data" / "bairros.geo.json"
TARGETS = {"2927408018": "Beiru / Tancredo Neves", "2927408117": "Pernambués"}
POLYGON = 5
DECIMALS = 6  # ~0,1 m


def read_dbf(path: Path, encoding: str) -> Iterator[dict[str, str]]:
    data = path.read_bytes()
    record_count, header_length, record_length = struct.unpack("<IHH", data[4:12])
    fields: list[tuple[str, int]] = []
    offset = 32
    while data[offset] != 0x0D:
        name = data[offset : offset + 11].split(b"\x00")[0].decode("ascii")
        fields.append((name, data[offset + 16]))
        offset += 32
    for index in range(record_count):
        start = header_length + index * record_length
        record = data[start : start + record_length]
        if record[:1] == b"*":  # registro apagado: mantém o alinhamento com o .shp
            yield {}
            continue
        position = 1
        row: dict[str, str] = {}
        for name, size in fields:
            row[name] = record[position : position + size].decode(encoding).strip()
            position += size
        yield row


def read_shp(path: Path) -> Iterator[list[list[tuple[float, float]]] | None]:
    """Um item por registro: lista de anéis (cada anel, lista de pontos); None para registro nulo."""
    data = path.read_bytes()
    shape_type = struct.unpack("<i", data[32:36])[0]
    if shape_type != POLYGON:
        raise ValueError(f"Tipo de forma {shape_type} não suportado (esperado polígono, {POLYGON}).")
    position = 100
    while position < len(data):
        _, content_words = struct.unpack(">ii", data[position : position + 8])
        content = data[position + 8 : position + 8 + content_words * 2]
        position += 8 + content_words * 2
        if struct.unpack("<i", content[:4])[0] == 0:
            yield None
            continue
        part_count, point_count = struct.unpack("<ii", content[36:44])
        parts = list(struct.unpack(f"<{part_count}i", content[44 : 44 + 4 * part_count]))
        points_start = 44 + 4 * part_count
        flat = struct.unpack(f"<{2 * point_count}d", content[points_start : points_start + 16 * point_count])
        points = [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]
        bounds = parts + [point_count]
        yield [points[bounds[i] : bounds[i + 1]] for i in range(part_count)]


def signed_area(ring: list[tuple[float, float]]) -> float:
    return sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1])) / 2


def to_geometry(rings: list[list[tuple[float, float]]]) -> dict[str, Any]:
    """No shapefile o anel externo é horário e os furos são anti-horários; o GeoJSON pede o inverso."""
    polygons: list[list[list[list[float]]]] = []
    for ring in rings:
        rounded = [[round(x, DECIMALS), round(y, DECIMALS)] for x, y in ring]
        exterior = signed_area(ring) < 0
        wanted_ccw = exterior  # externo vira anti-horário; furo vira horário
        if (signed_area(ring) > 0) != wanted_ccw:
            rounded.reverse()
        if exterior or not polygons:
            polygons.append([rounded])
        else:
            polygons[-1].append(rounded)
    if len(polygons) == 1:
        return {"type": "Polygon", "coordinates": polygons[0]}
    return {"type": "MultiPolygon", "coordinates": polygons}


def convert(shapefile: Path) -> dict[str, Any]:
    dbf = shapefile.with_suffix(".dbf")
    cpg = shapefile.with_suffix(".cpg")
    encoding = cpg.read_text(encoding="ascii").strip() if cpg.exists() else "latin-1"
    features = []
    for rings, attributes in zip(read_shp(shapefile), read_dbf(dbf, encoding)):
        code = attributes.get("CD_BAIRRO")
        if code not in TARGETS or rings is None:
            continue
        if attributes.get("NM_BAIRRO") != TARGETS[code]:
            raise ValueError(f"Nome inesperado para {code}: {attributes.get('NM_BAIRRO')!r}.")
        features.append({"type": "Feature", "properties": attributes, "geometry": to_geometry(rings)})
    found = {f["properties"]["CD_BAIRRO"] for f in features}
    missing = set(TARGETS) - found
    if missing:
        raise ValueError(f"Bairros não encontrados na malha: {', '.join(sorted(missing))}.")
    return {"type": "FeatureCollection", "features": features}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--shapefile", type=Path, default=DEFAULT_SHAPEFILE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)
    try:
        collection = convert(args.shapefile)
    except (OSError, ValueError) as error:
        print(f"Erro: {error}", file=sys.stderr)
        return 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(collection, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sizes = ", ".join(
        f"{f['properties']['NM_BAIRRO']}: {sum(len(r) for p in ([f['geometry']['coordinates']] if f['geometry']['type'] == 'Polygon' else f['geometry']['coordinates']) for r in p)} pontos"
        for f in collection["features"]
    )
    print(f"{len(collection['features'])} bairros gravados em {args.output} ({args.output.stat().st_size} bytes). {sizes}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
