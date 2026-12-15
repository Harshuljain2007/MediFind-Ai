from datetime import datetime, timezone
from flask import Blueprint, g, jsonify, request
from sqlalchemy import func
from models import (
    AdminActivityLog,
    Medicine,
    MedicineCategory,
    Pharmacy,
    PharmacyInventory,
    PharmacyVerification,
    SearchHistory,
    User,
    db,
)
from routes.auth import require_role

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@admin_bp.get("/dashboard")
@require_role("admin")
def dashboard():
    return jsonify(
        {
            "stats": {
                "total_users": User.query.count(),
                "total_pharmacies": Pharmacy.query.count(),
                "verified_pharmacies": Pharmacy.query.filter_by(verification_status="verified").count(),
                "pending_pharmacies": Pharmacy.query.filter_by(verification_status="pending").count(),
                "total_medicines": Medicine.query.count(),
                "total_inventory_records": PharmacyInventory.query.count(),
                "available_inventory": PharmacyInventory.query.filter_by(availability_status="available").count(),
                "low_stock_inventory": PharmacyInventory.query.filter_by(availability_status="low_stock").count(),
                "out_of_stock_inventory": PharmacyInventory.query.filter_by(availability_status="out_of_stock").count(),
                "total_searches": SearchHistory.query.count(),
            }
        }
    )


@admin_bp.get("/pharmacies")
@require_role("admin")
def admin_pharmacies():
    pharmacies = Pharmacy.query.order_by(Pharmacy.created_at.desc()).all()
    return jsonify({"pharmacies": [p.to_dict() for p in pharmacies]})


@admin_bp.put("/pharmacies/<int:pharmacy_id>/verify")
@require_role("admin")
def verify_pharmacy(pharmacy_id: int):
    pharmacy = db.session.get(Pharmacy, pharmacy_id)
    if not pharmacy:
        return jsonify({"error": "Pharmacy not found."}), 404

    data = request.get_json(silent=True) or {}
    status = (data.get("status") or "").strip()
    notes = (data.get("notes") or "").strip()
    if status not in ("verified", "rejected", "suspended", "pending"):
        return jsonify({"error": "Invalid verification status."}), 400

    pharmacy.verification_status = status
    db.session.add(
        PharmacyVerification(
            pharmacy_id=pharmacy.id,
            reviewed_by_admin_id=g.current_user.id,
            status=status,
            review_notes=notes or f"Status updated to {status} by administrator.",
            reviewed_at=datetime.now(timezone.utc).replace(tzinfo=None),
        )
    )
    db.session.add(
        AdminActivityLog(
            admin_user_id=g.current_user.id,
            action_type="PHARMACY_VERIFICATION",
            target_entity="pharmacies",
            target_id=pharmacy.id,
            summary=f"Set {pharmacy.name} verification status to {status}",
        )
    )
    db.session.commit()
    return jsonify({"pharmacy": pharmacy.to_dict()})


@admin_bp.get("/users")
@require_role("admin")
def admin_users():
    users = User.query.order_by(User.created_at.desc()).all()
    return jsonify({"users": [u.to_safe_dict() for u in users]})


@admin_bp.put("/users/<int:user_id>/suspend")
@require_role("admin")
def suspend_user(user_id: int):
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404
    if user.id == g.current_user.id:
        return jsonify({"error": "Cannot suspend your own administrator account."}), 400

    data = request.get_json(silent=True) or {}
    user.is_suspended = bool(data.get("is_suspended", True))
    db.session.add(
        AdminActivityLog(
            admin_user_id=g.current_user.id,
            action_type="USER_SUSPENSION",
            target_entity="users",
            target_id=user.id,
            summary=f"{'Suspended' if user.is_suspended else 'Restored'} user {user.email}",
        )
    )
    db.session.commit()
    return jsonify({"user": user.to_safe_dict()})


@admin_bp.get("/reports")
@require_role("admin")
def reports():
    top_searches = (
        db.session.query(SearchHistory.query_text, func.count(SearchHistory.id).label("count"))
        .group_by(SearchHistory.query_text)
        .order_by(func.count(SearchHistory.id).desc())
        .limit(8)
        .all()
    )
    unavailable_meds = (
        db.session.query(Medicine.generic_name, func.count(PharmacyInventory.id).label("count"))
        .join(PharmacyInventory)
        .filter(PharmacyInventory.availability_status == "out_of_stock")
        .group_by(Medicine.generic_name)
        .order_by(func.count(PharmacyInventory.id).desc())
        .limit(8)
        .all()
    )
    categories = [
        {"id": c.id, "name": c.name, "description": c.description}
        for c in MedicineCategory.query.order_by(MedicineCategory.name.asc()).all()
    ]
    logs = AdminActivityLog.query.order_by(AdminActivityLog.created_at.desc()).limit(25).all()
    return jsonify(
        {
            "top_searches": [{"query": r[0], "count": r[1]} for r in top_searches],
            "frequently_unavailable": [{"medicine": r[0], "count": r[1]} for r in unavailable_meds],
            "categories": categories,
            "activity_logs": [
                {
                    "id": l.id,
                    "action_type": l.action_type,
                    "summary": l.summary,
                    "created_at": l.created_at.isoformat(),
                }
                for l in logs
            ],
        }
    )


@admin_bp.post("/categories")
@require_role("admin")
def create_category():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if len(name) < 2:
        return jsonify({"error": "Category name is required."}), 400
    if MedicineCategory.query.filter_by(name=name).first():
        return jsonify({"error": "Category already exists."}), 409
    cat = MedicineCategory(name=name, description=(data.get("description") or "").strip() or None)
    db.session.add(cat)
    db.session.commit()
    return jsonify({"category": {"id": cat.id, "name": cat.name, "description": cat.description}}), 201


@admin_bp.post("/medicines")
@require_role("admin")
def create_medicine():
    from models import MedicineIngredient
    from services.composition_matcher import normalize_ingredient_token

    data = request.get_json(silent=True) or {}
    required = ["generic_name", "strength", "dosage_form", "category_id", "normalized_composition"]
    for field in required:
        if not data.get(field):
            return jsonify({"error": f"Field '{field}' is required."}), 400

    med = Medicine(
        category_id=int(data["category_id"]),
        generic_name=data["generic_name"].strip(),
        brand_examples=(data.get("brand_examples") or "").strip() or None,
        manufacturer=(data.get("manufacturer") or "").strip() or None,
        strength=data["strength"].strip(),
        dosage_form=data["dosage_form"].strip(),
        pack_size=(data.get("pack_size") or "10 units").strip(),
        normalized_composition=data["normalized_composition"].strip(),
        description=(data.get("description") or "").strip() or None,
        requires_prescription=bool(data.get("requires_prescription", True)),
        is_demo=False,
    )
    db.session.add(med)
    db.session.flush()
    for part in med.normalized_composition.split("+"):
        clean = part.strip()
        if clean:
            db.session.add(
                MedicineIngredient(
                    medicine_id=med.id,
                    ingredient_name=clean,
                    normalized_name=normalize_ingredient_token(clean),
                    strength_value=med.strength,
                )
            )
    db.session.add(
        AdminActivityLog(
            admin_user_id=g.current_user.id,
            action_type="CATALOG_CREATE",
            target_entity="medicines",
            target_id=med.id,
            summary=f"Added {med.generic_name} {med.strength} ({med.dosage_form}) to catalog",
        )
    )
    db.session.commit()
    return jsonify({"medicine": med.to_dict()}), 201
