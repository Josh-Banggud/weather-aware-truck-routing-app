import pytest

from domain.risk import (
    RiskLevel,
    WeatherSample,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
    continuous_score,
)

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)


def sample(wind: float = 0, rain: float = 0, snow: float = 0, gust: float = 0) -> WeatherSample:
    return WeatherSample(wind_mph=wind, gust_mph=gust, rain_in_hr=rain, snow_in_hr=snow)


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, L),
        (24.9, L),
        (25, M),
        (34, M),
        (34.9, M),
        (35, H),
        (44, H),
        (44.9, H),
        (45, S),
        (54, S),
        (54.9, S),
        (55, N),
        (80, N),
    ],
)
def test_wind_bands(mph: float, expected: RiskLevel) -> None:
    assert classify_wind(mph) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, L),
        (0.09, L),
        (0.10, M),
        (0.24, M),
        (0.25, H),
        (0.49, H),
        (0.50, S),
        (1.00, S),  # brief: No Travel is strictly > 1.00
        (1.01, N),
    ],
)
def test_rain_bands(rate: float, expected: RiskLevel) -> None:
    assert classify_rain(rate) == expected


@pytest.mark.parametrize(
    ("rate", "expected"),
    [
        (0, L),
        (0.49, L),
        (0.5, M),
        (0.99, M),
        (1.0, H),
        (1.99, H),
        (2.0, S),
        (3.0, S),  # brief: No Travel is strictly > 3.0
        (3.01, N),
    ],
)
def test_snow_bands(rate: float, expected: RiskLevel) -> None:
    assert classify_snow(rate) == expected


def test_level_is_worst_condition() -> None:
    result = assess(sample(wind=26, rain=0.3, snow=0.1), load_lb=10_000)
    assert result.level == H
    assert (result.wind_level, result.rain_level, result.snow_level) == (M, H, L)
    assert result.reasons == ("Rain 0.30 in/hr → High",)


class TestLoadRules:
    def test_55_mph_is_no_travel_for_any_load(self) -> None:
        assert assess(sample(wind=55), load_lb=0).level == N

    @pytest.mark.parametrize(("load", "expected"), [(30_000, S), (30_001, N)])
    def test_severe_wind_with_heavy_load(self, load: int, expected: RiskLevel) -> None:
        assert assess(sample(wind=45), load_lb=load).level == expected
        assert assess(sample(wind=54.9), load_lb=load).level == expected

    @pytest.mark.parametrize(("load", "expected"), [(40_000, H), (40_001, S)])
    def test_high_wind_with_heavy_load(self, load: int, expected: RiskLevel) -> None:
        assert assess(sample(wind=35), load_lb=load).level == expected
        assert assess(sample(wind=44.9), load_lb=load).level == expected

    def test_heavy_load_below_35_mph_is_unchanged(self) -> None:
        assert assess(sample(wind=34.9), load_lb=80_000).level == M

    def test_load_rule_never_lowers_level(self) -> None:
        # High-band wind + heavy load gives Severe, but No Travel snow must stay No Travel.
        assert assess(sample(wind=40, snow=4.0), load_lb=45_000).level == N

    def test_load_reason_is_reported_first(self) -> None:
        result = assess(sample(wind=47), load_lb=35_000)
        assert result.level == N
        assert result.reasons[0].startswith("Wind 47 mph with load over 30,000 lb")


@pytest.mark.parametrize(
    ("s", "load"),
    [
        (sample(wind=30), 0),
        (sample(wind=40), 45_000),
        (sample(wind=50), 35_000),
        (sample(rain=0.3, snow=0.6), 0),
        (sample(rain=1.0), 0),
    ],
)
def test_continuous_score_never_below_level(s: WeatherSample, load: int) -> None:
    assert continuous_score(s, load) >= assess(s, load).level


def test_continuous_score_interpolates_within_band() -> None:
    assert continuous_score(sample(wind=30), 0) == pytest.approx(1.5)
    assert continuous_score(sample(), 0) == 0
