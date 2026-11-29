from types import SimpleNamespace

from src.security import rate_limiter


def test_rate_limit_accepts_legacy_prefix_alias(monkeypatch):
    observed = []
    monkeypatch.setattr(rate_limiter, "get_client_ip", lambda request: "203.0.113.9")
    monkeypatch.setattr(
        rate_limiter.limiter,
        "check",
        lambda key, max_requests, window_seconds: observed.append(
            (key, max_requests, window_seconds)
        ) or (True, 0),
    )
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="203.0.113.9"))

    dependency = rate_limiter.rate_limit(5, 60, prefix="register")
    assert dependency(request) is True
    assert observed == [("register:203.0.113.9", 5, 60)]


def test_rate_limit_scope_argument_remains_supported(monkeypatch):
    observed = []
    monkeypatch.setattr(rate_limiter, "get_client_ip", lambda request: "203.0.113.10")
    monkeypatch.setattr(
        rate_limiter.limiter,
        "check",
        lambda key, max_requests, window_seconds: observed.append(key) or (True, 0),
    )
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="203.0.113.10"))

    dependency = rate_limiter.rate_limit(3, 30, scope="existing-scope")
    assert dependency(request) is True
    assert observed == ["existing-scope:203.0.113.10"]