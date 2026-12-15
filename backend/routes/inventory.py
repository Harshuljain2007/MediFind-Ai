import csv
import io
from datetime import datetime, timezone
from flask import Blueprint, Response, g, jsonify, request
from models import Medicine, Notification, Pharmacy, PharmacyInventory, StockUpdateHistory, db
from routes.auth import require_role

inventory_bp = Blueprint("inventory", __name__, url_prefix="/api/inventory")


def get_owner_pharmacy():
    pharmacy = Pharmacy.query.filter_by(owner_id=g.current_user.id).first()
    return pharmacy


def record_low_stock_alert(pharmacy: Pharmacy, inv: PharmacyInventory):
    if inv.availability_status in ("low_stock", "out_of_stock"):
        med_name = inv.medicine.generic_name if inv.medicine else f"Medicine #{inv.medicine_id}"
        db.session.add(
            Notification(
                user_id=pharmacy.owner_id,
                pharmacy_id=pharmacy.id,
                notification_type="out_of_stock" if inv.availability_status == "out_of_stock" else "low_stock",
                title=f"{'Out of Stock' if inv.availability_status == 'out_of_stock' else 'Low Stock'}: {med_name}",
                message=f"{med_name} ({inv.medicine.strength}) at {pharmacy.name} has {inv.quantity} units remaining (threshold: {inv.low_stock_threshold}).",
            )
        )


@inventory_bp.get("")
@require_role("pharmacy_owner", "admin")
def list_inventory():
    pharmacy_id = request.args.get("pharmacy_id", type=int)
    pharmacy = db.session.get(Pharmacy, pharmacy_id) if (pharmacy_id and g.current_user.role == "admin") else get_owner_pharmacy()
    if not pharmacy:
        return jsonify({"pharmacy": None, "inventory": [], "notifications": []})

    rows = []
    for inv in pharmacy.inventory_items:
        rows.append(
            {
                "id": inv.id,
                "medicine_id": inv.medicine_id,
                "medicine": inv.medicine.to_dict(),
                "quantity": inv.quantity,
                "low_stock_threshold": inv.low_stock_threshold,
                "listed_price": float(inv.listed_price),
                "currency": inv.currency,
                "availability_status": inv.availability_status,
                "is_manually_unavailable": inv.is_manually_unavailable,
                "batch_number": inv.batch_number,
                "last_stock_update": inv.last_stock_update.isoformat(),
            }
        )

    notifications = (
        Notification.query.filter_by(user_id=pharmacy.owner_id)
        .order_by(Notification.created_at.desc())
        .limit(15)
        .all()
    )
    return jsonify(
        {
            "pharmacy": pharmacy.to_dict(),
            "inventory": rows,
            "notifications": [
                {
                    "id": n.id,
                    "type": n.notification_type,
                    "title": n.title,
                    "message": n.message,
                    "is_read": n.is_read,
                    "created_at": n.created_at.isoformat(),
                }
                for n in notifications
            ],
        }
    )


@inventory_bp.post("")
@require_role("pharmacy_owner")
def add_inventory_item():
    pharmacy = get_owner_pharmacy()
    if not pharmacy:
        return jsonify({"error": "Please register your pharmacy profile first."}), 400

    data = request.get_json(silent=True) or {}
    medicine_id = data.get("medicine_id")
    quantity = int(data.get("quantity", 0))
    listed_price = float(data.get("listed_price", 0))
    low_stock_threshold = max(int(data.get("low_stock_threshold", 10)), 1)

    if quantity < 0 or listed_price < 0:
        return jsonify({"error": "Quantity and price cannot be negative."}), 400

    med = db.session.get(Medicine, medicine_id)
    if not med:
        return jsonify({"error": "Medicine not found in catalog."}), 404

    if PharmacyInventory.query.filter_by(pharmacy_id=pharmacy.id, medicine_id=med.id).first():
        return jsonify({"error": "This medicine is already in your pharmacy inventory."}), 409

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    inv = PharmacyInventory(
        pharmacy_id=pharmacy.id,
        medicine_id=med.id,
        quantity=quantity,
        low_stock_threshold=low_stock_threshold,
        listed_price=listed_price,
        is_manually_unavailable=bool(data.get("is_manually_unavailable", False)),
        batch_number=(data.get("batch_number") or "").strip() or None,
        last_stock_update=now,
    )
    inv.compute_status()
    db.session.add(inv)
    db.session.flush()

    db.session.add(
        StockUpdateHistory(
            inventory_id=inv.id,
            pharmacy_id=pharmacy.id,
            medicine_id=med.id,
            updated_by_user_id=g.current_user.id,
            previous_quantity=0,
            new_quantity=quantity,
            previous_price=None,
            new_price=listed_price,
            previous_status="new",
            new_status=inv.availability_status,
            update_source="manual",
            notes="Initial inventory listing",
        )
    )
    record_low_stock_alert(pharmacy, inv)
    db.session.commit()
    return jsonify({"id": inv.id, "availability_status": inv.availability_status}), 201


@inventory_bp.put("/<int:inventory_id>")
@require_role("pharmacy_owner")
def update_inventory_item(inventory_id: int):
    pharmacy = get_owner_pharmacy()
    inv = db.session.get(PharmacyInventory, inventory_id)
    if not inv or not pharmacy or inv.pharmacy_id != pharmacy.id:
        return jsonify({"error": "Inventory record not found."}), 404

    data = request.get_json(silent=True) or {}
    prev_qty = inv.quantity
    prev_price = float(inv.listed_price)
    prev_status = inv.availability_status

    if "quantity" in data:
        qty = int(data["quantity"])
        if qty < 0:
            return jsonify({"error": "Quantity must never be negative."}), 400
        inv.quantity = qty
    if "listed_price" in data:
        price = float(data["listed_price"])
        if price < 0:
            return jsonify({"error": "Listed price cannot be negative."}), 400
        inv.listed_price = price
    if "low_stock_threshold" in data:
        inv.low_stock_threshold = max(int(data["low_stock_threshold"]), 1)
    if "is_manually_unavailable" in data:
        inv.is_manually_unavailable = bool(data["is_manually_unavailable"])
    if "batch_number" in data:
        inv.batch_number = (data["batch_number"] or "").strip() or None

    inv.last_stock_update = datetime.now(timezone.utc).replace(tzinfo=None)
    inv.compute_status()

    db.session.add(
        StockUpdateHistory(
            inventory_id=inv.id,
            pharmacy_id=pharmacy.id,
            medicine_id=inv.medicine_id,
            updated_by_user_id=g.current_user.id,
            previous_quantity=prev_qty,
            new_quantity=inv.quantity,
            previous_price=prev_price,
            new_price=float(inv.listed_price),
            previous_status=prev_status,
            new_status=inv.availability_status,
            update_source="quick_toggle" if "is_manually_unavailable" in data else "manual",
            notes=(data.get("notes") or "Stock update").strip()[:255],
        )
    )
    record_low_stock_alert(pharmacy, inv)
    db.session.commit()
    return jsonify({"id": inv.id, "quantity": inv.quantity, "availability_status": inv.availability_status})


@inventory_bp.delete("/<int:inventory_id>")
@require_role("pharmacy_owner")
def delete_inventory_item(inventory_id: int):
    pharmacy = get_owner_pharmacy()
    inv = db.session.get(PharmacyInventory, inventory_id)
    if not inv or not pharmacy or inv.pharmacy_id != pharmacy.id:
        return jsonify({"error": "Inventory record not found."}), 404
    db.session.delete(inv)
    db.session.commit()
    return jsonify({"deleted": True})


@inventory_bp.get("/history")
@require_role("pharmacy_owner")
def inventory_history():
    pharmacy = get_owner_pharmacy()
    if not pharmacy:
        return jsonify({"history": []})
    logs = (
        StockUpdateHistory.query.filter_by(pharmacy_id=pharmacy.id)
        .order_by(StockUpdateHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return jsonify(
        {
            "history": [
                {
                    "id": h.id,
                    "medicine_id": h.medicine_id,
                    "previous_quantity": h.previous_quantity,
                    "new_quantity": h.new_quantity,
                    "previous_status": h.previous_status,
                    "new_status": h.new_status,
                    "update_source": h.update_source,
                    "notes": h.notes,
                    "created_at": h.created_at.isoformat(),
                }
                for h in logs
            ]
        }
    )


@inventory_bp.get("/export-csv")
@require_role("pharmacy_owner")
def export_csv():
    pharmacy = get_owner_pharmacy()
    if not pharmacy:
        return jsonify({"error": "Pharmacy not found."}), 404

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["medicine_id", "generic_name", "strength", "dosage_form", "quantity", "listed_price", "low_stock_threshold", "availability_status", "last_stock_update"])
    for inv in pharmacy.inventory_items:
        writer.writerow([
            inv.medicine_id,
            inv.medicine.generic_name,
            inv.medicine.strength,
            inv.medicine.dosage_form,
            inv.quantity,
            float(inv.listed_price),
            inv.low_stock_threshold,
            inv.availability_status,
            inv.last_stock_update.isoformat(),
        ])
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename=medifind_inventory_{pharmacy.id}.csv"},
    )


@inventory_bp.post("/import-csv")
@require_role("pharmacy_owner")
def import_csv():
    pharmacy = get_owner_pharmacy()
    if not pharmacy:
        return jsonify({"error": "Please register your pharmacy profile first."}), 400

    data = request.get_json(silent=True) or {}
    csv_text = (data.get("csv_text") or "").strip()
    if not csv_text:
        return jsonify({"error": "CSV content is required."}), 400

    reader = csv.DictReader(io.StringIO(csv_text))
    updated_count = 0
    errors = []
    now = datetime.now(timezone.utc).replace(tzinfo=None)

    for idx, row in enumerate(reader, start=2):
        try:
            med_id = int(row.get("medicine_id") or 0)
            qty = int(row.get("quantity") or 0)
            price = float(row.get("listed_price") or 0)
            threshold = max(int(row.get("low_stock_threshold") or 10), 1)
            if qty < 0 or price < 0:
                errors.append(f"Row {idx}: negative quantity or price rejected.")
                continue
            med = db.session.get(Medicine, med_id)
            if not med:
                errors.append(f"Row {idx}: medicine_id {med_id} not found.")
                continue

            inv = PharmacyInventory.query.filter_by(pharmacy_id=pharmacy.id, medicine_id=med.id).first()
            prev_qty = inv.quantity if inv else 0
            prev_status = inv.availability_status if inv else "new"
            if not inv:
                inv = PharmacyInventory(pharmacy_id=pharmacy.id, medicine_id=med.id, quantity=qty, listed_price=price, low_stock_threshold=threshold, last_stock_update=now)
                db.session.add(inv)
            else:
                inv.quantity = qty
                inv.listed_price = price
                inv.low_stock_threshold = threshold
                inv.last_stock_update = now
            inv.compute_status()
            db.session.flush()
            db.session.add(
                StockUpdateHistory(
                    inventory_id=inv.id, pharmacy_id=pharmacy.id, medicine_id=med.id,
                    updated_by_user_id=g.current_user.id, previous_quantity=prev_qty,
                    new_quantity=qty, previous_status=prev_status, new_status=inv.availability_status,
                    update_source="csv_import", notes="CSV inventory import",
                )
            )
            record_low_stock_alert(pharmacy, inv)
            updated_count += 1
        except Exception as exc:
            errors.append(f"Row {idx}: {str(exc)}")

    db.session.commit()
    return jsonify({"updated_count": updated_count, "errors": errors})
