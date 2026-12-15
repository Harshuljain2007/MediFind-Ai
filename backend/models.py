from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import CheckConstraint, UniqueConstraint

db = SQLAlchemy()


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(190), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    phone = db.Column(db.String(25), nullable=True)
    city = db.Column(db.String(100), nullable=True)
    pin_code = db.Column(db.String(15), nullable=True)
    role = db.Column(
        db.Enum("customer", "pharmacy_owner", "admin", name="user_roles"),
        nullable=False,
        default="customer",
        index=True,
    )
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    is_suspended = db.Column(db.Boolean, nullable=False, default=False)
    is_demo = db.Column(db.Boolean, nullable=False, default=False)
    share_location_default = db.Column(db.Boolean, nullable=False, default=False)
    save_search_history = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    pharmacies = db.relationship("Pharmacy", backref="owner", lazy=True)

    def to_safe_dict(self):
        return {
            "id": self.id,
            "full_name": self.full_name,
            "email": self.email,
            "phone": self.phone,
            "city": self.city,
            "pin_code": self.pin_code,
            "role": self.role,
            "is_active": self.is_active,
            "is_suspended": self.is_suspended,
            "is_demo": self.is_demo,
            "share_location_default": self.share_location_default,
            "save_search_history": self.save_search_history,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Pharmacy(db.Model):
    __tablename__ = "pharmacies"

    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = db.Column(db.String(180), nullable=False)
    license_number = db.Column(db.String(80), unique=True, nullable=False)
    address_line = db.Column(db.String(255), nullable=False)
    area = db.Column(db.String(120), nullable=False)
    city = db.Column(db.String(100), nullable=False, index=True)
    state = db.Column(db.String(100), nullable=False)
    pin_code = db.Column(db.String(15), nullable=False, index=True)
    latitude = db.Column(db.Numeric(10, 7), nullable=False)
    longitude = db.Column(db.Numeric(10, 7), nullable=False)
    phone = db.Column(db.String(25), nullable=False)
    email = db.Column(db.String(190), nullable=True)
    operating_hours = db.Column(db.String(180), nullable=False, default="08:00 AM - 10:00 PM (Mon-Sun)")
    is_24_hours = db.Column(db.Boolean, nullable=False, default=False)
    verification_status = db.Column(
        db.Enum("pending", "verified", "rejected", "suspended", name="verification_statuses"),
        nullable=False,
        default="pending",
        index=True,
    )
    is_demo = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    inventory_items = db.relationship("PharmacyInventory", backref="pharmacy", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "owner_id": self.owner_id,
            "name": self.name,
            "license_number": self.license_number,
            "address_line": self.address_line,
            "area": self.area,
            "city": self.city,
            "state": self.state,
            "pin_code": self.pin_code,
            "latitude": float(self.latitude),
            "longitude": float(self.longitude),
            "phone": self.phone,
            "email": self.email,
            "operating_hours": self.operating_hours,
            "is_24_hours": self.is_24_hours,
            "verification_status": self.verification_status,
            "is_verified": self.verification_status == "verified",
            "is_demo": self.is_demo,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


class PharmacyVerification(db.Model):
    __tablename__ = "pharmacy_verification"

    id = db.Column(db.Integer, primary_key=True)
    pharmacy_id = db.Column(db.Integer, db.ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewed_by_admin_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = db.Column(
        db.Enum("pending", "verified", "rejected", "suspended", name="verification_audit_statuses"),
        nullable=False,
        default="pending",
    )
    license_document_ref = db.Column(db.String(255), nullable=True)
    review_notes = db.Column(db.Text, nullable=True)
    reviewed_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class MedicineCategory(db.Model):
    __tablename__ = "medicine_categories"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), unique=True, nullable=False)
    description = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Medicine(db.Model):
    __tablename__ = "medicines"
    __table_args__ = (
        UniqueConstraint("generic_name", "strength", "dosage_form", name="uq_medicine_variant"),
    )

    id = db.Column(db.Integer, primary_key=True)
    category_id = db.Column(db.Integer, db.ForeignKey("medicine_categories.id", ondelete="RESTRICT"), nullable=False)
    generic_name = db.Column(db.String(180), nullable=False, index=True)
    brand_examples = db.Column(db.String(255), nullable=True)
    manufacturer = db.Column(db.String(180), nullable=True)
    strength = db.Column(db.String(80), nullable=False)
    dosage_form = db.Column(
        db.Enum(
            "Tablet", "Capsule", "Syrup", "Suspension", "Injection",
            "Inhaler", "Drops", "Ointment", "Powder",
            name="dosage_forms",
        ),
        nullable=False,
    )
    pack_size = db.Column(db.String(60), nullable=False, default="10 units")
    normalized_composition = db.Column(db.String(500), nullable=False)
    description = db.Column(db.Text, nullable=True)
    requires_prescription = db.Column(db.Boolean, nullable=False, default=True)
    storage_instructions = db.Column(db.String(180), nullable=True)
    is_demo = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    category = db.relationship("MedicineCategory", backref="medicines")
    ingredients = db.relationship("MedicineIngredient", backref="medicine", lazy=True, cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "category_id": self.category_id,
            "category_name": self.category.name if self.category else None,
            "generic_name": self.generic_name,
            "brand_examples": self.brand_examples,
            "manufacturer": self.manufacturer,
            "strength": self.strength,
            "dosage_form": self.dosage_form,
            "pack_size": self.pack_size,
            "normalized_composition": self.normalized_composition,
            "ingredients": [ing.to_dict() for ing in self.ingredients],
            "description": self.description,
            "requires_prescription": self.requires_prescription,
            "storage_instructions": self.storage_instructions,
            "is_demo": self.is_demo,
        }


class MedicineIngredient(db.Model):
    __tablename__ = "medicine_ingredients"

    id = db.Column(db.Integer, primary_key=True)
    medicine_id = db.Column(db.Integer, db.ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    ingredient_name = db.Column(db.String(140), nullable=False)
    normalized_name = db.Column(db.String(140), nullable=False, index=True)
    strength_value = db.Column(db.String(60), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "ingredient_name": self.ingredient_name,
            "normalized_name": self.normalized_name,
            "strength_value": self.strength_value,
        }


class PharmacyInventory(db.Model):
    __tablename__ = "pharmacy_inventory"
    __table_args__ = (
        UniqueConstraint("pharmacy_id", "medicine_id", name="uq_pharmacy_medicine"),
        CheckConstraint("quantity >= 0", name="chk_inventory_quantity"),
        CheckConstraint("listed_price >= 0", name="chk_inventory_price"),
    )

    id = db.Column(db.Integer, primary_key=True)
    pharmacy_id = db.Column(db.Integer, db.ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False)
    medicine_id = db.Column(db.Integer, db.ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False)
    quantity = db.Column(db.Integer, nullable=False, default=0)
    low_stock_threshold = db.Column(db.Integer, nullable=False, default=10)
    listed_price = db.Column(db.Numeric(10, 2), nullable=False)
    currency = db.Column(db.String(8), nullable=False, default="INR")
    availability_status = db.Column(
        db.Enum("available", "low_stock", "out_of_stock", name="availability_statuses"),
        nullable=False,
        default="out_of_stock",
        index=True,
    )
    is_manually_unavailable = db.Column(db.Boolean, nullable=False, default=False)
    batch_number = db.Column(db.String(60), nullable=True)
    expiry_date = db.Column(db.Date, nullable=True)
    last_stock_update = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    medicine = db.relationship("Medicine")

    def compute_status(self):
        if self.is_manually_unavailable or self.quantity <= 0:
            self.availability_status = "out_of_stock"
        elif self.quantity <= self.low_stock_threshold:
            self.availability_status = "low_stock"
        else:
            self.availability_status = "available"
        return self.availability_status


class StockUpdateHistory(db.Model):
    __tablename__ = "stock_update_history"

    id = db.Column(db.Integer, primary_key=True)
    inventory_id = db.Column(db.Integer, db.ForeignKey("pharmacy_inventory.id", ondelete="CASCADE"), nullable=False)
    pharmacy_id = db.Column(db.Integer, db.ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False)
    medicine_id = db.Column(db.Integer, db.ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False)
    updated_by_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    previous_quantity = db.Column(db.Integer, nullable=False)
    new_quantity = db.Column(db.Integer, nullable=False)
    previous_price = db.Column(db.Numeric(10, 2), nullable=True)
    new_price = db.Column(db.Numeric(10, 2), nullable=True)
    previous_status = db.Column(db.String(30), nullable=False)
    new_status = db.Column(db.String(30), nullable=False)
    update_source = db.Column(
        db.Enum("manual", "csv_import", "quick_toggle", "seed", name="update_sources"),
        nullable=False,
        default="manual",
    )
    notes = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class UserFavorite(db.Model):
    __tablename__ = "user_favorites"
    __table_args__ = (UniqueConstraint("user_id", "pharmacy_id", name="uq_user_pharmacy_fav"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    pharmacy_id = db.Column(db.Integer, db.ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class SearchHistory(db.Model):
    __tablename__ = "search_history"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    query_text = db.Column(db.String(200), nullable=False, index=True)
    search_type = db.Column(
        db.Enum("name", "composition", "ai_assisted", "location", name="search_types"),
        nullable=False,
        default="name",
    )
    dosage_form_filter = db.Column(db.String(60), nullable=True)
    strength_filter = db.Column(db.String(60), nullable=True)
    results_count = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Notification(db.Model):
    __tablename__ = "notifications"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    pharmacy_id = db.Column(db.Integer, db.ForeignKey("pharmacies.id", ondelete="CASCADE"), nullable=True)
    notification_type = db.Column(
        db.Enum("low_stock", "out_of_stock", "verification", "system", name="notification_types"),
        nullable=False,
    )
    title = db.Column(db.String(160), nullable=False)
    message = db.Column(db.Text, nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class AdminActivityLog(db.Model):
    __tablename__ = "admin_activity_logs"

    id = db.Column(db.Integer, primary_key=True)
    admin_user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action_type = db.Column(db.String(80), nullable=False)
    target_entity = db.Column(db.String(80), nullable=False)
    target_id = db.Column(db.Integer, nullable=True)
    summary = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
