# MediFind AI — REST API & Architecture Reference

## Database Schema (12 Normalized Tables)
Defined in `backend/schema.sql` (MySQL 8.0) and `backend/models.py` (SQLAlchemy ORM):

1. `users` — Customers, Pharmacy Owners, Administrators (`role`, `is_suspended`, `share_location_default`, `save_search_history`)
2. `pharmacies` — Pharmacy profile, drug license number, coordinates, operating hours, `verification_status`
3. `pharmacy_verification` — Verification audit trail linked to reviewing admin
4. `medicine_categories` — Therapeutic categories
5. `medicines` — Generic name, strength, dosage form, pack size, normalized composition, prescription flag
6. `medicine_ingredients` — Normalized API tokens per medicine for composition matching
7. `pharmacy_inventory` — Stock quantity (`CHECK quantity >= 0`), `low_stock_threshold`, `listed_price`, `availability_status`, `last_stock_update`
8. `stock_update_history` — Immutable log of quantity, price, and status transitions
9. `user_favorites` — Customer saved pharmacies
10. `search_history` — Query logs (never exposed to pharmacies)
11. `notifications` — Low-stock & out-of-stock alerts for pharmacy owners
12. `admin_activity_logs` — Administrative audit trail

## REST API Endpoints

### Authentication
- `POST /api/auth/register` — Register `customer` or `pharmacy_owner`
- `POST /api/auth/login` — Sign in with email & password (returns JWT)
- `POST /api/auth/admin/claim` — First-run administrator claim or `ADMIN_PASSCODE` authentication
- `GET /api/auth/me` — Fetch current authenticated user
- `PUT /api/auth/me` — Update personal and privacy settings

### Medicines & Composition Search
- `GET /api/medicines` — Paginated/filterable catalog listing
- `GET /api/medicines/autocomplete?q=` — Prefix & composition autocomplete
- `GET /api/medicines/search` — Search by name or composition (`mode=composition`), filter by `dosage_form`, `strength`, `city`, `min_price`, `max_price`, `only_available`, sort by `relevance`, `price_asc`, `price_desc`, or `distance`
- `GET /api/medicines/:id` — Medicine catalog details & active ingredients
- `GET /api/medicines/:id/pharmacies` — Participating outlets carrying the medicine

### Pharmacies & Geolocation Discovery
- `GET /api/pharmacies` — List pharmacies (`verified_only`, `city`)
- `GET /api/pharmacies/nearby` — Haversine radius search (`lat`, `lng`, `radius_km`) or manual area/PIN filter (`q`)
- `GET /api/pharmacies/:id` — Pharmacy profile & reported inventory
- `POST /api/pharmacies/register` — Submit new pharmacy for admin verification (`pharmacy_owner`)
- `POST /api/pharmacies/:id/favorite` — Toggle favorite pharmacy (`auth`)

### Pharmacy Inventory
- `GET /api/inventory` — Owner inventory, low-stock alerts, and anonymized search trends
- `POST /api/inventory` — Add catalog medicine to pharmacy inventory
- `PUT /api/inventory/:id` — Update quantity, price, threshold, or manual unavailability
- `DELETE /api/inventory/:id` — Remove listing
- `GET /api/inventory/history` — Stock audit history
- `POST /api/inventory/import-csv` — Bulk update via CSV
- `GET /api/inventory/export-csv` — Download inventory CSV

### Administration
- `GET /api/admin/dashboard` — Platform metrics
- `GET /api/admin/pharmacies` — All pharmacies
- `PUT /api/admin/pharmacies/:id/verify` — Approve, reject, or suspend pharmacy
- `GET /api/admin/users` — User directory
- `PUT /api/admin/users/:id/suspend` — Suspend or restore user account
- `POST /api/admin/categories` — Create therapeutic category
- `POST /api/admin/medicines` — Add generic medicine & auto-index ingredients
- `GET /api/admin/reports` — Search analytics, unavailability reports, pharmacy coverage, audit logs

### AI & Composition Intelligence
- `POST /api/ai/composition-search` — Normalized active-ingredient matching
- `POST /api/ai/assistant` — Server-side Gemini (`gemini-4-hydrogen`) catalog assistant
