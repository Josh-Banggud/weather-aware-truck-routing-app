"""Production settings (Render)."""

from .base import *
from .base import env, env_list

DEBUG = False

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    raise RuntimeError("DJANGO_SECRET_KEY must be set in production")

# Render exposes the public hostname as RENDER_EXTERNAL_HOSTNAME.
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") + env_list("RENDER_EXTERNAL_HOSTNAME")

# Requests arrive via Render's proxy (and Vercel's rewrite) over HTTPS.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_CONTENT_TYPE_NOSNIFF = True
