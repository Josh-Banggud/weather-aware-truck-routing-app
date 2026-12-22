import itertools
from datetime import UTC, datetime, timedelta

import pytest

from domain.geo import haversine_mi
from domain.sampling import TimeProfile, checkpoint_distances, sample_checkpoints

DEPART = datetime(2026, 12, 23, 8, 0, tzinfo=UTC)
# A straight north-south line of ~69 miles (1 degree of latitude).
LINE = [(40.0, -105.0), (40.5, -105.0), (41.0, -105.0)]
LINE_MI = haversine_mi(LINE[0], LINE[-1])


def test_checkpoint_marks_include_origin_and_destination() -> None:
    assert checkpoint_distances(60, 25) == [0, 25, 50, 60]
    assert checkpoint_distances(50, 25) == [0, 25, 50]


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_segments_cover_route_exactly(interval: int) -> None:
    cps = sample_checkpoints(LINE, LINE_MI, TimeProfile.linear(LINE_MI, 3600), DEPART, interval)
    assert cps[0].segment_start_mi == 0
    assert cps[-1].segment_end_mi == pytest.approx(LINE_MI)
    for a, b in itertools.pairwise(cps):
        assert a.segment_end_mi == pytest.approx(b.segment_start_mi)
    assert sum(c.segment_mi for c in cps) == pytest.approx(LINE_MI)


def test_positions_follow_the_polyline() -> None:
    cps = sample_checkpoints(LINE, LINE_MI, TimeProfile.linear(LINE_MI, 3600), DEPART, 25)
    assert cps[0].position == LINE[0]
    assert cps[-1].position == LINE[-1]
    assert haversine_mi(LINE[0], cps[1].position) == pytest.approx(25, rel=1e-3)


def test_provider_length_rescales_polyline() -> None:
    # Provider says the road is 10% longer than the straight polyline.
    length = LINE_MI * 1.1
    cps = sample_checkpoints(LINE, length, TimeProfile.linear(length, 3600), DEPART, 25)
    assert cps[-1].distance_mi == pytest.approx(length)
    assert cps[-1].position == LINE[-1]


def test_eta_uses_the_provider_time_profile() -> None:
    # First half of the distance is slow (city), second half fast (interstate).
    half = LINE_MI / 2
    profile = TimeProfile((0.0, half, LINE_MI), (0.0, 3000.0, 3600.0))
    cps = sample_checkpoints(LINE, LINE_MI, profile, DEPART, 10)
    by_distance = {round(c.distance_mi): c for c in cps}
    assert by_distance[10].elapsed_s == pytest.approx(3000 * 10 / half)
    assert cps[-1].eta == DEPART + timedelta(seconds=3600)


def test_time_profile_clamps_outside_range() -> None:
    p = TimeProfile.linear(100, 7200)
    assert p.elapsed_at(-5) == 0
    assert p.elapsed_at(150) == 7200
    assert p.elapsed_at(50) == 3600
