from domain.diversity import detour_candidates, has_backtrack, is_duplicate, overlap_ratio
from domain.geo import distance_to_polyline_mi

MIDDLE = [(39.7, -105.0), (40.5, -105.0), (41.3, -105.0)]
NUDGED = [(39.7, -105.0), (40.5, -105.001), (41.3, -105.0)]  # ~0.05 mi apart
WEST = [(39.7, -105.0), (40.5, -105.8), (41.3, -105.0)]


def test_near_identical_routes_are_duplicates() -> None:
    assert is_duplicate(MIDDLE, NUDGED)


def test_different_corridors_are_not_duplicates() -> None:
    assert not is_duplicate(MIDDLE, WEST)
    assert overlap_ratio(MIDDLE, WEST) < 0.2


def test_backtracking_spur_is_detected() -> None:
    spur = [(39.7, -105.0), (40.0, -105.0), (40.0, -105.5), (40.0, -105.0), (41.0, -105.0)]
    assert has_backtrack(spur)
    assert not has_backtrack(MIDDLE)


def test_detour_candidates_sit_either_side_of_route() -> None:
    cands = detour_candidates(MIDDLE, 110)
    assert len(cands) == 6
    left, right = cands[0], cands[1]
    assert left[1] > -105.0 > right[1] or right[1] > -105.0 > left[1]
    assert distance_to_polyline_mi(left, MIDDLE) > 10
