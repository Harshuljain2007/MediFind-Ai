from flask import Blueprint, jsonify, request
from models import Medicine, Pharmacy, PharmacyInventory
from services.composition_matcher import parse_composition_query, score_medicine_composition_match
from services.gemini_service import ask_medifind_assistant

ai_bp = Blueprint("ai", __name__, url_prefix="/api/ai")


@ai_bp.post("/composition-search")
def ai_composition_search():
    data = request.get_json(silent=True) or {}
    query = (data.get("query") or "").strip()
    if not query:
        return jsonify({"error": "Composition query is required."}), 400

    tokens = parse_composition_query(query)
    matches = []
    for med in Medicine.query.all():
        res = score_medicine_composition_match(med, tokens, query)
        if res["matched"]:
            matches.append({"medicine": med.to_dict(), **res})

    matches.sort(key=lambda x: -x["score"])
    return jsonify(
        {
            "tokens": tokens,
            "matches": matches,
            "safety_notice": "Composition matches reflect verified catalog active ingredients only. A qualified pharmacist or physician must confirm suitability before substitution.",
        }
    )


@ai_bp.post("/assistant")
def ai_assistant():
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    if not message:
        return jsonify({"error": "Message is required."}), 400

    catalog_lines = []
    for med in Medicine.query.limit(20).all():
        listings = (
            PharmacyInventory.query.join(Pharmacy)
            .filter(PharmacyInventory.medicine_id == med.id)
            .all()
        )
        pharmacy_summary = ", ".join(
            f"{inv.pharmacy.name} ({inv.availability_status}, INR {float(inv.listed_price):.2f}, updated {inv.last_stock_update.strftime('%Y-%m-%d')})"
            for inv in listings
        )
        catalog_lines.append(
            f"- {med.generic_name} {med.strength} {med.dosage_form} | Composition: {med.normalized_composition} | Pharmacies: {pharmacy_summary or 'None listed'}"
        )

    try:
        reply = ask_medifind_assistant(message, "\n".join(catalog_lines))
        return jsonify({"reply": reply})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502
