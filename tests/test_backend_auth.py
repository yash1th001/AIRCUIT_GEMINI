from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from jose import jwt

from backend import server


class FakeCollection:
    def __init__(self):
        self.documents = []
        self.indexes = []

    async def find_one(self, query):
        return next((doc for doc in self.documents if all(doc.get(k) == v for k, v in query.items())), None)

    async def insert_one(self, doc):
        self.documents.append(dict(doc))

    async def find_one_and_delete(self, query):
        document = await self.find_one(query)
        if document:
            self.documents.remove(document)
        return document

    async def create_index(self, key, **options):
        self.indexes.append((key, options))


def replace_cookies(client, **cookies):
    client.cookies.clear()
    for key, value in cookies.items():
        client.cookies.set(key, value)


@pytest.fixture
def auth_client(monkeypatch):
    users = FakeCollection()
    refresh_tokens = FakeCollection()
    db = SimpleNamespace(
        users=users,
        refresh_tokens=refresh_tokens,
        resume_analyses=FakeCollection(),
    )
    monkeypatch.setattr(server, "db", db)
    monkeypatch.setattr(server, "SECRET_KEY", "test-key-not-a-real-secret")
    monkeypatch.setattr(server, "COOKIE_SECURE", False)
    server._auth_attempts.clear()
    with TestClient(server.app) as client:
        yield client, db
    server._auth_attempts.clear()


def test_registration_login_refresh_replay_and_logout(auth_client):
    client, db = auth_client
    response = client.post("/api/auth/register", json={
        "email": "  Test.User@Example.COM  ", "password": "eight-characters", "name": "  Test User  ",
    })
    assert response.status_code == 200
    assert response.json()["user"]["email"] == "test.user@example.com"
    assert response.json()["user"]["name"] == "Test User"
    assert "password_hash" not in response.text
    assert {"id", "email", "password_hash", "name", "created_at"} <= set(db.users.documents[0])
    assert db.users.documents[0]["password_hash"] != "eight-characters"
    assert isinstance(db.users.documents[0]["created_at"], datetime)
    assert all("httponly" in cookie.lower() and "samesite=lax" in cookie.lower()
               for cookie in response.headers.get_list("set-cookie"))
    old_refresh = client.cookies[server.REFRESH_COOKIE_NAME]
    access = client.cookies[server.ACCESS_COOKIE_NAME]
    assert jwt.decode(access, server.SECRET_KEY, algorithms=["HS256"])["type"] == "access"
    assert jwt.decode(old_refresh, server.SECRET_KEY, algorithms=["HS256"])["type"] == "refresh"
    assert client.get("/api/me").json()["email"] == "test.user@example.com"

    replace_cookies(client, access_token=old_refresh, refresh_token=old_refresh)
    assert client.get("/api/me").status_code == 401
    replace_cookies(client, access_token=access, refresh_token=access)
    assert client.post("/api/auth/refresh").status_code == 401
    replace_cookies(client, access_token=access, refresh_token=old_refresh)
    refreshed = client.post("/api/auth/refresh")
    assert refreshed.status_code == 200
    new_refresh = refreshed.cookies[server.REFRESH_COOKIE_NAME]
    assert new_refresh != old_refresh
    replace_cookies(client, refresh_token=old_refresh)
    assert client.post("/api/auth/refresh").status_code == 401
    replace_cookies(client, refresh_token=new_refresh)
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/me").status_code == 401
    replace_cookies(client, refresh_token=new_refresh)
    assert client.post("/api/auth/refresh").status_code == 401

    bad = client.post("/api/auth/login", json={"email": "missing@example.com", "password": "wrong"})
    wrong = client.post("/api/auth/login", json={"email": "test.user@example.com", "password": "wrong"})
    assert bad.status_code == wrong.status_code == 401
    assert bad.json() == wrong.json()
    assert client.post("/api/auth/login", json={
        "email": " TEST.USER@example.com ", "password": "eight-characters",
    }).status_code == 200


def test_validation_rate_limit_and_startup_secret(auth_client, monkeypatch):
    client, db = auth_client
    invalid = client.post("/api/auth/register", json={
        "email": "test@example.com", "password": "short", "name": "Test",
    })
    assert invalid.status_code == 422
    assert not db.users.documents
    for _ in range(5):
        assert client.post("/api/auth/login", json={
            "email": "missing@example.com", "password": "incorrect",
        }).status_code == 401
    limited = client.post("/api/auth/login", json={
        "email": "missing@example.com", "password": "incorrect",
    })
    assert limited.status_code == 429
    assert limited.headers["retry-after"] == "60"
    assert ("email", {"unique": True}) in db.users.indexes
    assert ("jti", {"unique": True}) in db.refresh_tokens.indexes
    monkeypatch.setattr(server, "SECRET_KEY", "")
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        import asyncio
        asyncio.run(server.startup_create_indexes())


def test_cookie_only_and_exact_origin(auth_client):
    client, _ = auth_client
    token = server.create_access_token("missing", "missing@example.com")
    assert client.get("/api/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
    allowed = server.cors_origins[0] if server.cors_origins else "http://localhost:5173"
    cors = client.options("/api/me", headers={
        "Origin": allowed,
        "Access-Control-Request-Method": "GET",
    })
    if server.cors_origins:
        assert cors.headers.get("access-control-allow-origin") == allowed
        assert cors.headers.get("access-control-allow-credentials") == "true"
    assert "*" not in server.cors_origins
    foreign = client.options("/api/me", headers={
        "Origin": "https://unauthorized.example",
        "Access-Control-Request-Method": "GET",
    })
    assert foreign.headers.get("access-control-allow-origin") is None


def test_cookie_secure_and_token_lifetimes(auth_client, monkeypatch):
    client, _ = auth_client
    monkeypatch.setattr(server, "COOKIE_SECURE", True)
    monkeypatch.setattr(server, "ACCESS_TTL_MIN", 15)
    monkeypatch.setattr(server, "REFRESH_TTL_DAYS", 7)
    response = client.post("/api/auth/register", json={
        "email": "secure@example.com", "password": "long-enough", "name": "Secure",
    })
    assert response.status_code == 200
    assert all("secure" in cookie.lower() for cookie in response.headers.get_list("set-cookie"))
    access = jwt.decode(response.cookies[server.ACCESS_COOKIE_NAME], server.SECRET_KEY, algorithms=["HS256"])
    refresh = jwt.decode(response.cookies[server.REFRESH_COOKIE_NAME], server.SECRET_KEY, algorithms=["HS256"])
    assert access["exp"] - access["iat"] == 15 * 60
    assert refresh["exp"] - refresh["iat"] == 7 * 24 * 60 * 60
