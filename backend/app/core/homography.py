"""A homography from 4 point pairs: the plane of an image onto the plane of the map.

Used to check a background image's setting (4 points of the image ↔ 4 points on the map)
before it is kept: points too close, three in a line or a crossed shape are refused.
"""

from __future__ import annotations

Point = tuple[float, float]


class DegenerateSetting(ValueError):
    """The 4 points do not define a usable transformation."""


def _solve(matrix: list[list[float]], values: list[float]) -> list[float]:
    """Gaussian elimination with partial pivoting (8 × 8 here)."""
    size = len(values)
    rows = [row[:] + [value] for row, value in zip(matrix, values, strict=True)]
    for column in range(size):
        pivot = max(range(column, size), key=lambda row: abs(rows[row][column]))
        if abs(rows[pivot][column]) < 1e-12:
            raise DegenerateSetting("The points are aligned or mixed up")
        rows[column], rows[pivot] = rows[pivot], rows[column]
        for row in range(size):
            if row != column:
                factor = rows[row][column] / rows[column][column]
                rows[row] = [a - factor * b for a, b in zip(rows[row], rows[column], strict=True)]
    return [rows[index][size] / rows[index][index] for index in range(size)]


def homography(source: list[Point], target: list[Point]) -> list[list[float]]:
    """The 3 × 3 matrix H with target ~ H · source (h33 = 1)."""
    if len(source) != 4 or len(target) != 4:
        raise DegenerateSetting("Exactly 4 points are needed")
    matrix: list[list[float]] = []
    values: list[float] = []
    for (x, y), (u, v) in zip(source, target, strict=True):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        values.append(u)
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        values.append(v)
    h = _solve(matrix, values)
    return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1.0]]


def apply(matrix: list[list[float]], point: Point) -> Point:
    x, y = point
    w = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2]
    if abs(w) < 1e-12:
        raise DegenerateSetting("A point is sent to infinity")
    return (
        (matrix[0][0] * x + matrix[0][1] * y + matrix[0][2]) / w,
        (matrix[1][0] * x + matrix[1][1] * y + matrix[1][2]) / w,
    )


def _turns(points: list[Point]) -> list[float]:
    turns = []
    for index in range(4):
        (ax, ay), (bx, by), (cx, cy) = (points[(index + step) % 4] for step in range(3))
        turns.append((bx - ax) * (cy - by) - (by - ay) * (cx - bx))
    return turns


def is_convex(points: list[Point]) -> bool:
    """Four points in order forming a convex shape (no crossing, no three in a line)."""
    turns = _turns(points)
    return all(turn > 0 for turn in turns) or all(turn < 0 for turn in turns)


def check_setting(image: list[Point], ground: list[Point]) -> list[list[float]]:
    """The image → map homography, or DegenerateSetting when it cannot be trusted."""
    if not is_convex(image) or not is_convex(ground):
        raise DegenerateSetting("The 4 points must form a shape without crossing")
    # The same order around on both sides (a mirrored image is a mistake).
    if (_turns(image)[0] > 0) == (_turns(ground)[0] > 0):
        # Image y goes down, latitude goes up: a correct setting turns the other way.
        raise DegenerateSetting("The image would be mirrored")
    return homography(image, ground)
