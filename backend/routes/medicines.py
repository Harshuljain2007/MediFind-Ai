from datetime import datetime, timedelta, timezone
from flask import Blueprint, current_app, jsonify, request
from sqlalchemy import or_
from models import Medicine, MedicineCategory, Pharmacy, PharmacyInventory, SearchHistory, db
from routes.auth import decode_optional_user
from services.composition_matcher import haversine_km, parse_composition_query, score_medicine_composition_match

medicines_bp = Blueprint("medicines", __name__, url_prefix="/api/medicines")


def is_stock_stale(last_update: datetime | None) -> bool:
    if not last_update:
        return True
    hours = current_app.config.get("STALE_STOCK_HOURS", 72)
    return datetime.now(timezone.utc).replace(tzinfo=None) - last_update > timedelta(hours=hours)


@medicines_bp.get("")
def list_medicines():
    page = max(int(request.args.get("page", 1)), 1)
    per_page = min(max(int(request.args.get("per_page", 20)), 1), 100)
    category = (request.args.get("category") or "").strip()
    dosage_form = (request.args.get("dosage_form") or "").strip()

    query = Medicine.query
    if category:
        query = query.join(MedicineCategory).filter(MedicineCategory.name == category)
    if dosage_form:
        query = query.filter(Medicine.dosage_form == dosage_form)

    pagination = query.order_by(Medicine.generic_name.asc()).paginate(page=page, per_page=per_page, error_out=False)
    return jsonify(
        {
            "medicines": [m.to_dict() for m in pagination.items],
            "total": pagination.total,
            "page": page,
            "pages": pagination.pages,
        }
    )


@medicines_bp.get("/autocomplete")
def autocomplete():
    q = (request.args.get("q") or "").strip()
    if len(q) < 2:
        return jsonify({"suggestions": []})

    pattern = f"%{q}%"
    matches = (
        Medicine.query.filter(
            or_(
                Medicine.generic_name.ilike(pattern),
                Medicine.normalized_composition.ilike(pattern),
                Medicine.brand_examples.ilike(pattern),
            )
        )
        .limit(10)
        .all()
    )

    suggestions = [
        {
            "id": m.id,
            "label": f"{m.generic_name} {m.strength} ({m.dosage_form})",
            "composition": m.normalized_composition,
            "dosage_form": m.dosage_form,
            "strength": m.strength,
        }
        for m in matches
    ]
    return jsonify({"suggestions": suggestions})


@medicines_bp.get("/search")
def search_medicines():
    q = (request.args.get("q") or "").strip()
    mode = (request.args.get("mode") or "all").strip()
    dosage_form = (request.args.get("dosage_form") or "").strip()
    strength = (request.args.get("strength") or "").strip()
    city = (request.args.get("city") or "").strip()
    min_price = request.args.get("min_price", type=float)
    max_price = request.args.get("max_price", type=float)
    sort_by = (request.args.get("sort") or "relevance").strip()
    lat = request.args.get("lat", type=float)
    lng = request.args.get("lng", type=float)
    only_available = request.args.get("only_available", "false").lower() == "true"

    med_query = Medicine.query
    if dosage_form:
        med_query = med_query.filter(Medicine.dosage_form == dosage_form)
    if strength:
        med_query = med_query.filter(Medicine.strength.ilike(f"%{strength}%"))

    candidates = med_query.all()
    tokens = parse_composition_query(q)

    matched_meds = []
    for med in candidates:
        if not q:
            matched_meds.append((med, {"matched": True, "score": 50, "matched_ingredients": []}))
        elif mode == "composition":
            res = score_medicine_composition_match(med, tokens, q)
            if res["matched"]:
                matched_meds.append((med, res))
        else:
            q_lower = q.lower()
            comp_res = score_medicine_composition_match(med, tokens, q)
            name_hit = q_lower in med.generic_name.lower() or q_lower in (med.brand_examples or "").lower()
            if name_hit or comp_res["matched"]:
                score = max(comp_res["score"], 95 if name_hit else 0)
                matched_meds.append((med, {**comp_res, "score": score}))

    results = []
    for med, match_meta in matched_meds:
        inv_query = (
            PharmacyInventory.query.join(Pharmacy)
            .filter(
                PharmacyInventory.medicine_id == med.id,
                Pharmacy.verification_status.in_(["verified", "pending"]),
            )
        )
        if city:
            inv_query = inv_query.filter(
                or_(Pharmacy.city.ilike(f"%{city}%"), Pharmacy.pin_code.ilike(f"%{city}%"), Pharmacy.area.ilike(f"%{city}%"))
            )
        if min_price is not None:
            inv_query = inv_query.filter(PharmacyInventory.listed_price >= min_price)
        if max_price is not None:
            inv_query = inv_query.filter(PharmacyInventory.listed_price <= max_price)
        if only_available:
            inv_query = inv_query.filter(PharmacyInventory.availability_status.in_(["available", "low_stock"]))

        for inv in inv_query.all():
            dist = haversine_km(lat, lng, float(inv.pharmacy.latitude), float(inv.pharmacy.longitude)) if (lat is not None and lng is not None) else None
            stale = is_stock_stale(inv.last_stock_update)
            results.append(
                {
                    "inventory_id": inv.id,
                    "medicine": med.to_dict(),
                    "match_score": match_meta["score"],
                    "matched_ingredients": match_meta.get("matched_ingredients", []),
                    "pharmacy": {
                        "id": inv.pharmacy.id,
                        "name": inv.pharmacy.name,
                        "area": inv.pharmacy.area,
                        "city": inv.pharmacy.city,
                        "pin_code": inv.pharmacy.pin_code,
                        "phone": inv.pharmacy.phone,
                        "verification_status": inv.pharmacy.verification_status,
                        "is_verified": inv.pharmacy.verification_status == "verified",
                        "is_demo": inv.pharmacy.is_demo,
                        "distance_km": dist,
                    },
                    "quantity": inv.quantity,
                    "listed_price": float(inv.listed_price),
                    "currency": inv.currency,
                    "availability_status": inv.availability_status,
                    "last_stock_update": inv.last_stock_update.isoformat(),
                    "is_stale": stale,
                    "availability_note": "Availability not recently confirmed" if stale else "Recently updated by pharmacy",
                }
            )

    if sort_by == "price_asc":
        results.sort(key=lambda r: r["listed_price"])
    elif sort_by == "price_desc":
        results.sort(key=lambda r: r["listed_price"], reverse=True)
    elif sort_by == "distance" and lat is not None and lng is not None:
        results.sort(key=lambda r: r["pharmacy"]["distance_km"] if r["pharmacy"]["distance_km"] is not None else 9999)
    else:
        results.sort(key=lambda r: (-r["match_score"], r["listed_price"]))

    current_user = decode_optional_user()
    if q and (not current_user or current_user.save_search_history):
        db.session.add(
            SearchHistory(
                user_id=current_user.id if current_user else None,
                query_text=q[:200],
                search_type="composition" if mode == "composition" else "name",
                dosage_form_filter=dosage_form or None,
                strength_filter=strength or None,
                results_count=len(results),
            )
        )
        db.session.commit()

    return jsonify({"results": results, "total": len(results)})


@medicines_bp.get("/<int:medicine_id>")
def get_medicine(medicine_id: int):
    med = db.session.get(Medicine, medicine_id)
    if not med:
        return jsonify({"error": "Medicine not found."}), 404
    return jsonify({"medicine": med.to_dict()})


@medicines_bp.get("/<int:medicine_id>/pharmacies")
def get_medicine_pharmacies(medicine_id: int):
    med = db.session.get(Medicine, medicine_id)
    if not med:
        return jsonify({"error": "Medicine not found."}), 404

    lat = request.args.get("lat", type=float)
    lng = request.args.get("lng", type=float)
    listings = PharmacyInventory.query.join(Pharmacy).filter(PharmacyInventory.medicine_id == medicine_id).all()

    out = []
    for inv in listings:
        dist = haversine_km(lat, lng, float(inv.pharmacy.latitude), float(inv.pharmacy.longitude)) if (lat is not None and lng is not None) else None
        stale = is_stock_stale(inv.last_stock_update)
        out.append(
            {
                "inventory_id": inv.id,
                "pharmacy": {**inv.pharmacy.to_dict(), "distance_km": dist},
                "quantity": inv.quantity,
                "listed_price": float(inv.listed_price),
                "currency": inv.currency,
                "availability_status": inv.availability_status,
                "last_stock_update": inv.last_stock_update.isoformat(),
                "is_stale": stale,
                "availability_note": "Availability not recently confirmed" if stale else "Recently updated by pharmacy",
            }
        )
    return jsonify({"medicine": med.to_dict(), "listings": out})
