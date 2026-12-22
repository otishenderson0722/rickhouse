#!/usr/bin/env python3
"""Reads Iowa's public liquor price list and writes data/releases.json.

Source: Iowa Liquor Products, Iowa Department of Revenue, CC BY 4.0
https://catalog.data.gov/dataset/iowa-liquor-products
Runs once a day from .github/workflows/update.yml. If anything looks wrong it
stops without touching the old file, so the app keeps its last good list.
"""
import csv
import datetime as dt
import io
import json
import pathlib
import re
import sys
import urllib.request
import zipfile

URL = "https://idh-be.iowa.gov/api/v1/datasets/1029/rows.csv"
OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "releases.json"
CATALOG = OUT.with_name("catalog.json")
MONTHS_BACK = 2

# Who makes it, for brands where the supplier on the list is only the parent company.
DISTILLERY = [
    (r"buffalo trace|\bstagg\b|weller|e\.?h\.? taylor|elmer t|blanton|eagle rare|rock hill|charter", "Buffalo Trace"),
    (r"\b1792\b", "Barton 1792"),
    (r"elijah craig|old fitzgerald|evan williams|larceny|henry mckenna|parker'?s heritage", "Heaven Hill"),
    (r"jim beam|booker|knob creek|basil hayden|old grand ?dad|baker'?s", "Jim Beam"),
    (r"maker'?s mark", "Maker's Mark"),
    (r"woodford", "Woodford Reserve"),
    (r"old forester", "Old Forester"),
    (r"wild turkey|russell'?s", "Wild Turkey"),
    (r"four roses", "Four Roses"),
    (r"angel'?s envy", "Angel's Envy"),
    (r"^(ben )?holladay", "Holladay Distillery"),
    (r"starlight", "Starlight Distillery"),
    (r"still austin", "Still Austin"),
    (r"bardstown", "Bardstown Bourbon Company"),
    (r"cedar ridge", "Cedar Ridge"),
    (r"^barrell ", "Barrell Craft Spirits"),
    (r"new riff", "New Riff"),
    (r"steeple ridge", "Lonely Oak Distillery"),
]
# Single barrels bought by a store or bar, gift packs, retired codes and flavored liqueurs.
SKIP_NAME = re.compile(
    r"^BP |\bBTB\b|barrel buy|w/|gift box|brick pack|\bmini\b|use code|\bDISC\b|cream|liqueur|\brye$", re.I)
SKIP_CATEGORY = re.compile(r"scotch|cream|cordial|vodka|rum|tequila|gin\b", re.I)


def download(url):
    req = urllib.request.Request(url, headers={"User-Agent": "rickhouse-release-list/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def rows(raw):
    if raw[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".csv"))
            raw = z.read(name)
    return list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig", "replace"))))


def number(text):
    try:
        n = float(text)
    except (TypeError, ValueError):
        return None
    return (int(n) if n == int(n) else round(n, 2)) if n > 0 else None


def clean_name(text):
    text = re.sub(r"^HA\s+", "", text.strip())
    text = re.sub(r"\bBIB\b", "Bottled in Bond", text)
    text = re.sub(r"\b(\d+)\s*(?:YR|YO|Y)\b", r"\1 Year", text, flags=re.I)
    text = re.sub(r"\bEH Taylor\b", "E.H. Taylor", text)
    text = re.sub(r"\b(Maker|Angel|Booker|Baker|Blanton|Russell|Jefferson|Jack Daniel|Parker|Bowman|Michter)s\b", r"\1's", text)
    return re.sub(r"\s+", " ", text).strip(" -")


def age_of(row, name):
    age = number(row["age"])
    if not age:
        m = re.search(r"\b(\d{1,2}) years?\b(?! anniv)", name, re.I)
        age = int(m.group(1)) if m else None
    if not age or age > 30:
        return ""
    return f"{age} year" + ("" if age == 1 else "s")


def supplier(text):
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r",?\s+(inc|llc|ltd|co|corp|ll)\.?$", "", text, flags=re.I)
    return text.title() if text.isupper() else text


def build(table, today):
    first = today.replace(day=1)
    for _ in range(MONTHS_BACK):
        first = (first - dt.timedelta(days=1)).replace(day=1)
    found = {}
    for row in table:
        raw = row["im_desc"].strip()
        if row["list_on"] < first.isoformat() or row["item_no"] in found:
            continue
        if not re.search("bourbon", row["category_name"] + " " + raw, re.I):
            continue
        volume = number(row["bottle_volume_ml"]) or 0
        if SKIP_NAME.search(raw) or SKIP_CATEGORY.search(row["category_name"]) or not 375 <= volume <= 1000:
            continue
        name = clean_name(raw)
        maker = next((d for p, d in DISTILLERY if re.search(p, name, re.I)), "")
        found[row["item_no"]] = {
            "id": "ia-" + re.sub(r"\W", "", row["item_no"]),
            "name": name,
            "distillery": maker,
            "supplier": supplier(row["vendor_name"]),
            "proof": number(row["proof"]),
            "age": age_of(row, name),
            "price": number(row["state_bottle_retail"]),
            "size": int(volume),
            "date": row["list_on"],
        }
    return sorted(found.values(), key=lambda r: (r["date"], r["name"]))


def catalog(table):
    """Every American whiskey on the list, so a label photo can be matched to a known bottle."""
    found = {}
    for row in sorted(table, key=lambda r: r["list_on"], reverse=True):
        raw = re.sub(r"\s*\bDISCO?\b.*$|\s*USE CODE.*$", "", row["im_desc"].strip())
        kind, volume = row["category_name"], number(row["bottle_volume_ml"]) or 0
        if not re.search(r"bourbon|whiske?y|\brye\b", kind + " " + raw, re.I) or not 375 <= volume <= 1750 or (number(row["proof"]) or 0) < 80:
            continue
        if re.search(r"scotch|canad|irish|japan|malt|cream|cordial|vodka|rum|tequila|gin\b|cocktail|brand", kind, re.I):
            continue
        if re.search(r"^BP |\bBTB\b|barrel buy|buy the barrel|w/|gift|\bpack\b|\bcans?\b|irish|scotch|sampler|glass|traypack|\bPET\b|water bottle|japan|liqueur", raw, re.I):
            continue
        name = clean_name(raw)
        maker = next((d for p, d in DISTILLERY if re.search(p, name, re.I)), "")
        if not maker and re.search("distill", row["vendor_name"], re.I):
            maker = supplier(row["vendor_name"])
        found.setdefault(name.lower(), [name, maker, number(row["proof"]), age_of(row, name)])
    return sorted(found.values(), key=lambda r: r[0].lower())


def main():
    today = dt.date.today()
    table = rows(download(URL))
    need = {"item_no", "category_name", "im_desc", "vendor_name", "bottle_volume_ml",
            "age", "proof", "list_on", "state_bottle_retail", "report_as_of"}
    if len(table) < 5000 or not need <= set(table[0]):
        sys.exit(f"The list looks wrong ({len(table)} rows). Keeping the old file.")
    releases = build(table, today)
    if not releases:
        sys.exit("No bourbon found. Keeping the old file.")
    OUT.write_text(json.dumps({
        "checked": today.isoformat(),
        "listDate": max(r["report_as_of"] for r in table),
        "releases": releases,
    }, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    known = catalog(table)
    if len(known) > 500:
        CATALOG.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in known) + "\n]\n", encoding="utf-8")
    print(f"Saved {len(releases)} releases and {len(known)} known bottles.")


if __name__ == "__main__":
    main()
