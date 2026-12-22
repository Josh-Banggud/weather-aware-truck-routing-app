"""Hourly forecast series and sampling them at an arbitrary moment.

Weather APIs report hourly values with two different meanings:

* Wind and gusts are *instantaneous* at the timestamp, so the value between two
  hours is linearly interpolated.
* Rain and snowfall are *totals for the preceding hour* (the value stamped
  14:00 fell between 13:00 and 14:00). That total is already an in/hr rate for
  that hour, so a moment such as 13:20 takes the 14:00 value unchanged.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from .risk import WeatherSample

HOUR = timedelta(hours=1)


@dataclass(frozen=True)
class HourlyForecast:
    """Hourly series for one location, all lists aligned to `start` + i hours (UTC)."""

    start: datetime
    wind_mph: Sequence[float]
    gust_mph: Sequence[float]
    rain_in_hr: Sequence[float]
    snow_in_hr: Sequence[float]

    @property
    def hours(self) -> int:
        return len(self.wind_mph)

    @property
    def end(self) -> datetime:
        return self.start + HOUR * (self.hours - 1)

    def covers(self, moment: datetime) -> bool:
        return self.start <= moment <= self.end

    def at(self, moment: datetime) -> WeatherSample | None:
        """Conditions at `moment`, or None when it falls outside the series."""
        if self.hours == 0 or not self.covers(moment):
            return None
        offset_h = (moment - self.start) / HOUR
        lo = math.floor(offset_h)
        hi = min(lo + 1, self.hours - 1)
        frac = offset_h - lo

        def lerp(values: Sequence[float]) -> float:
            return values[lo] + (values[hi] - values[lo]) * frac

        # Accumulations: the value stamped at the *end* of the hour containing `moment`.
        acc = lo if frac == 0 else hi
        return WeatherSample(
            wind_mph=lerp(self.wind_mph),
            gust_mph=lerp(self.gust_mph),
            rain_in_hr=self.rain_in_hr[acc],
            snow_in_hr=self.snow_in_hr[acc],
        )

    def hour_index(self, moment: datetime) -> int | None:
        idx = round((moment - self.start) / HOUR)
        return idx if 0 <= idx < self.hours else None


def floor_hour(moment: datetime) -> datetime:
    return moment.replace(minute=0, second=0, microsecond=0)
