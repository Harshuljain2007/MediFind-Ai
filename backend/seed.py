from datetime import datetime, timedelta, timezone
from werkzeug.security import generate_password_hash
from models import (
    Medicine,
    MedicineCategory,
    MedicineIngredient,
    Pharmacy,
    PharmacyInventory,
    SearchHistory,
    StockUpdateHistory,
    User,
    db,
)


def seed_database():
    if Medicine.query.count() > 0:
        return

    now = datetime.now(timezone.utc).replace(tzinfo=None)

    # Demo customer & pharmacy owner accounts (clearly labeled is_demo=True)
    demo_customer = User(
        full_name="Aarav Sharma (DEMO Customer)",
        email="customer.demo@medifind.local",
        password_hash=generate_password_hash("DemoCustomer#2026"),
        phone="+91-98100-11223",
        city="Bengaluru",
        pin_code="560001",
        role="customer",
        is_demo=True,
    )
    demo_owner_1 = User(
        full_name="Priya Nair (DEMO Pharmacy Owner)",
        email="pharmacy1.demo@medifind.local",
        password_hash=generate_password_hash("DemoPharmacy#2026"),
        phone="+91-98450-22110",
        city="Bengaluru",
        pin_code="560038",
        role="pharmacy_owner",
        is_demo=True,
    )
    demo_owner_2 = User(
        full_name="Rohan Kulkarni (DEMO Pharmacy Owner)",
        email="pharmacy2.demo@medifind.local",
        password_hash=generate_password_hash("DemoPharmacy#2026"),
        phone="+91-98450-33445",
        city="Bengaluru",
        pin_code="560034",
        role="pharmacy_owner",
        is_demo=True,
    )
    db.session.add_all([demo_customer, demo_owner_1, demo_owner_2])
    db.session.flush()

    categories = {
        name: MedicineCategory(name=name, description=desc)
        for name, desc in [
            ("Analgesics & Antipyretics", "Pain relief and fever management generics"),
            ("Antibiotics", "Prescription antimicrobial generic formulations"),
            ("Cardiovascular & Lipid", "Blood pressure and cholesterol generics"),
            ("Diabetes Care", "Oral hypoglycemic generic formulations"),
            ("Gastrointestinal", "Acid-suppression and GI motility generics"),
            ("Respiratory & Allergy", "Bronchodilators and antihistamine generics"),
        ]
    }
    db.session.add_all(categories.values())
    db.session.flush()

    catalog_seed = [
        ("Paracetamol", "Crocin, Dolo, Calpol", "Jan Aushadhi / Generic Pharma", "500 mg", "Tablet", "15 tablets", "Paracetamol 500mg", [("Paracetamol", "paracetamol", "500 mg")], "Analgesics & Antipyretics", False),
        ("Paracetamol", "Dolo 650", "Jan Aushadhi / Generic Pharma", "650 mg", "Tablet", "15 tablets", "Paracetamol 650mg", [("Paracetamol", "paracetamol", "650 mg")], "Analgesics & Antipyretics", False),
        ("Ibuprofen", "Brufen", "Cipla Generic", "400 mg", "Tablet", "10 tablets", "Ibuprofen 400mg", [("Ibuprofen", "ibuprofen", "400 mg")], "Analgesics & Antipyretics", False),
        ("Amoxicillin + Clavulanic Acid", "Augmentin 625", "Alkem Generic", "500 mg + 125 mg", "Tablet", "10 tablets", "Amoxicillin 500mg + Clavulanic Acid 125mg", [("Amoxicillin", "amoxicillin", "500 mg"), ("Clavulanic Acid", "clavulanic acid", "125 mg")], "Antibiotics", True),
        ("Azithromycin", "Azithral 500", "Sun Pharma Generic", "500 mg", "Tablet", "5 tablets", "Azithromycin 500mg", [("Azithromycin", "azithromycin", "500 mg")], "Antibiotics", True),
        ("Cefixime", "Taxim-O", "Lupin Generic", "200 mg", "Tablet", "10 tablets", "Cefixime 200mg", [("Cefixime", "cefixime", "200 mg")], "Antibiotics", True),
        ("Metformin Hydrochloride", "Glycomet", "USV Generic", "500 mg", "Tablet", "20 tablets", "Metformin Hydrochloride 500mg", [("Metformin Hydrochloride", "metformin hydrochloride", "500 mg")], "Diabetes Care", True),
        ("Glimepiride + Metformin", "Amaryl M", "Sanofi / Generic", "2 mg + 500 mg", "Tablet", "15 tablets", "Glimepiride 2mg + Metformin 500mg", [("Glimepiride", "glimepiride", "2 mg"), ("Metformin", "metformin", "500 mg")], "Diabetes Care", True),
        ("Amlodipine", "Amlong", "Micro Labs Generic", "5 mg", "Tablet", "15 tablets", "Amlodipine Besylate 5mg", [("Amlodipine Besylate", "amlodipine besylate", "5 mg")], "Cardiovascular & Lipid", True),
        ("Atorvastatin", "Atorva", "Zydus Generic", "10 mg", "Tablet", "15 tablets", "Atorvastatin 10mg", [("Atorvastatin", "atorvastatin", "10 mg")], "Cardiovascular & Lipid", True),
        ("Telmisartan", "Telma", "Glenmark Generic", "40 mg", "Tablet", "15 tablets", "Telmisartan 40mg", [("Telmisartan", "telmisartan", "40 mg")], "Cardiovascular & Lipid", True),
        ("Omeprazole", "Omez", "Dr. Reddy's Generic", "20 mg", "Capsule", "15 capsules", "Omeprazole 20mg", [("Omeprazole", "omeprazole", "20 mg")], "Gastrointestinal", False),
        ("Pantoprazole", "Pan 40", "Alkem Generic", "40 mg", "Tablet", "15 tablets", "Pantoprazole Sodium 40mg", [("Pantoprazole Sodium", "pantoprazole sodium", "40 mg")], "Gastrointestinal", False),
        ("Cetirizine Hydrochloride", "Cetzine", "GSK / Generic", "10 mg", "Tablet", "10 tablets", "Cetirizine Hydrochloride 10mg", [("Cetirizine Hydrochloride", "cetirizine hydrochloride", "10 mg")], "Respiratory & Allergy", False),
        ("Salbutamol", "Asthalin", "Cipla Generic", "100 mcg/puff", "Inhaler", "200 metered doses", "Salbutamol Sulfate 100mcg", [("Salbutamol Sulfate", "salbutamol sulfate", "100 mcg")], "Respiratory & Allergy", True),
    ]

    med_objs = []
    for gname, brands, mfg, strength, form, pack, comp, ings, cat_name, rx in catalog_seed:
        m = Medicine(
            category_id=categories[cat_name].id,
            generic_name=gname,
            brand_examples=brands,
            manufacturer=mfg,
            strength=strength,
            dosage_form=form,
            pack_size=pack,
            normalized_composition=comp,
            description=f"Standard generic formulation containing {comp} ({form}). Confirm suitability with a licensed pharmacist.",
            requires_prescription=rx,
            storage_instructions="Store below 25°C in a dry place away from direct sunlight.",
            is_demo=True,
        )
        db.session.add(m)
        db.session.flush()
        for ing_name, norm_name, ing_str in ings:
            db.session.add(MedicineIngredient(medicine_id=m.id, ingredient_name=ing_name, normalized_name=norm_name, strength_value=ing_str))
        med_objs.append(m)

    pharmacies_seed = [
        ("JanSeva Generic Pharmacy (DEMO)", "KA-BLR-DEMO-001", "100 Feet Road, Indiranagar", "Indiranagar", "Bengaluru", "Karnataka", "560038", 12.9784, 77.6408, "+91-80-4110-1001", "08:00 AM - 10:30 PM (Mon-Sun)", False, "verified", demo_owner_1.id),
        ("Civic Care Community Meds (DEMO)", "KA-BLR-DEMO-002", "80 Feet Road, 4th Block, Koramangala", "Koramangala", "Bengaluru", "Karnataka", "560034", 12.9352, 77.6245, "+91-80-4110-1002", "24 Hours Open", True, "verified", demo_owner_2.id),
        ("Arogya Generic Kendra (DEMO)", "KA-BLR-DEMO-003", "11th Main Road, Jayanagar", "Jayanagar", "Bengaluru", "Karnataka", "560011", 12.9299, 77.5824, "+91-80-4110-1003", "07:30 AM - 10:00 PM (Mon-Sun)", False, "verified", demo_owner_1.id),
        ("Metro Essential Pharmacy (DEMO)", "KA-BLR-DEMO-004", "MG Road, Near Trinity Circle", "MG Road", "Bengaluru", "Karnataka", "560001", 12.9746, 77.6193, "+91-80-4110-1004", "09:00 AM - 09:30 PM (Mon-Sat)", False, "verified", demo_owner_2.id),
        ("Sahyadri Local Chemist (DEMO)", "KA-BLR-DEMO-005", "Sampige Road, Malleshwaram", "Malleshwaram", "Bengaluru", "Karnataka", "560003", 13.0031, 77.5643, "+91-80-4110-1005", "08:30 AM - 09:30 PM (Mon-Sun)", False, "pending", demo_owner_2.id),
    ]

    pharm_objs = []
    for name, lic, addr, area, city, state, pin, lat, lng, phone, hrs, is24, status, owner_id in pharmacies_seed:
        p = Pharmacy(
            owner_id=owner_id, name=name, license_number=lic, address_line=addr,
            area=area, city=city, state=state, pin_code=pin, latitude=lat, longitude=lng,
            phone=phone, operating_hours=hrs, is_24_hours=is24, verification_status=status, is_demo=True,
        )
        db.session.add(p)
        pharm_objs.append(p)
    db.session.flush()

    # Seed realistic inventory across the 5 DEMO pharmacies (including fresh and stale timestamps)
    for p_idx, pharm in enumerate(pharm_objs):
        for m_idx, med in enumerate(med_objs):
            if (p_idx + m_idx) % 4 == 0 and m_idx > 5:
                continue
            qty = (m_idx * 9 + p_idx * 7) % 65
            if (p_idx == 2 and m_idx in (3, 7)) or (p_idx == 1 and m_idx == 9):
                qty = 0
            elif (p_idx + m_idx) % 5 == 0:
                qty = 6
            price = round(18.0 + (m_idx * 11.5) + (p_idx * 3.25), 2)
            stale_offset = timedelta(hours=96) if (p_idx == 3 and m_idx % 2 == 0) else timedelta(hours=(p_idx + 1) * 4)
            inv = PharmacyInventory(
                pharmacy_id=pharm.id,
                medicine_id=med.id,
                quantity=qty,
                low_stock_threshold=10,
                listed_price=price,
                last_stock_update=now - stale_offset,
            )
            inv.compute_status()
            db.session.add(inv)
            db.session.flush()
            db.session.add(
                StockUpdateHistory(
                    inventory_id=inv.id, pharmacy_id=pharm.id, medicine_id=med.id,
                    updated_by_user_id=pharm.owner_id, previous_quantity=0, new_quantity=qty,
                    previous_price=None, new_price=price, previous_status="seed",
                    new_status=inv.availability_status, update_source="seed", notes="Initial DEMO catalog seed",
                )
            )

    for q_text, s_type in [("Paracetamol", "composition"), ("Amoxicillin + Clavulanic Acid", "composition"), ("Metformin", "name"), ("Atorvastatin 10 mg", "name")]:
        db.session.add(SearchHistory(user_id=demo_customer.id, query_text=q_text, search_type=s_type, results_count=4))

    db.session.commit()
