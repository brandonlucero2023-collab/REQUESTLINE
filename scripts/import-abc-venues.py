"""Build the public venue index from California ABC's DailyExport-CSV.zip."""
import argparse
import csv
import gzip
import io
import json
import pathlib
import re
import zipfile

VENUE_TYPES = frozenset({
    40, 41, 42, 47, 48, 49, 50, 51, 52, 57, 64, 69, 70, 71, 72, 73,
    75, 76, 78, 87, 90, 99,
})


def clean(value):
    return " ".join((value or "").split())


def key(value):
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def import_venues(archive):
    premises = {}
    with zipfile.ZipFile(archive) as source:
        filename = next(name for name in source.namelist() if name.lower().endswith(".csv"))
        with io.TextIOWrapper(source.open(filename), encoding="utf-8-sig", errors="replace", newline="") as handle:
            updated = next(csv.reader([handle.readline()]))[0]
            rows = csv.DictReader(handle)
            for record in rows:
                row = {k.strip(): clean(v) for k, v in record.items() if k and isinstance(v, str)}
                license_type = row["License Type"]
                if row["Type Status"] != "ACTIVE" or row["Prem State"] != "CA" or not license_type.isdigit():
                    continue
                license_type = int(license_type)
                if license_type not in VENUE_TYPES:
                    continue
                name = row["DBA Name"]
                street = row["Prem Addr 1"]
                city = row["Prem City"]
                zipcode = row["Prem Zip"][:5]
                unit = row["Prem Addr 2"]
                if not name or not city or not re.fullmatch(r"9\d{4}", zipcode) or not re.match(r"\d+\s*\w", street):
                    continue
                if re.search(r"\b(?:P\.?\s*O\.?\s+BOX|PRIVATE RESIDENCE|APT|APARTMENT)\b", street + " " + unit, re.I):
                    continue
                address = ", ".join(filter(None, [street, unit, city, "CA " + zipcode]))
                identity = (key(name), key(address))
                if identity not in premises:
                    premises[identity] = [name, address, set()]
                premises[identity][2].add(license_type)
    return {
        "updated": updated,
        "venues": [[name, address, sorted(types)] for name, address, types in premises.values()],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=pathlib.Path)
    parser.add_argument("destination", type=pathlib.Path)
    args = parser.parse_args()
    dataset = import_venues(args.archive)
    destination = args.destination
    destination.mkdir(parents=True, exist_ok=True)
    blob = gzip.compress(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    for index, offset in enumerate(range(0, len(blob), 65536)):
        (destination / f"abc-{index:03d}.part").write_bytes(blob[offset:offset + 65536])
    print(f"{len(dataset['venues'])} California premises, {len(blob)} compressed bytes. {dataset['updated']}")
