#!/usr/bin/env python3
"""Чете gps.shp от ZIP, чисти, превръща в WGS84 и вади GeoJSON + списък блокове."""

from __future__ import annotations

import argparse
import sys
import zipfile
from pathlib import Path

import geopandas as gpd
from shapely.validation import make_valid

# Източна България, включително Сливен. Площта се смята тук, не в градуси.
AREA_CRS = "EPSG:32635"
OUT_CRS = "EPSG:4326"
NAME_CANDIDATES = (
    "name",
    "ime",
    "naimenovanie",
    "block",
    "blok",
    "block_code",
    "kod",
    "nomer",
    "номер",
    "име",
    "блок",
)


def find_shp(archive: Path) -> str:
    with zipfile.ZipFile(archive) as zf:
        names = [n for n in zf.namelist() if n.lower().endswith(".shp")]
    if not names:
        raise SystemExit(f"В {archive} няма .shp файл.")
    wanted = [n for n in names if Path(n).name.lower() == "gps.shp"]
    return wanted[0] if wanted else names[0]


def pick_name_column(columns: list[str]) -> str | None:
    lowered = {c.lower(): c for c in columns}
    for candidate in NAME_CANDIDATES:
        if candidate in lowered:
            return lowered[candidate]
    return None


def clean(gdf: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    gdf = gdf[gdf.geometry.notna()].copy()
    gdf["geometry"] = gdf.geometry.apply(
        lambda geom: make_valid(geom) if geom is not None and not geom.is_valid else geom
    )
    gdf = gdf[gdf.geometry.notna() & ~gdf.geometry.is_empty].copy()
    gdf = gdf.explode(index_parts=False, ignore_index=True)
    gdf = gdf[gdf.geometry.geom_type.isin(["Polygon", "MultiPolygon"])].copy()
    return gdf


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("zip", type=Path, help="ZIP с gps.shp")
    parser.add_argument(
        "-o",
        "--out",
        type=Path,
        default=Path("blocks.geojson"),
        help="Изходен GeoJSON",
    )
    args = parser.parse_args()

    if not args.zip.is_file():
        raise SystemExit(f"Няма такъв файл: {args.zip}")

    shp = find_shp(args.zip)
    gdf = gpd.read_file(f"zip://{args.zip.resolve()}!{shp}")
    if gdf.empty:
        raise SystemExit("Shapefile-ът е празен.")

    if gdf.crs is None:
        print("Няма CRS в файла. Приемам EPSG:4326.", file=sys.stderr)
        gdf = gdf.set_crs(OUT_CRS)
    else:
        gdf = gdf.to_crs(OUT_CRS)

    before = len(gdf)
    gdf = clean(gdf)
    print(f"Геометрии: {before} → {len(gdf)} след почистване")

    projected = gdf.to_crs(AREA_CRS)
    gdf["area_m2"] = projected.geometry.area.round(1)
    gdf["area_dka"] = (gdf["area_m2"] / 1000).round(2)

    name_col = pick_name_column(list(gdf.columns))
    if name_col:
        gdf["block_name"] = gdf[name_col].astype(str)
    else:
        gdf["block_name"] = [f"Блок {i + 1}" for i in range(len(gdf))]
        print("Няма колона с име. Слагам Блок 1, Блок 2...", file=sys.stderr)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_file(args.out, driver="GeoJSON")

    print()
    print(f"{'\u0418\u043c\u0435':<30} {'\u041f\u043b\u043e\u0449, \u0434\u043a\u0430':>12}")
    print("-" * 44)
    for _, row in gdf.sort_values("block_name").iterrows():
        print(f"{str(row['block_name'])[:30]:<30} {row['area_dka']:>12.2f}")
    print("-" * 44)
    print(f"{'Общо':<30} {gdf['area_dka'].sum():>12.2f}")
    print()
    print(f"GeoJSON: {args.out.resolve()}")


if __name__ == "__main__":
    main()
