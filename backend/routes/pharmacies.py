from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_
from models import Pharmacy, PharmacyInventory, PharmacyVerification, UserFavorite, db
from routes.auth import require_auth, require_role
from routes.medicines import is_stock_stale
from services.composition_matcher import haversine_km

pharmacies_bp = Blueprint("pharmacies", __name__, url_prefix="/api/pharmacies")


@pharmacies_bp.get("")
def list_pharmacies():
    city = (request.args.get("city") or "").strip()
    verified_only = request.args.get("verified_only", "false").lower() == "true"

    query = Pharmacy.query
    if verified_only:
        query = query.filter(Pharmacy.verification_status == "verified")
    if city:
        query = query.filter(
            or_(
                Pharmacy.city.ilike(f"%{city}%"),
                Pharmacy.area.ilike(f"%{city}%"),
                Pharmacy.pin_code.ilike(f"%{city}%"),
            )
        )
    pharmacies = query.order_by(Pharmacy.verification_status.asc(), Pharmacy.name.asc()).all()
    return jsonify({"pharmacies": [p.to_dict() for p in pharmacies]})


@pharmacies_bp.get("/nearby")
def nearby_pharmacies():
    lat = request.args.get("lat", type=float)
    lng = request.args.get("lng", type=float)
    radius_km = request.args.get("radius_km", default=15.0, type=float)
    area_query = (request.args.get("q") or "").strip()

    query = Pharmacy.query.filter(Pharmacy.verification_status != "suspended")
    if area_query:
        query = query.filter(
            or_(
                Pharmacy.city.ilike(f"%{area_query}%"),
                Pharmacy.area.ilike(f"%{area_query}%"),
                Pharmacy.pin_code.ilike(f"%{area_query}%"),
                Pharmacy.name.ilike(f"%{area_query}%"),
            )
        )

    pharmacies = query.all()
    results = []
    for p in pharmacies:
        dist = haversine_km(lat, lng, float(p.latitude), float(p.longitude)) if (lat is not None and lng is not None) else None
        if dist is not None and dist > radius_km and not area_query:
            continue
        available_count = PharmacyInventory.query.filter(
            PharmacyInventory.pharmacy_id == p.id,
            PharmacyInventory.availability_status.in_(["available", "low_stock"]),
        ).count()
        item = p.to_dict()
        item["distance_km"] = dist
        item["available_medicines_count"] = available_count
        results.append(item)

    if lat is not None and lng is not None:
        results.sort(key=lambda x: x["distance_km"] if x["distance_km"] is not None else 9999)
    return jsonify({"pharmacies": results})


@pharmacies_bp.get("/<int:pharmacy_id>")
def get_pharmacy(pharmacy_id: int):
    pharmacy = db.session.get(Pharmacy, pharmacy_id)
    if not pharmacy:
        return jsonify({"error": "Pharmacy not found."}), 404

    inventory = []
    for inv in pharmacy.inventory_items:
        stale = is_stock_stale(inv.last_stock_update)
        inventory.append(
            {
                "inventory_id": inv.id,
                "medicine": inv.medicine.to_dict(),
                "quantity": inv.quantity,
                "listed_price": float(inv.listed_price),
                "currency": inv.currency,
                "availability_status": inv.availability_status,
                "last_stock_update": inv.last_stock_update.isoformat(),
                "is_stale": stale,
                "availability_note": "Availability not recently confirmed" if stale else "Recently updated by pharmacy",
            }
        )

    return jsonify({"pharmacy": pharmacy.to_dict(), "inventory": inventory})


@pharmacies_bp.post("/register")
@require_role("pharmacy_owner", "admin")
def register_pharmacy():
    data = request.get_json(silent=True) or {}
    required = ["name", "license_number", "address_line", "area", "city", "state", "pin_code", "latitude", "longitude", "phone"]
    for field in required:
        if data.get(field) in (None, ""):
            return jsonify({"error": f"Field '{field}' is required."}), 400

    if Pharmacy.query.filter_by(license_number=data["license_number"].strip()).first():
        return jsonify({"error": "A pharmacy with this license number is already registered."}), 409

    pharmacy = Pharmacy(
        owner_id=g.current_user.id,
        name=data["name"].strip(),
        license_number=data["license_number"].strip(),
        address_line=data["address_line"].strip(),
        area=data["area"].strip(),
        city=data["city"].strip(),
        state=data["state"].strip(),
        pin_code=data["pin_code"].strip(),
        latitude=float(data["latitude"]),
        longitude=float(data["longitude"]),
        phone=data["phone"].strip(),
        email=(data.get("email") or "").strip() or g.current_user.email,
        operating_hours=(data.get("operating_hours") or "08:00 AM - 10:00 PM (Mon-Sun)").strip(),
        is_24_hours=bool(data.get("is_24_hours", False)),
        verification_status="pending",
        is_demo=False,
    )
    db.session.add(pharmacy)
    db.session.flush()
    db.session.add(
        PharmacyVerification(
            pharmacy_id=pharmacy.id,
            status="pending",
            license_document_ref=data.get("license_document_ref"),
            review_notes="Submitted for administrator verification.",
        )
    )
    db.session.commit()
    return jsonify({"pharmacy": pharmacy.to_dict()}), 201


@pharmacies_bp.post("/<int:pharmacy_id>/favorite")
@require_auth
def toggle_favorite(pharmacy_id: int):
    pharmacy = db.session.get(Pharmacy, pharmacy_id)
    if not pharmacy:
        return jsonify({"error": "Pharmacy not found."}), 404

    existing = UserFavorite.query.filter_by(user_id=g.current_user.id, pharmacy_id=pharmacy_id).first()
    if existing:
        db.session.delete(existing)
        db.session.commit()
        return jsonify({"saved": False})

    db.session.add(UserFavorite(user_id=g.current_user.id, pharmacy_id=pharmacy_id))
    db.session.commit()
    return jsonify({"saved": True})
