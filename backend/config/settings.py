import os
import sys
from pathlib import Path

import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')


def _env_list(name, default=''):
    # `or`, not a default argument: Render stores a key left blank in the UI as
    # an empty string, and an empty ALLOWED_HOSTS answers 400 DisallowedHost to
    # every request once DEBUG is off.
    raw = os.getenv(name) or default
    return [item.strip() for item in raw.split(',') if item.strip()]


SECRET_KEY = os.getenv('SECRET_KEY', 'django-insecure-news247-dev-key-not-for-production')
DEBUG = os.getenv('DEBUG', 'True').lower() in ('1', 'true', 'yes')
ALLOWED_HOSTS = _env_list('ALLOWED_HOSTS', 'localhost,127.0.0.1')

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework.authtoken',
    'corsheaders',
    # The auth stack, carried over whole: accounts is the sign-in app with its own
    # user model, adminpanel the console's seats/2FA/audit, common the doors both
    # of them and every member API stand on.
    'apps.common',
    'apps.accounts',
    'apps.adminpanel',
    # One app per feature, per the build order in the requirements sheet:
    # stories/editions (sections 2-5), desk/publishing (8-9), letter/alerts (6-7),
    # advertising/search/seo/pages (10-13), media (photos).
    'stories.apps.StoriesConfig',
    'editions.apps.EditionsConfig',
    'letter.apps.LetterConfig',
    'alerts.apps.AlertsConfig',
    'desk.apps.DeskConfig',
    'publishing.apps.PublishingConfig',
    'advertising.apps.AdvertisingConfig',
    'search.apps.SearchConfig',
    'seo.apps.SeoConfig',
    'pages.apps.PagesConfig',
    'media.apps.MediaConfig',
    'analytics.apps.AnalyticsConfig',
    'social.apps.SocialConfig',
]

MIDDLEWARE = [
    # First so the id is already stamped when a later middleware short-circuits a
    # request with a 403 or a 400.
    'apps.common.middleware.RequestIdMiddleware',
    'apps.common.middleware.ApiSlashMiddleware',
    'django.middleware.security.SecurityMiddleware',
    # gunicorn serves no files itself; WhiteNoise serves the collected statics.
    'whitenoise.middleware.WhiteNoiseMiddleware',
    # Compresses JSON and HTML responses (streaming file responses are skipped).
    'django.middleware.gzip.GZipMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'apps.common.security.SecurityHeadersMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

DATABASES = {
    'default': dj_database_url.config(
        default='postgres://postgres:postgres@localhost:5432/news247',
        conn_max_age=60,
    ),
}

AUTH_USER_MODEL = 'accounts.User'

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Kathmandu'
USE_I18N = True
# Reader editions served by the translation service; override with EDITION_LANGUAGES=en,ne,... on Render.
EDITION_LANGUAGES = tuple(
    code.strip().lower() for code in os.environ.get('EDITION_LANGUAGES', 'en,ne,hi,zh,es,ru,fr').split(',') if code.strip()
)
USE_TZ = True

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
MEDIA_URL = '/media/'
# backend/media is the media app's package; uploaded photos must not land inside it.
# Point MEDIA_ROOT at a mounted persistent disk on Render so covers survive deploys.
MEDIA_ROOT = Path(os.getenv('MEDIA_ROOT') or str(BASE_DIR / 'mediafiles'))

CORS_ALLOWED_ORIGINS = _env_list('CORS_ALLOWED_ORIGINS', 'http://localhost:3000')
# The desk is served on its own admin. host, so the reader's origin list does not
# cover it. Regexes add the desk's hosts beside the reader's.
CORS_ALLOWED_ORIGIN_REGEXES = [
    r'^http://(admin\.)?localhost(:\d+)?$',
    r'^http://(admin\.)?127\.0\.0\.1(:\d+)?$',
    r'^https://(admin\.|www\.)?news-24\.today$',
]
CORS_ALLOW_CREDENTIALS = True
# The browser's Origin on a same-site call written against the API host. The frontend
# proxies /api to this backend, so the origin it names is the site's own, not ours.
CSRF_TRUSTED_ORIGINS = _env_list('CSRF_TRUSTED_ORIGINS')

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'apps.accounts.auth.CookieJWTAuthentication',
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.AllowAny',
    ],
    # News247's list endpoints shape their own pages; a global paginator would
    # rewrite every reader response into {next, results}.
    'DEFAULT_PAGINATION_CLASS': None,
    'EXCEPTION_HANDLER': 'apps.common.errors.exception_handler',
    'DEFAULT_THROTTLE_CLASSES': [
        'apps.common.throttles.DeskAnonThrottle',
        'apps.common.throttles.DeskUserThrottle',
    ],
    # The read ceilings are the console's rows now (apps.adminpanel settings desk);
    # these rates are only what a request is measured against while that desk
    # itself cannot be read.
    'DEFAULT_THROTTLE_RATES': {
        'anon': '120/min',
        'user': '600/min',
    },
}

# Throttle counters, the settings desk's cached rows and the device-trust map all
# live here between requests. LocMem's own ceiling is small enough that a minute of
# distinct addresses evicts each other's counters, and a limiter that cannot see its
# own keys is not one; it is per process, so a second web worker needs Redis here.
CACHES = {
    'default': {
        'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        'LOCATION': 'news247',
        'MAX_ENTRIES': int(os.getenv('DJANGO_CACHE_MAX_ENTRIES') or '10000'),
        'CULL_FREQUENCY': int(os.getenv('DJANGO_CACHE_CULL_FREQUENCY') or '3'),
    }
}

# Nothing in this deployment runs a worker, so tasks execute inline. Reaching for a
# broker by default once cost every sign-in a 500. Set CELERY_ALWAYS_EAGER=0 at the
# same time as you add a `celery worker` service, never before.
CELERY_BROKER_URL = os.getenv('REDIS_URL') or 'redis://127.0.0.1:6379/0'
CELERY_RESULT_BACKEND = CELERY_BROKER_URL
CELERY_TASK_ALWAYS_EAGER = (os.getenv('CELERY_ALWAYS_EAGER') or '1') == '1'
CELERY_TASK_EAGER_PROPAGATES = False
CELERY_BEAT_SCHEDULE = {
    'prune-expired-auth-rows': {
        'task': 'apps.accounts.tasks.prune_expired_auth_rows',
        'schedule': 3600.0,
    },
}

# `get_connection()` — and therefore send_mail — reads EMAIL_BACKEND. The console
# backend keeps a code in the service log until real SMTP lands, so a development box
# sends nothing anywhere by accident.
EMAIL_BACKEND = os.getenv('EMAIL_BACKEND') or 'django.core.mail.backends.console.EmailBackend'
DEFAULT_EMAIL_BACKEND = EMAIL_BACKEND
# Python opens a socket with no deadline, so one unreachable SMTP host was enough to
# hold a sign-up request open until the proxy gave up — which is the spinner, not a bug
# in the form. Ten seconds is longer than any working send.
EMAIL_TIMEOUT = float(os.getenv('EMAIL_TIMEOUT') or '10')
EMAIL_HOST = os.getenv('EMAIL_HOST') or 'localhost'
EMAIL_PORT = int(os.getenv('EMAIL_PORT') or '25')
EMAIL_HOST_USER = os.getenv('EMAIL_HOST_USER') or ''
EMAIL_HOST_PASSWORD = os.getenv('EMAIL_HOST_PASSWORD') or ''
# Both encryption flags stay False when unset, because the text 'False' is truthy in
# Python.
EMAIL_USE_TLS = (os.getenv('EMAIL_USE_TLS') or '').lower() in ('1', 'true', 'yes')
EMAIL_USE_SSL = (os.getenv('EMAIL_USE_SSL') or '').lower() in ('1', 'true', 'yes')
# A public absolute URL is required by mail clients, and a link in a letter has to
# start somewhere; the desk's pages ride on it too.
SITE_URL = (os.getenv('SITE_URL') or 'https://www.news-24.today').rstrip('/')
# Public origin of this Django API, used in confirm and unsubscribe links. When
# unset they ride on SITE_URL, whose /api/* paths the frontend proxies here.
API_PUBLIC_URL = (os.getenv('API_PUBLIC_URL') or '').rstrip('/')
DEFAULT_FROM_EMAIL = os.getenv('DEFAULT_FROM_EMAIL') or 'no-reply@news-24.today'
SERVER_EMAIL = DEFAULT_FROM_EMAIL
EMAIL_LOGO_URL = os.getenv('EMAIL_LOGO_URL') or ''
# Resend, Postmark and the rest refuse a letter whose sender domain was never proved
# in their dashboard, so the key is a setting and not a string in the call. With
# EMAIL_BACKEND set to apps.common.email.EmailBackend this is the only row to fill.
RESEND_API_KEY = os.getenv('RESEND_API_KEY') or ''
RESEND_API_URL = os.getenv('RESEND_API_URL') or 'https://api.resend.com/emails'
# The Google door on the member sign-in. Unset means the button never appears.
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '')
# The name an authenticator app prints beside the six-digit code.
ADMIN_2FA_ISSUER = os.getenv('ADMIN_2FA_ISSUER') or 'News247'

# Cloudflare Turnstile, the bot check in front of the credential doors. The site key
# is public and travels to every login screen; the secret stays here. Neither row set
# means no check runs, so a development box can leave both out.
TURNSTILE_SITE_KEY = (os.getenv('TURNSTILE_SITE_KEY') or '').strip()
TURNSTILE_SECRET_KEY = (os.getenv('TURNSTILE_SECRET_KEY') or '').strip()
# Checking a token and demanding one are separate: off means a request that carries a
# token is answered and one that dodges it is not.
TURNSTILE_STRICT = (os.getenv('TURNSTILE_STRICT') or '0').strip() == '1'

# The two names the ported limiter reads, kept with the code rather than renamed.
EXPOSING_RATE_LIMITS = (os.getenv('EXPOSING_RATE_LIMITS') or '1') == '1'
# How many trusted proxies stand in front of the app, each appending the address it
# saw to X-Forwarded-For. Render is one, so the requester never gets a vote on what
# the throttles count.
EXPOSING_NUM_PROXIES = int(os.getenv('NUM_PROXIES') or '1')

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_BROWSER_XSS_FILTER = True
X_FRAME_OPTIONS = 'DENY'
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = 'Lax'
CSRF_COOKIE_SAMESITE = 'Lax'
if not DEBUG:
    # Render and Vercel both terminate TLS at their proxy, so the app only sees
    # http:// unless the forwarded protocol is trusted.
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

# Hosted platforms keep a log, not a file, and that log is the only way to learn what
# a "server could not finish that request" screenshot actually was. stdout, and every
# line carries the request id the client was handed back.
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'filters': {'request_id': {'()': 'apps.common.middleware.RequestIdFilter'}},
    'formatters': {
        'request': {'format': '%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s'},
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'request',
            'filters': ['request_id'],
            'stream': 'ext://sys.stdout',
        },
    },
    'root': {'handlers': ['console'], 'level': 'WARNING'},
    'loggers': {
        # Ours: failed requests, slow requests, swallowed mail failures.
        'apps': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        'config': {'handlers': ['console'], 'level': 'INFO', 'propagate': False},
        # The traceback for a 500. RequestIdMiddleware already writes the one-line
        # summary of every 4xx, so this stays at ERROR rather than saying it twice.
        'django.request': {'handlers': ['console'], 'level': 'ERROR', 'propagate': False},
        'django.security': {'handlers': ['console'], 'level': 'WARNING', 'propagate': False},
    },
}

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
# See apps/common/hashing.py: Django's own default work factor costs 3.4s per sign-in
# on a half-core, and sign-in is the first thing every visitor does. The second entry
# still verifies the hashes the old default wrote, so accounts migrate one login at a
# time.
PASSWORD_HASHERS = [
    'apps.common.hashing.WorkFactorPasswordHasher',
    'django.contrib.auth.hashers.PBKDF2PasswordHasher',
    'django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher',
    'django.contrib.auth.hashers.Argon2PasswordHasher',
    'django.contrib.auth.hashers.BCryptSHA256PasswordHasher',
    'django.contrib.auth.hashers.ScryptPasswordHasher',
]
if 'test' in sys.argv:
    PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
