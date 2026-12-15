from datetime import datetime, timedelta, timezone
from functools import wraps
import jwt
from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash
from models import AdminActivityLog, User, db

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "email": user.email,
        "iat": now,
        "exp": now + timedelta(hours=24),
    }
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm="HS256")


def decode_optional_user():
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])
        user = db.session.get(User, int(payload["sub"]))
        if user and not user.is_suspended and user.is_active:
            return user
    except Exception:
        return None
    return None


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = decode_optional_user()
        if not user:
            return jsonify({"error": "Authentication required or session expired."}), 401
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def require_role(*roles):
    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            if g.current_user.role not in roles:
                return jsonify({"error": "Insufficient permissions for this action."}), 403
            return fn(*args, **kwargs)

        return wrapper

    return decorator


@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    full_name = (data.get("full_name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    role = (data.get("role") or "customer").strip()
    phone = (data.get("phone") or "").strip() or None
    city = (data.get("city") or "").strip() or None
    pin_code = (data.get("pin_code") or "").strip() or None

    if len(full_name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if "@" not in email or "." not in email:
        return jsonify({"error": "Please enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400
    if role not in ("customer", "pharmacy_owner"):
        return jsonify({"error": "Public registration supports customer or pharmacy_owner roles only."}), 400

    existing = User.query.filter_by(email=email).first()
    if existing:
        return jsonify({"error": "An account with this email already exists."}), 409

    user = User(
        full_name=full_name,
        email=email,
        password_hash=generate_password_hash(password),
        phone=phone,
        city=city,
        pin_code=pin_code,
        role=role,
    )
    db.session.add(user)
    db.session.commit()

    token = create_access_token(user)
    return jsonify({"token": token, "user": user.to_safe_dict()}), 201


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid email or password."}), 401
    if user.is_suspended or not user.is_active:
        return jsonify({"error": "This account is suspended. Contact platform administration."}), 403

    token = create_access_token(user)
    return jsonify({"token": token, "user": user.to_safe_dict()}), 200


@auth_bp.post("/admin/claim")
def claim_admin():
    """
    First-run admin bootstrap or ADMIN_PASSCODE verification.
    Locks out claiming once an admin exists unless ADMIN_PASSCODE matches.
    """
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "admin@medifind.local").strip().lower()
    password = data.get("password") or ""
    full_name = (data.get("full_name") or "Platform Administrator").strip()
    env_passcode = current_app.config.get("ADMIN_PASSCODE", "").strip()

    if len(password) < 8:
        return jsonify({"error": "Administrator password must be at least 8 characters."}), 400

    existing_admin = User.query.filter_by(role="admin").first()
    if env_passcode:
        if password != env_passcode:
            return jsonify({"error": "Invalid administrator passcode."}), 401
        if not existing_admin:
            existing_admin = User(
                full_name=full_name,
                email=email,
                password_hash=generate_password_hash(password),
                role="admin",
            )
            db.session.add(existing_admin)
            db.session.commit()
        token = create_access_token(existing_admin)
        return jsonify({"token": token, "user": existing_admin.to_safe_dict()}), 200

    if existing_admin:
        return jsonify({"error": "Administrator account already claimed. Please sign in with your credentials."}), 409

    admin = User(
        full_name=full_name,
        email=email,
        password_hash=generate_password_hash(password),
        role="admin",
    )
    db.session.add(admin)
    db.session.flush()
    db.session.add(
        AdminActivityLog(
            admin_user_id=admin.id,
            action_type="ADMIN_CLAIM",
            target_entity="users",
            target_id=admin.id,
            summary=f"Initial administrator claimed by {email}",
        )
    )
    db.session.commit()
    token = create_access_token(admin)
    return jsonify({"token": token, "user": admin.to_safe_dict()}), 201


@auth_bp.get("/me")
@require_auth
def me():
    return jsonify({"user": g.current_user.to_safe_dict()}), 200


@auth_bp.put("/me")
@require_auth
def update_me():
    data = request.get_json(silent=True) or {}
    user = g.current_user
    if "full_name" in data and len((data["full_name"] or "").strip()) >= 2:
        user.full_name = data["full_name"].strip()
    if "phone" in data:
        user.phone = (data["phone"] or "").strip() or None
    if "city" in data:
        user.city = (data["city"] or "").strip() or None
    if "pin_code" in data:
        user.pin_code = (data["pin_code"] or "").strip() or None
    if "share_location_default" in data:
        user.share_location_default = bool(data["share_location_default"])
    if "save_search_history" in data:
        user.save_search_history = bool(data["save_search_history"])
    db.session.commit()
    return jsonify({"user": user.to_safe_dict()}), 200
