"""Test settings: no network-dependent defaults, isolated in-memory cache."""

from .base import *
from .base import REST_FRAMEWORK

DEBUG = False
ALLOWED_HOSTS = ["testserver", "localhost"]

CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

REST_FRAMEWORK["DEFAULT_THROTTLE_CLASSES"] = []

ROUTING_PROVIDER = "osrm"
GEOCODING_PROVIDER = "open_meteo"
TOMTOM_API_KEY = ""

# No collected static files in tests; WhiteNoise would warn on every request.
MIDDLEWARE = [m for m in MIDDLEWARE if "whitenoise" not in m]
