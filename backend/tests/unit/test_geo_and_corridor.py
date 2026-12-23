import pytest

from domain.corridor import build_corridor_grid
from domain.geo import distance_to_polyline_mi, haversine_mi, offset_point, simplify


def test_haversine_one_degree_latitude() -> None:
    assert haversine_mi((40, -105), (41, -105)) == pytest.approx(69.09, abs=0.05)


def test_distance_to_polyline() -> None:
    line = [(40.0, -105.0), (41.0, -105.0)]
    east = offset_point((40.5, -105.0), 90, 10)
    assert distance_to_polyline_mi(east, line) == pytest.approx(10, rel=0.01)


def test_simplify_keeps_endpoints_and_drops_collinear_points() -> None:
    line = [(40.0 + i * 0.01, -105.0) for i in range(101)]
    out = simplify(line, tolerance_mi=0.1)
    assert out == [line[0], line[-1]]


def test_grid_covers_a_circle_around_the_routes_within_cap() -> None:
    route = [(39.74, -104.99), (41.14, -104.82), (41.31, -105.59)]  # Denver → Cheyenne → Laramie
    grid = build_corridor_grid([route], min_margin_mi=50, max_points=200)
    assert 0 < len(grid.points) <= 200
    # Every route point is inside the circle with at least the minimum margin to spare.
    assert all(
        haversine_mi(grid.center, p) <= grid.radius_mi - 50 + 0.05 for p in route
    )  # center is rounded
    # Points stay within one grid cell of the circle.
    slack = grid.spacing_deg * 69
    assert all(haversine_mi(grid.center, p) <= grid.radius_mi + slack for p in grid.points)
    # Points lie on the shared lattice so caches are reused across trips.
    for lat, lon in grid.points:
        assert round(lat / grid.spacing_deg, 6).is_integer()
        assert round(lon / grid.spacing_deg, 6).is_integer()


def test_long_route_gets_coarser_grid() -> None:
    short = [(39.7, -105.0), (40.5, -105.0)]
    long = [(34.0, -118.2), (36.1, -115.1), (39.7, -105.0), (41.9, -87.6)]  # LA → Chicago-ish
    g_short = build_corridor_grid([short], max_points=300)
    g_long = build_corridor_grid([long], max_points=300)
    assert g_long.spacing_deg > g_short.spacing_deg
    assert len(g_long.points) <= 300


def test_cross_country_grid_fits_cap_without_dropping_part_of_the_circle() -> None:
    seattle_nyc = [(47.61, -122.33), (46.87, -96.79), (41.88, -87.63), (40.71, -74.01)]
    grid = build_corridor_grid([seattle_nyc], max_points=150)
    assert 0 < len(grid.points) <= 150
    # Points reach the circle's edge on every side, not just the first rows.
    lats = [p[0] for p in grid.points]
    lons = [p[1] for p in grid.points]
    assert min(lats) < grid.center[0] - 10 and max(lats) > grid.center[0] + 10
    assert min(lons) < grid.center[1] - 15 and max(lons) > grid.center[1] + 15
