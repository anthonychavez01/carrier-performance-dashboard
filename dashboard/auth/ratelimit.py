"""
Small in-memory rate limits. Owner: data & backend.

Per-account lockout lives in users.db (store.py). These limits cover what a
lockout cannot: guessing across many emails from one machine, and asking for
codes over and over. Kept in memory, which is right for one waitress process:
a restart forgets them, and that costs nothing worth protecting.
"""
import threading
import time
from collections import defaultdict, deque

from .errors import fail

_hits = defaultdict(deque)
_lock = threading.Lock()


def hit(key, limit, window_seconds, message='Too many attempts. Please wait and try again.'):
    """Count one event for `key`; 429 too_many_requests past `limit` per window."""
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        while q and q[0] <= now - window_seconds:
            q.popleft()
        if len(q) >= limit:
            retry = int(q[0] + window_seconds - now) + 1
            fail(429, 'too_many_requests', message, retry_after=retry)
        q.append(now)


def wait_left(key, seconds):
    """Seconds until `key` may happen again (0 = now), and mark it as happening."""
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        if q and now - q[-1] < seconds:
            return int(seconds - (now - q[-1])) + 1
        q.clear()
        q.append(now)
        return 0
