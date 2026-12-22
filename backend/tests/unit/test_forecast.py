from datetime import UTC, datetime, timedelta

import pytest

from domain.forecast import HourlyForecast

START = datetime(2026, 12, 23, 0, 0, tzinfo=UTC)
FC = HourlyForecast(
    start=START,
    wind_mph=[10, 20, 40],
    gust_mph=[15, 25, 50],
    rain_in_hr=[0.0, 0.2, 0.6],
    snow_in_hr=[0.0, 0.0, 1.5],
)


def test_wind_is_interpolated_between_hours() -> None:
    s = FC.at(START + timedelta(minutes=30))
    assert s is not None
    assert s.wind_mph == pytest.approx(15)
    assert s.gust_mph == pytest.approx(20)


def test_precip_uses_the_hour_ending_after_the_moment() -> None:
    # 01:20 falls in the 01:00–02:00 hour, whose total is stamped 02:00.
    s = FC.at(START + timedelta(hours=1, minutes=20))
    assert s is not None
    assert s.rain_in_hr == 0.6
    assert s.snow_in_hr == 1.5


def test_exact_hour_uses_that_hour() -> None:
    s = FC.at(START + timedelta(hours=1))
    assert s is not None
    assert (s.wind_mph, s.rain_in_hr) == (20, 0.2)


def test_outside_series_returns_none() -> None:
    assert FC.at(START - timedelta(minutes=1)) is None
    assert FC.at(START + timedelta(hours=2, minutes=1)) is None
