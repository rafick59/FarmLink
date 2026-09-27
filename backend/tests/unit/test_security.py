from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_password_hash,
    verify_password,
)


def test_password_hash_verification_round_trip() -> None:
    hashed = get_password_hash("correct horse battery staple")

    assert verify_password("correct horse battery staple", hashed)
    assert not verify_password("wrong password", hashed)


def test_access_token_contains_subject_and_type() -> None:
    token = create_access_token("user-123", {"roles": ["SYSTEM_ADMIN"]})

    payload = decode_token(token)

    assert payload["sub"] == "user-123"
    assert payload["type"] == "access"
    assert payload["roles"] == ["SYSTEM_ADMIN"]


def test_refresh_token_is_distinct_from_an_access_token() -> None:
    payload = decode_token(create_refresh_token("user-123"))

    assert payload["sub"] == "user-123"
    assert payload["type"] == "refresh"


def test_tokens_are_signed_rs256_and_checked_with_the_public_key_only() -> None:
    import pytest
    from fastapi import HTTPException
    from jose import jwt

    from app.core.jwt_keys import verifying_key

    token = create_access_token("user-123", {"farms": [{"farm_id": "f1", "role": "FARM_OWNER"}]})
    assert jwt.get_unverified_header(token)["alg"] == "RS256"
    # What another farm service does: only the public key.
    claims = jwt.decode(token, verifying_key(), algorithms=["RS256"], issuer="farmlink")
    assert claims["farms"] == [{"farm_id": "f1", "role": "FARM_OWNER"}]
    # An old shared-secret token is refused.
    forged = jwt.encode(
        {"sub": "user-123", "type": "access", "iss": "farmlink"}, "secret", algorithm="HS256"
    )
    with pytest.raises(HTTPException):
        decode_token(forged)
