"""RSA keys that sign the session tokens (RS256).

FarmLink alone holds the private key and signs; the other farm services (cameras…)
only receive the public key: they can check a token, never make one.

Keys live in .env as one-line PEM text (line breaks written \\n).
Generate a pair once: ``python -m app.core.jwt_keys --write-env .env``
(adds the two lines if missing, prints nothing secret).
"""

from __future__ import annotations

import argparse
from functools import lru_cache
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.core.config import get_settings

MISSING = (
    "JWT_PRIVATE_KEY / JWT_PUBLIC_KEY absentes : lancez "
    "« python -m app.core.jwt_keys --write-env .env » dans backend/"
)


def pem_from_env(value: str) -> str:
    """A PEM kept on one line in .env (\\n) back to its real lines."""
    return value.strip().strip('"').replace("\\n", "\n")


def pem_for_env(pem: str) -> str:
    return pem.strip().replace("\n", "\\n")


def generate_pair() -> tuple[str, str]:
    """A new 2048-bit pair, as PEM text (private, public)."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    public = (
        key.public_key()
        .public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
        .decode()
    )
    return private, public


@lru_cache
def signing_key() -> str:
    value = get_settings().JWT_PRIVATE_KEY
    if not value:
        raise RuntimeError(MISSING)
    return pem_from_env(value)


@lru_cache
def verifying_key() -> str:
    value = get_settings().JWT_PUBLIC_KEY
    if not value:
        raise RuntimeError(MISSING)
    return pem_from_env(value)


def reset_cache() -> None:
    signing_key.cache_clear()
    verifying_key.cache_clear()


def write_env(path: Path) -> bool:
    """Adds a new pair to the .env file if it has none; True when written."""
    text = path.read_text(encoding="utf-8") if path.exists() else ""
    if "JWT_PRIVATE_KEY=" in text and "JWT_PUBLIC_KEY=" in text:
        return False
    private, public = generate_pair()
    lines = [
        "",
        "# Signature des sessions (RS256) — clé privée : ne jamais la committer ni la partager",
        f"JWT_PRIVATE_KEY={pem_for_env(private)}",
        "# Clé publique : à donner aux autres services de la ferme (caméras…)",
        f"JWT_PUBLIC_KEY={pem_for_env(public)}",
    ]
    with path.open("a", encoding="utf-8") as handle:
        if text and not text.endswith("\n"):
            handle.write("\n")
        handle.write("\n".join(lines) + "\n")
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-env", type=Path, required=True, help="fichier .env à compléter")
    arguments = parser.parse_args()
    written = write_env(arguments.write_env)
    print("Clés ajoutées." if written else "Clés déjà présentes : rien changé.")
