"""Collar simulator: sends what an ESP32 collar (LSM6DS3) sends, to the same HTTP route.

A cow's day: lying and ruminating at night, eating and walking by day. Optionally a sick
cow (rumination and steps drop) and a fall alert. Python standard library only.

    # 7 past days at once (server in development), then one report every 15 minutes:
    python simulate.py --collars ESP32-COW-001,ESP32-COW-002 --backfill-days 7 --live
    # a quick demo: one report every 10 seconds, Atlas sick, a fall of Bella at start
    python simulate.py --collars ESP32-COW-001,ESP32-COW-002 --live --interval 10 \
        --sick ESP32-COW-002 --fall ESP32-COW-001

The key (X-Collar-Token) comes from --key, or COLLAR_INGEST_TOKEN in the environment,
or the backend's .env file.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

FARM_TIME = ZoneInfo("Africa/Tunis")
WINDOWS = 90  # 10-second windows in 15 minutes
REPORT_EVERY = timedelta(minutes=15)
BACKEND_ENV = Path(__file__).resolve().parents[2] / "backend" / ".env"


def collar_key(given: str | None) -> str:
    if given:
        return given
    if os.environ.get("COLLAR_INGEST_TOKEN"):
        return os.environ["COLLAR_INGEST_TOKEN"]
    if BACKEND_ENV.exists():
        for line in BACKEND_ENV.read_text(encoding="utf-8").splitlines():
            if line.startswith("COLLAR_INGEST_TOKEN="):
                return line.split("=", 1)[1].strip()
    sys.exit("Clé introuvable : --key, COLLAR_INGEST_TOKEN, ou backend/.env")


class Cow:
    def __init__(self, collar: str, sick: bool) -> None:
        self.collar = collar
        self.sick = sick
        self.seq = random.randrange(256)
        self.battery_mv = random.randint(3950, 4150)
        self.random = random.Random(collar)

    def next_seq(self) -> int:
        self.seq = (self.seq + 1) % 256
        return self.seq

    def report(self, moment: datetime) -> dict:
        """15 minutes of behaviour, in 10-second windows (they add up to 90 at most)."""
        hour = moment.astimezone(FARM_TIME).hour
        noise = self.random.uniform
        if hour >= 21 or hour < 6:  # night: mostly lying, ruminating
            share = {"lying": 0.58, "ruminating": 0.30, "eating": 0.0, "walking": 0.02,
                     "standing": 0.06}
        elif 6 <= hour < 9 or 17 <= hour < 21:  # milking and feeding times: on the move
            share = {"lying": 0.12, "ruminating": 0.15, "eating": 0.38, "walking": 0.15,
                     "standing": 0.15}
        else:  # day: grazing, then ruminating in the shade
            share = {"lying": 0.25, "ruminating": 0.22, "eating": 0.28, "walking": 0.10,
                     "standing": 0.12}
        windows = {name: value * noise(0.75, 1.25) for name, value in share.items()}
        if self.sick:  # a sick cow ruminates and moves less, and lies more
            windows["ruminating"] *= 0.45
            windows["walking"] *= 0.5
            windows["eating"] *= 0.6
            windows["lying"] *= 1.35
        total = sum(windows.values())
        scale = min(1.0, 0.97 / total) * WINDOWS
        counted = {name: int(value * scale) for name, value in windows.items()}
        self.battery_mv = max(3300, self.battery_mv - self.random.choice((0, 0, 0, 1)))
        steps = int(counted["walking"] * noise(5, 8) + counted["eating"] * noise(0.5, 1.5))
        return {
            "type": "report",
            "status": {"low_battery": self.battery_mv < 3500},
            **counted,
            "lie_bouts": 1 if counted["lying"] > 20 and self.random.random() < 0.4 else 0,
            "steps": steps,
            "max_still": min(WINDOWS, counted["lying"] + self.random.randint(0, 8)),
            "activity_peak": min(255, 20 + counted["walking"] * 6 + self.random.randint(0, 30)),
            "battery_mv": self.battery_mv,
            "rssi": self.random.randint(-75, -50),
        }


def send(url: str, key: str, cow: Cow, message: dict, at: datetime | None) -> None:
    body = {"collar": cow.collar, "seq": cow.next_seq(), **message}
    if at is not None:
        body["at"] = at.isoformat()
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "X-Collar-Token": key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            answer = json.loads(response.read())
    except urllib.error.HTTPError as error:
        sys.exit(f"{cow.collar} : refusé ({error.code}) {error.read().decode(errors='replace')}")
    except urllib.error.URLError as error:
        sys.exit(f"Serveur injoignable ({url}) : {error.reason}")
    if answer.get("alert_id"):
        print(f"  {cow.collar} : alerte ouverte ({message.get('code')})")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    # 127.0.0.1, not localhost: on Windows, localhost tries IPv6 first (~2 s lost per message).
    parser.add_argument("--url", default="http://127.0.0.1:8000/api/v1/ingestion/collar")
    parser.add_argument("--key", help="la clé des colliers (sinon COLLAR_INGEST_TOKEN)")
    parser.add_argument("--collars", required=True, help="identifiants séparés par des virgules")
    parser.add_argument("--backfill-days", type=float, default=0,
                        help="remplir les N derniers jours (serveur en développement)")
    parser.add_argument("--live", action="store_true", help="puis un rapport par intervalle")
    parser.add_argument("--interval", type=float, default=REPORT_EVERY.total_seconds(),
                        help="secondes entre deux rapports en direct (900 = vrai collier)")
    parser.add_argument("--sick", default="", help="colliers des vaches malades")
    parser.add_argument("--fall", default="", help="colliers qui envoient une chute au départ")
    args = parser.parse_args()

    key = collar_key(args.key)
    sick = {value.strip().upper() for value in args.sick.split(",") if value.strip()}
    cows = [Cow(value.strip().upper(), value.strip().upper() in sick)
            for value in args.collars.split(",") if value.strip()]

    if args.backfill_days:
        now = datetime.now(UTC)
        moment = now - timedelta(days=args.backfill_days)
        count = 0
        while moment < now:
            for cow in cows:
                send(args.url, key, cow, cow.report(moment), moment)
                count += 1
            moment += REPORT_EVERY
        print(f"{count} rapports envoyés pour les {args.backfill_days:g} derniers jours.")

    for cow in cows:
        if cow.collar in {value.strip().upper() for value in args.fall.split(",")}:
            send(args.url, key, cow, {"type": "alert", "code": 2, "value": 42,
                                      "battery_mv": cow.battery_mv}, None)

    while args.live:
        for cow in cows:
            send(args.url, key, cow, cow.report(datetime.now(UTC)), None)
        print(f"{datetime.now(FARM_TIME):%H:%M:%S} : {len(cows)} rapport(s) envoyé(s).")
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
