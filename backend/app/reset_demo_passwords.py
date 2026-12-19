"""One-time script to set SEED_DEMO_PASSWORD on seeded demo farmer/operator accounts.

Usage (from backend/):
    python -m app.reset_demo_passwords
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from pwdlib import PasswordHash
from sqlalchemy import or_, select

import app.models  # noqa: F401
from app.core.db import SessionLocal
from app.models.user import User
from app.seed import FARMER_NAMES, OPERATOR_SPECS


def reset_demo_passwords() -> int:
    env_path = Path(__file__).resolve().parents[1] / ".env"
    load_dotenv(env_path)

    demo_password = os.getenv("SEED_DEMO_PASSWORD")
    if not demo_password or not demo_password.strip():
        print(
            "ERROR: SEED_DEMO_PASSWORD is missing or empty in backend/.env or environment.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    operator_phones = [f"91000000{idx:02d}" for idx in range(1, len(OPERATOR_SPECS) + 1)]
    farmer_phones = [f"92000000{idx:02d}" for idx in range(1, len(FARMER_NAMES) + 1)]

    password_hash = PasswordHash.recommended().hash(demo_password)

    with SessionLocal() as db:
        users = db.scalars(
            select(User).where(
                or_(
                    (User.phone.in_(operator_phones)) & (User.role == "operator"),
                    (User.phone.in_(farmer_phones)) & (User.role == "farmer"),
                )
            )
        ).all()

        for user in users:
            user.password_hash = password_hash

        db.commit()
        return len(users)


if __name__ == "__main__":
    updated_count = reset_demo_passwords()
    print(f"RESET_DEMO_PASSWORDS_OK updated={updated_count}")
