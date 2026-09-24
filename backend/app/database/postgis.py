from __future__ import annotations

from geoalchemy2.elements import WKTElement


def polygon_wkt_to_geometry(wkt: str) -> WKTElement:
    return WKTElement(wkt, srid=4326)
