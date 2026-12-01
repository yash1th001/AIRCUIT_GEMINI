import asyncio

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from backend import server


def test_cache_key_is_scoped_to_user_model_mode_and_prompt():
    base = server.ResultCache._make_key("resume", "jd", user_id="u1", model_name="m1", mode="normal")
    other_user = server.ResultCache._make_key("resume", "jd", user_id="u2", model_name="m1", mode="normal")
    other_model = server.ResultCache._make_key("resume", "jd", user_id="u1", model_name="m2", mode="normal")
    other_mode = server.ResultCache._make_key("resume", "jd", user_id="u1", model_name="m1", mode="ai_analyse")
    assert len({base, other_user, other_model, other_mode}) == 4


def test_invalid_ai_score_is_rejected():
    with pytest.raises(Exception, match="JSON_PARSE_ERROR"):
        server.parse_json_response(
            '{"atsScore": 101, "structureScore": 50, "hasJobDescription": false, '
            '"suggestions": {}, "structureAnalysis": {}}'
        )


def test_missing_jwt_secret_fails_closed(monkeypatch):
    monkeypatch.setattr(server, "SECRET_KEY", None)
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials="not-a-token")
    with pytest.raises(HTTPException) as error:
        asyncio.run(server.get_current_user(credentials))
    assert error.value.status_code == 503
