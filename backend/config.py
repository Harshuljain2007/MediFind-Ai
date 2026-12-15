import os
import secrets
from dotenv import load_dotenv

load_dotenv()


class Config:
    SECRET_KEY = os.environ.get("JWT_SECRET") or secrets.token_hex(32)
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "MYSQL_URI",
        "mysql+pymysql://medifind_user:change_me@localhost:3306/medifind_ai",
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 300,
    }
    GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
    ADMIN_PASSCODE = os.environ.get("ADMIN_PASSCODE", "")
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.environ.get("CORS_ORIGINS", "http://localhost:3000").split(",")
        if origin.strip()
    ]
    STALE_STOCK_HOURS = int(os.environ.get("STALE_STOCK_HOURS", "72"))
