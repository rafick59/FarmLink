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
