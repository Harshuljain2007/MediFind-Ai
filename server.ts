import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  hashPassword,
  initDatabase,
  verifyPassword,
} from './server/db.ts';
import {
  type AuthedRequest,
  decodeOptionalUser,
  mapSafeUser,
  requireAuth,
  requireRole,
  signJwt,
} from './server/auth.ts';
import {
  haversineKm,
  normalizeIngredientToken,
  parseCompositionQuery,
  scoreCompositionMatch,
  type IngredientRecord,
} from './server/composition.ts';
import { askMediFindAssistant } from './server/gemini.ts';

initDatabase();

const STALE_STOCK_HOURS = 72;

function isStockStale(lastUpdateIso: string | null | undefined): boolean {
  if (!lastUpdateIso) return true;
  const ts = Date.parse(lastUpdateIso.endsWith('Z') || lastUpdateIso.includes('T') ? lastUpdateIso : `${lastUpdateIso}Z`);
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > STALE_STOCK_HOURS * 3600 * 1000;
}

function computeAvailabilityStatus(quantity: number, threshold: number, isManualUnavailable: boolean): 'available' | 'low_stock' | 'out_of_stock' {
  if (isManualUnavailable || quantity <= 0) return 'out_of_stock';
  if (quantity <= threshold) return 'low_stock';
  return 'available';
}

function getMedicineWithIngredients(medId: number) {
  const med = db
    .prepare(
      `SELECT m.*, c.name AS category_name
       FROM medicines m
       JOIN medicine_categories c ON c.id = m.category_id
       WHERE m.id = ?`,
    )
    .get(medId) as Record<string, unknown> | undefined;
  if (!med) return null;
  const ingredients = db
    .prepare('SELECT id, ingredient_name, normalized_name, strength_value FROM medicine_ingredients WHERE medicine_id = ?')
    .all(medId) as unknown as IngredientRecord[];

  return {
    id: Number(med.id),
    category_id: Number(med.category_id),
    category_name: String(med.category_name),
    generic_name: String(med.generic_name),
    brand_examples: med.brand_examples ? String(med.brand_examples) : null,
    manufacturer: med.manufacturer ? String(med.manufacturer) : null,
    strength: String(med.strength),
    dosage_form: String(med.dosage_form),
    pack_size: String(med.pack_size),
    normalized_composition: String(med.normalized_composition),
    description: med.description ? String(med.description) : null,
    requires_prescription: Boolean(med.requires_prescription),
    storage_instructions: med.storage_instructions ? String(med.storage_instructions) : null,
    is_demo: Boolean(med.is_demo),
    ingredients,
  };
}

function getAllMedicinesWithIngredients() {
  const rows = db
    .prepare(
      `SELECT m.*, c.name AS category_name
       FROM medicines m
       JOIN medicine_categories c ON c.id = m.category_id
       ORDER BY m.generic_name ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  const allIngs = db
    .prepare('SELECT id, medicine_id, ingredient_name, normalized_name, strength_value FROM medicine_ingredients')
    .all() as Array<Record<string, unknown>>;

  const ingByMed = new Map<number, IngredientRecord[]>();
  for (const ing of allIngs) {
    const mid = Number(ing.medicine_id);
    if (!ingByMed.has(mid)) ingByMed.set(mid, []);
    ingByMed.get(mid)!.push({
      id: Number(ing.id),
      ingredient_name: String(ing.ingredient_name),
      normalized_name: String(ing.normalized_name),
      strength_value: String(ing.strength_value),
    });
  }

  return rows.map((med) => ({
    id: Number(med.id),
    category_id: Number(med.category_id),
    category_name: String(med.category_name),
    generic_name: String(med.generic_name),
    brand_examples: med.brand_examples ? String(med.brand_examples) : null,
    manufacturer: med.manufacturer ? String(med.manufacturer) : null,
    strength: String(med.strength),
    dosage_form: String(med.dosage_form),
    pack_size: String(med.pack_size),
    normalized_composition: String(med.normalized_composition),
    description: med.description ? String(med.description) : null,
    requires_prescription: Boolean(med.requires_prescription),
    storage_instructions: med.storage_instructions ? String(med.storage_instructions) : null,
    is_demo: Boolean(med.is_demo),
    ingredients: ingByMed.get(Number(med.id)) || [],
  }));
}

function serializePharmacy(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    owner_id: Number(row.owner_id),
    name: String(row.name),
    license_number: String(row.license_number),
    address_line: String(row.address_line),
    area: String(row.area),
    city: String(row.city),
    state: String(row.state),
    pin_code: String(row.pin_code),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    phone: String(row.phone),
    email: row.email ? String(row.email) : null,
    operating_hours: String(row.operating_hours),
    is_24_hours: Boolean(row.is_24_hours),
    verification_status: String(row.verification_status),
    is_verified: String(row.verification_status) === 'verified',
    is_demo: Boolean(row.is_demo),
    updated_at: String(row.updated_at),
  };
}

// Simple in-memory sliding-window rate limiter per IP
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction): void => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'MediFind AI Live API' });
  });

  // Public platform statistics based strictly on actual database records
  app.get('/api/stats', (_req, res) => {
    const medicinesCount = (db.prepare('SELECT COUNT(*) AS c FROM medicines').get() as { c: number }).c;
    const pharmaciesCount = (db.prepare("SELECT COUNT(*) AS c FROM pharmacies WHERE verification_status = 'verified'").get() as { c: number }).c;
    const totalPharmacies = (db.prepare('SELECT COUNT(*) AS c FROM pharmacies').get() as { c: number }).c;
    const availableListings = (db.prepare("SELECT COUNT(*) AS c FROM pharmacy_inventory WHERE availability_status IN ('available', 'low_stock')").get() as { c: number }).c;
    const recentUpdates = (db.prepare('SELECT COUNT(*) AS c FROM stock_update_history').get() as { c: number }).c;
    res.json({
      medicines_catalog: medicinesCount,
      verified_pharmacies: pharmaciesCount,
      total_pharmacies: totalPharmacies,
      active_stock_listings: availableListings,
      recorded_stock_updates: recentUpdates,
    });
  });

  // -------------------- AUTHENTICATION --------------------
  app.post('/api/auth/register', rateLimit(20, 60_000), (req, res) => {
    const { full_name, email, password, role, phone, city, pin_code } = req.body || {};
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanRole = String(role || 'customer').trim();

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (cleanRole !== 'customer' && cleanRole !== 'pharmacy_owner') {
      res.status(400).json({ error: 'Public registration supports customer or pharmacy_owner roles only.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, phone, city, pin_code, role, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      )
      .run(
        cleanName,
        cleanEmail,
        hashPassword(cleanPassword),
        phone ? String(phone).trim() : null,
        city ? String(city).trim() : null,
        pin_code ? String(pin_code).trim() : null,
        cleanRole,
      );

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    const user = mapSafeUser(userRow);
    const token = signJwt(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', rateLimit(30, 60_000), (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail) as Record<string, unknown> | undefined;
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    if (userRow && userRow.role === 'admin' && envPasscode && cleanPassword === envPasscode) {
      const user = mapSafeUser(userRow);
      res.json({ token: signJwt(user), user });
      return;
    }

    if (!userRow || !verifyPassword(cleanPassword, String(userRow.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (Boolean(userRow.is_suspended) || !Boolean(userRow.is_active)) {
      res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    const user = mapSafeUser(userRow);
    res.json({ token: signJwt(user), user });
  });

  // One-click demo preview ONLY for non-admin clearly-labeled DEMO accounts
  app.post('/api/auth/demo-session', rateLimit(20, 60_000), (req, res) => {
    const role = String((req.body || {}).role || '').trim();
    if (role !== 'customer' && role !== 'pharmacy_owner') {
      res.status(400).json({ error: 'Demo sessions are only permitted for non-admin DEMO roles.' });
      return;
    }
    const row = db
      .prepare('SELECT * FROM users WHERE role = ? AND is_demo = 1 AND is_suspended = 0 ORDER BY id ASC LIMIT 1')
      .get(role) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Demo account not available.' });
      return;
    }
    const user = mapSafeUser(row);
    res.json({ token: signJwt(user), user });
  });

  app.get('/api/auth/admin/status', (_req, res) => {
    const adminRow = db.prepare("SELECT id, email FROM users WHERE role = 'admin' LIMIT 1").get() as Record<string, unknown> | undefined;
    const hasEnvPasscode = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    res.json({
      has_admin: Boolean(adminRow),
      requires_env_passcode: hasEnvPasscode,
    });
  });

  app.post('/api/auth/admin/claim', rateLimit(15, 60_000), (req, res) => {
    const { email, password, full_name } = req.body || {};
    const cleanEmail = String(email || 'admin@medifind.local').trim().toLowerCase();
    const cleanPassword = String(password || '');
    const cleanName = String(full_name || 'Platform Administrator').trim();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    if (cleanPassword.length < 8) {
      res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
      return;
    }

    const existingAdmin = db.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").get() as Record<string, unknown> | undefined;

    if (envPasscode) {
      if (cleanPassword !== envPasscode) {
        res.status(401).json({ error: 'Invalid administrator passcode.' });
        return;
      }
      if (!existingAdmin) {
        const created = db
          .prepare('INSERT INTO users (full_name, email, password_hash, role, is_demo) VALUES (?, ?, ?, ?, 0)')
          .run(cleanName, cleanEmail, hashPassword(cleanPassword), 'admin');
        const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(created.lastInsertRowid)) as Record<string, unknown>;
        const user = mapSafeUser(row);
        res.status(201).json({ token: signJwt(user), user });
        return;
      }
      const user = mapSafeUser(existingAdmin);
      res.json({ token: signJwt(user), user });
      return;
    }

    if (existingAdmin) {
      res.status(409).json({ error: 'Administrator account already claimed. Please sign in with your administrator email and password.' });
      return;
    }

    const created = db
      .prepare('INSERT INTO users (full_name, email, password_hash, role, is_demo) VALUES (?, ?, ?, ?, 0)')
      .run(cleanName, cleanEmail, hashPassword(cleanPassword), 'admin');
    const adminId = Number(created.lastInsertRowid);
    db.prepare(
      'INSERT INTO admin_activity_logs (admin_user_id, action_type, target_entity, target_id, summary) VALUES (?, ?, ?, ?, ?)',
    ).run(adminId, 'ADMIN_CLAIM', 'users', adminId, `Initial administrator claimed by ${cleanEmail}`);

    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(adminId) as Record<string, unknown>;
    const user = mapSafeUser(row);
    res.status(201).json({ token: signJwt(user), user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  app.put('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const { full_name, phone, city, pin_code, share_location_default, save_search_history } = req.body || {};
    db.prepare(
      `UPDATE users SET
        full_name = COALESCE(?, full_name),
        phone = ?,
        city = ?,
        pin_code = ?,
        share_location_default = COALESCE(?, share_location_default),
        save_search_history = COALESCE(?, save_search_history),
        updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      full_name && String(full_name).trim().length >= 2 ? String(full_name).trim() : null,
      phone !== undefined ? (String(phone || '').trim() || null) : user.phone,
      city !== undefined ? (String(city || '').trim() || null) : user.city,
      pin_code !== undefined ? (String(pin_code || '').trim() || null) : user.pin_code,
      share_location_default !== undefined ? (share_location_default ? 1 : 0) : null,
      save_search_history !== undefined ? (save_search_history ? 1 : 0) : null,
      user.id,
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
    res.json({ user: mapSafeUser(updated) });
  });

  // Customer favorites & search history (strictly scoped to currentUser)
  app.get('/api/profile/overview', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.currentUser!.id;
    const favRows = db
      .prepare(
        `SELECT p.* FROM user_favorites uf
         JOIN pharmacies p ON p.id = uf.pharmacy_id
         WHERE uf.user_id = ?
         ORDER BY uf.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    const searches = db
      .prepare(
        `SELECT id, query_text, search_type, dosage_form_filter, strength_filter, results_count, created_at
         FROM search_history
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 20`,
      )
      .all(userId);

    res.json({
      favorites: favRows.map(serializePharmacy),
      recent_searches: searches,
    });
  });

  app.delete('/api/profile/search-history', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM search_history WHERE user_id = ?').run(req.currentUser!.id);
    res.json({ cleared: true });
  });

  // -------------------- MEDICINES --------------------
  app.get('/api/medicines', (req, res) => {
    const category = String(req.query.category || '').trim();
    const dosageForm = String(req.query.dosage_form || '').trim();
    let meds = getAllMedicinesWithIngredients();
    if (category) meds = meds.filter((m) => m.category_name === category);
    if (dosageForm) meds = meds.filter((m) => m.dosage_form === dosageForm);
    const categories = db.prepare('SELECT id, name, description FROM medicine_categories ORDER BY name ASC').all();
    res.json({ medicines: meds, total: meds.length, categories });
  });

  app.get('/api/medicines/autocomplete', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) {
      res.json({ suggestions: [] });
      return;
    }
    const meds = getAllMedicinesWithIngredients();
    const suggestions = meds
      .filter(
        (m) =>
          m.generic_name.toLowerCase().includes(q) ||
          m.normalized_composition.toLowerCase().includes(q) ||
          (m.brand_examples || '').toLowerCase().includes(q),
      )
      .slice(0, 8)
      .map((m) => ({
        id: m.id,
        label: `${m.generic_name} ${m.strength} (${m.dosage_form})`,
        composition: m.normalized_composition,
        dosage_form: m.dosage_form,
        strength: m.strength,
      }));
    res.json({ suggestions });
  });

  app.get('/api/medicines/search', (req, res) => {
    const q = String(req.query.q || '').trim();
    const mode = String(req.query.mode || 'all').trim();
    const dosageForm = String(req.query.dosage_form || '').trim();
    const strength = String(req.query.strength || '').trim().toLowerCase();
    const city = String(req.query.city || '').trim().toLowerCase();
    const minPrice = req.query.min_price !== undefined && req.query.min_price !== '' ? Number(req.query.min_price) : null;
    const maxPrice = req.query.max_price !== undefined && req.query.max_price !== '' ? Number(req.query.max_price) : null;
    const sortBy = String(req.query.sort || 'relevance').trim();
    const lat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;
    const onlyAvailable = String(req.query.only_available || 'false').toLowerCase() === 'true';

    let meds = getAllMedicinesWithIngredients();
    if (dosageForm) meds = meds.filter((m) => m.dosage_form === dosageForm);
    if (strength) meds = meds.filter((m) => m.strength.toLowerCase().includes(strength));

    const tokens = parseCompositionQuery(q);
    const matchedMeds: Array<{
      med: ReturnType<typeof getAllMedicinesWithIngredients>[number];
      score: number;
      matched_ingredients: string[];
    }> = [];

    for (const med of meds) {
      if (!q) {
        matchedMeds.push({ med, score: 50, matched_ingredients: [] });
        continue;
      }
      const compRes = scoreCompositionMatch(med.generic_name, med.normalized_composition, med.ingredients, tokens, q);
      if (mode === 'composition') {
        if (compRes.matched) {
          matchedMeds.push({ med, score: compRes.score, matched_ingredients: compRes.matched_ingredients });
        }
      } else {
        const qLow = q.toLowerCase();
        const nameHit =
          med.generic_name.toLowerCase().includes(qLow) ||
          (med.brand_examples || '').toLowerCase().includes(qLow);
        if (nameHit || compRes.matched) {
          matchedMeds.push({
            med,
            score: Math.max(compRes.score, nameHit ? 95 : 0),
            matched_ingredients: compRes.matched_ingredients,
          });
        }
      }
    }

    const invStmt = db.prepare(`
      SELECT pi.*, p.id AS p_id, p.name AS p_name, p.area AS p_area, p.city AS p_city,
             p.pin_code AS p_pin_code, p.phone AS p_phone, p.latitude AS p_lat, p.longitude AS p_lng,
             p.verification_status AS p_verification_status, p.is_demo AS p_is_demo,
             p.operating_hours AS p_operating_hours
      FROM pharmacy_inventory pi
      JOIN pharmacies p ON p.id = pi.pharmacy_id
      WHERE pi.medicine_id = ? AND p.verification_status IN ('verified', 'pending')
    `);

    const results: Array<{
      inventory_id: number;
      medicine: ReturnType<typeof getAllMedicinesWithIngredients>[number];
      match_score: number;
      matched_ingredients: string[];
      pharmacy: {
        id: number;
        name: string;
        area: string;
        city: string;
        pin_code: string;
        phone: string;
        operating_hours: string;
        verification_status: string;
        is_verified: boolean;
        is_demo: boolean;
        distance_km: number | null;
      };
      quantity: number;
      listed_price: number;
      currency: string;
      availability_status: string;
      last_stock_update: string;
      is_stale: boolean;
      availability_note: string;
    }> = [];

    for (const { med, score, matched_ingredients } of matchedMeds) {
      const invRows = invStmt.all(med.id) as Array<Record<string, unknown>>;
      for (const inv of invRows) {
        const pCity = String(inv.p_city).toLowerCase();
        const pArea = String(inv.p_area).toLowerCase();
        const pPin = String(inv.p_pin_code).toLowerCase();
        if (city && !pCity.includes(city) && !pArea.includes(city) && !pPin.includes(city)) continue;

        const price = Number(inv.listed_price);
        if (minPrice !== null && !Number.isNaN(minPrice) && price < minPrice) continue;
        if (maxPrice !== null && !Number.isNaN(maxPrice) && price > maxPrice) continue;

        const status = String(inv.availability_status);
        if (onlyAvailable && status === 'out_of_stock') continue;

        const dist =
          lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng)
            ? haversineKm(lat, lng, Number(inv.p_lat), Number(inv.p_lng))
            : null;
        const lastUpd = String(inv.last_stock_update);
        const stale = isStockStale(lastUpd);

        results.push({
          inventory_id: Number(inv.id),
          medicine: med,
          match_score: score,
          matched_ingredients,
          pharmacy: {
            id: Number(inv.p_id),
            name: String(inv.p_name),
            area: String(inv.p_area),
            city: String(inv.p_city),
            pin_code: String(inv.p_pin_code),
            phone: String(inv.p_phone),
            operating_hours: String(inv.p_operating_hours),
            verification_status: String(inv.p_verification_status),
            is_verified: String(inv.p_verification_status) === 'verified',
            is_demo: Boolean(inv.p_is_demo),
            distance_km: dist,
          },
          quantity: Number(inv.quantity),
          listed_price: price,
          currency: String(inv.currency),
          availability_status: status,
          last_stock_update: lastUpd,
          is_stale: stale,
          availability_note: stale ? 'Availability not recently confirmed' : 'Recently updated by pharmacy',
        });
      }
    }

    if (sortBy === 'price_asc') {
      results.sort((a, b) => a.listed_price - b.listed_price);
    } else if (sortBy === 'price_desc') {
      results.sort((a, b) => b.listed_price - a.listed_price);
    } else if (sortBy === 'distance' && lat !== null && lng !== null) {
      results.sort((a, b) => (a.pharmacy.distance_km ?? 9999) - (b.pharmacy.distance_km ?? 9999));
    } else {
      results.sort((a, b) => b.match_score - a.match_score || a.listed_price - b.listed_price);
    }

    const user = decodeOptionalUser(req);
    if (q && (!user || user.save_search_history)) {
      db.prepare(
        `INSERT INTO search_history (user_id, query_text, search_type, dosage_form_filter, strength_filter, results_count)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        user ? user.id : null,
        q.slice(0, 200),
        mode === 'composition' ? 'composition' : 'name',
        dosageForm || null,
        strength || null,
        results.length,
      );
    }

    res.json({ results, total: results.length });
  });

  app.get('/api/medicines/:id', (req, res) => {
    const med = getMedicineWithIngredients(Number(req.params.id));
    if (!med) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }
    res.json({ medicine: med });
  });

  app.get('/api/medicines/:id/pharmacies', (req, res) => {
    const medId = Number(req.params.id);
    const med = getMedicineWithIngredients(medId);
    if (!med) {
      res.status(404).json({ error: 'Medicine not found.' });
      return;
    }

    const lat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;

    const rows = db
      .prepare(
        `SELECT pi.*, p.*
         FROM pharmacy_inventory pi
         JOIN pharmacies p ON p.id = pi.pharmacy_id
         WHERE pi.medicine_id = ? AND p.verification_status != 'suspended'
         ORDER BY pi.listed_price ASC`,
      )
      .all(medId) as Array<Record<string, unknown>>;

    const listings = rows.map((r) => {
      const p = serializePharmacy(r);
      const dist = lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng) ? haversineKm(lat, lng, p.latitude, p.longitude) : null;
      const lastUpd = String(r.last_stock_update);
      const stale = isStockStale(lastUpd);
      return {
        inventory_id: Number(r.id),
        pharmacy: { ...p, distance_km: dist },
        quantity: Number(r.quantity),
        listed_price: Number(r.listed_price),
        currency: String(r.currency),
        availability_status: String(r.availability_status),
        last_stock_update: lastUpd,
        is_stale: stale,
        availability_note: stale ? 'Availability not recently confirmed' : 'Recently updated by pharmacy',
      };
    });

    res.json({ medicine: med, listings });
  });

  // -------------------- PHARMACIES --------------------
  app.get('/api/pharmacies', (req, res) => {
    const city = String(req.query.city || '').trim().toLowerCase();
    const verifiedOnly = String(req.query.verified_only || 'false').toLowerCase() === 'true';
    const rows = db
      .prepare("SELECT * FROM pharmacies WHERE verification_status != 'suspended' ORDER BY verification_status ASC, name ASC")
      .all() as Array<Record<string, unknown>>;

    let pharmacies = rows.map(serializePharmacy);
    if (verifiedOnly) pharmacies = pharmacies.filter((p) => p.verification_status === 'verified');
    if (city) {
      pharmacies = pharmacies.filter(
        (p) => p.city.toLowerCase().includes(city) || p.area.toLowerCase().includes(city) || p.pin_code.toLowerCase().includes(city),
      );
    }
    res.json({ pharmacies });
  });

  app.get('/api/pharmacies/nearby', (req, res) => {
    const lat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;
    const radiusKm = req.query.radius_km !== undefined && req.query.radius_km !== '' ? Number(req.query.radius_km) : 25;
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db
      .prepare("SELECT * FROM pharmacies WHERE verification_status != 'suspended'")
      .all() as Array<Record<string, unknown>>;

    const countStmt = db.prepare(
      "SELECT COUNT(*) AS cnt FROM pharmacy_inventory WHERE pharmacy_id = ? AND availability_status IN ('available', 'low_stock')",
    );

    const results = rows
      .map(serializePharmacy)
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.area.toLowerCase().includes(q) ||
          p.pin_code.toLowerCase().includes(q)
        );
      })
      .map((p) => {
        const dist = lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng) ? haversineKm(lat, lng, p.latitude, p.longitude) : null;
        const availCount = (countStmt.get(p.id) as { cnt: number }).cnt;
        return { ...p, distance_km: dist, available_medicines_count: availCount };
      })
      .filter((p) => {
        if (p.distance_km !== null && !q) {
          return p.distance_km <= radiusKm;
        }
        return true;
      });

    if (lat !== null && lng !== null) {
      results.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
    }
    res.json({ pharmacies: results });
  });

  app.get('/api/pharmacies/:id', (req, res) => {
    const pharmId = Number(req.params.id);
    const row = db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(pharmId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Pharmacy not found.' });
      return;
    }

    const invRows = db
      .prepare('SELECT * FROM pharmacy_inventory WHERE pharmacy_id = ? ORDER BY last_stock_update DESC')
      .all(pharmId) as Array<Record<string, unknown>>;

    const inventory = invRows
      .map((inv) => {
        const med = getMedicineWithIngredients(Number(inv.medicine_id));
        if (!med) return null;
        const lastUpd = String(inv.last_stock_update);
        const stale = isStockStale(lastUpd);
        return {
          inventory_id: Number(inv.id),
          medicine: med,
          quantity: Number(inv.quantity),
          listed_price: Number(inv.listed_price),
          currency: String(inv.currency),
          availability_status: String(inv.availability_status),
          last_stock_update: lastUpd,
          is_stale: stale,
          availability_note: stale ? 'Availability not recently confirmed' : 'Recently updated by pharmacy',
        };
      })
      .filter(Boolean);

    const currentUser = decodeOptionalUser(req);
    let isFavorite = false;
    if (currentUser) {
      const fav = db.prepare('SELECT id FROM user_favorites WHERE user_id = ? AND pharmacy_id = ?').get(currentUser.id, pharmId);
      isFavorite = Boolean(fav);
    }

    res.json({ pharmacy: serializePharmacy(row), inventory, is_favorite: isFavorite });
  });

  app.post('/api/pharmacies/register', requireRole('pharmacy_owner', 'admin'), (req: AuthedRequest, res) => {
    const body = req.body || {};
    const required = ['name', 'license_number', 'address_line', 'area', 'city', 'state', 'pin_code', 'latitude', 'longitude', 'phone'];
    for (const field of required) {
      if (body[field] === undefined || body[field] === null || String(body[field]).trim() === '') {
        res.status(400).json({ error: `Field '${field}' is required.` });
        return;
      }
    }

    const existingLic = db.prepare('SELECT id FROM pharmacies WHERE license_number = ?').get(String(body.license_number).trim());
    if (existingLic) {
      res.status(409).json({ error: 'A pharmacy with this license number is already registered.' });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO pharmacies (
          owner_id, name, license_number, address_line, area, city, state, pin_code,
          latitude, longitude, phone, email, operating_hours, is_24_hours, verification_status, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0)`,
      )
      .run(
        req.currentUser!.id,
        String(body.name).trim(),
        String(body.license_number).trim(),
        String(body.address_line).trim(),
        String(body.area).trim(),
        String(body.city).trim(),
        String(body.state).trim(),
        String(body.pin_code).trim(),
        Number(body.latitude),
        Number(body.longitude),
        String(body.phone).trim(),
        body.email ? String(body.email).trim() : req.currentUser!.email,
        body.operating_hours ? String(body.operating_hours).trim() : '08:00 AM - 10:00 PM (Mon-Sun)',
        body.is_24_hours ? 1 : 0,
      );

    const newId = Number(result.lastInsertRowid);
    db.prepare(
      'INSERT INTO pharmacy_verification (pharmacy_id, status, review_notes) VALUES (?, ?, ?)',
    ).run(newId, 'pending', 'Submitted for administrator verification.');

    const created = db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(newId) as Record<string, unknown>;
    res.status(201).json({ pharmacy: serializePharmacy(created) });
  });

  app.put('/api/pharmacies/profile', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const pharm = db.prepare('SELECT * FROM pharmacies WHERE owner_id = ? LIMIT 1').get(req.currentUser!.id) as Record<string, unknown> | undefined;
    if (!pharm) {
      res.status(404).json({ error: 'No pharmacy registered for this account.' });
      return;
    }
    const body = req.body || {};
    db.prepare(
      `UPDATE pharmacies SET
        name = COALESCE(?, name),
        address_line = COALESCE(?, address_line),
        area = COALESCE(?, area),
        city = COALESCE(?, city),
        pin_code = COALESCE(?, pin_code),
        phone = COALESCE(?, phone),
        operating_hours = COALESCE(?, operating_hours),
        is_24_hours = COALESCE(?, is_24_hours),
        updated_at = datetime('now')
       WHERE id = ?`,
    ).run(
      body.name ? String(body.name).trim() : null,
      body.address_line ? String(body.address_line).trim() : null,
      body.area ? String(body.area).trim() : null,
      body.city ? String(body.city).trim() : null,
      body.pin_code ? String(body.pin_code).trim() : null,
      body.phone ? String(body.phone).trim() : null,
      body.operating_hours ? String(body.operating_hours).trim() : null,
      body.is_24_hours !== undefined ? (body.is_24_hours ? 1 : 0) : null,
      Number(pharm.id),
    );
    const updated = db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(Number(pharm.id)) as Record<string, unknown>;
    res.json({ pharmacy: serializePharmacy(updated) });
  });

  app.post('/api/pharmacies/:id/favorite', requireAuth, (req: AuthedRequest, res) => {
    const pharmId = Number(req.params.id);
    const pharm = db.prepare('SELECT id FROM pharmacies WHERE id = ?').get(pharmId);
    if (!pharm) {
      res.status(404).json({ error: 'Pharmacy not found.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM user_favorites WHERE user_id = ? AND pharmacy_id = ?').get(req.currentUser!.id, pharmId);
    if (existing) {
      db.prepare('DELETE FROM user_favorites WHERE user_id = ? AND pharmacy_id = ?').run(req.currentUser!.id, pharmId);
      res.json({ saved: false });
      return;
    }
    db.prepare('INSERT INTO user_favorites (user_id, pharmacy_id) VALUES (?, ?)').run(req.currentUser!.id, pharmId);
    res.json({ saved: true });
  });

  // -------------------- PHARMACY INVENTORY --------------------
  app.get('/api/inventory', requireRole('pharmacy_owner', 'admin'), (req: AuthedRequest, res) => {
    const requestedPharmId = req.query.pharmacy_id ? Number(req.query.pharmacy_id) : null;
    const pharmRow =
      requestedPharmId && req.currentUser!.role === 'admin'
        ? (db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(requestedPharmId) as Record<string, unknown> | undefined)
        : (db.prepare('SELECT * FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as Record<string, unknown> | undefined);

    if (!pharmRow) {
      res.json({ pharmacy: null, inventory: [], notifications: [], search_trends: [] });
      return;
    }

    const pharmId = Number(pharmRow.id);
    const invRows = db
      .prepare('SELECT * FROM pharmacy_inventory WHERE pharmacy_id = ? ORDER BY last_stock_update DESC')
      .all(pharmId) as Array<Record<string, unknown>>;

    const inventory = invRows
      .map((inv) => {
        const med = getMedicineWithIngredients(Number(inv.medicine_id));
        if (!med) return null;
        const lastUpd = String(inv.last_stock_update);
        return {
          id: Number(inv.id),
          medicine_id: Number(inv.medicine_id),
          medicine: med,
          quantity: Number(inv.quantity),
          low_stock_threshold: Number(inv.low_stock_threshold),
          listed_price: Number(inv.listed_price),
          currency: String(inv.currency),
          availability_status: String(inv.availability_status),
          is_manually_unavailable: Boolean(inv.is_manually_unavailable),
          batch_number: inv.batch_number ? String(inv.batch_number) : null,
          last_stock_update: lastUpd,
          is_stale: isStockStale(lastUpd),
        };
      })
      .filter(Boolean);

    const notifications = db
      .prepare('SELECT id, notification_type, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15')
      .all(Number(pharmRow.owner_id));

    // Aggregate anonymous search trends (never exposes individual customer identity)
    const searchTrends = db
      .prepare('SELECT query_text, COUNT(*) AS search_count FROM search_history GROUP BY query_text ORDER BY search_count DESC LIMIT 8')
      .all();

    res.json({
      pharmacy: serializePharmacy(pharmRow),
      inventory,
      notifications,
      search_trends: searchTrends,
    });
  });

  app.post('/api/inventory', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const pharm = db.prepare('SELECT * FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as Record<string, unknown> | undefined;
    if (!pharm) {
      res.status(400).json({ error: 'Please register your pharmacy profile first.' });
      return;
    }
    const pharmId = Number(pharm.id);
    const { medicine_id, quantity, listed_price, low_stock_threshold, is_manually_unavailable, batch_number } = req.body || {};
    const qty = Number(quantity ?? 0);
    const price = Number(listed_price ?? 0);
    const threshold = Math.max(Number(low_stock_threshold ?? 10), 1);

    if (Number.isNaN(qty) || qty < 0 || Number.isNaN(price) || price < 0) {
      res.status(400).json({ error: 'Quantity and listed price must be zero or positive.' });
      return;
    }

    const med = getMedicineWithIngredients(Number(medicine_id));
    if (!med) {
      res.status(404).json({ error: 'Medicine not found in catalog.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM pharmacy_inventory WHERE pharmacy_id = ? AND medicine_id = ?').get(pharmId, med.id);
    if (exists) {
      res.status(409).json({ error: 'This medicine is already listed in your inventory.' });
      return;
    }

    const manualUnavail = Boolean(is_manually_unavailable);
    const status = computeAvailabilityStatus(qty, threshold, manualUnavail);
    const nowIso = new Date().toISOString();

    const ins = db
      .prepare(
        `INSERT INTO pharmacy_inventory (
          pharmacy_id, medicine_id, quantity, low_stock_threshold, listed_price,
          availability_status, is_manually_unavailable, batch_number, last_stock_update
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(pharmId, med.id, qty, threshold, price, status, manualUnavail ? 1 : 0, batch_number ? String(batch_number).trim() : null, nowIso);

    const invId = Number(ins.lastInsertRowid);
    db.prepare(
      `INSERT INTO stock_update_history (
        inventory_id, pharmacy_id, medicine_id, updated_by_user_id, previous_quantity,
        new_quantity, previous_price, new_price, previous_status, new_status, update_source, notes
      ) VALUES (?, ?, ?, ?, 0, ?, NULL, ?, 'new', ?, 'manual', 'Initial inventory listing')`,
    ).run(invId, pharmId, med.id, req.currentUser!.id, qty, price, status);

    if (status !== 'available') {
      db.prepare(
        'INSERT INTO notifications (user_id, pharmacy_id, notification_type, title, message) VALUES (?, ?, ?, ?, ?)',
      ).run(
        req.currentUser!.id,
        pharmId,
        status,
        `${status === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}: ${med.generic_name}`,
        `${med.generic_name} (${med.strength}) has ${qty} units remaining (threshold: ${threshold}).`,
      );
    }

    res.status(201).json({ id: invId, availability_status: status });
  });

  app.put('/api/inventory/:id', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const invId = Number(req.params.id);
    const pharm = db.prepare('SELECT * FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as Record<string, unknown> | undefined;
    const inv = db.prepare('SELECT * FROM pharmacy_inventory WHERE id = ?').get(invId) as Record<string, unknown> | undefined;

    if (!pharm || !inv || Number(inv.pharmacy_id) !== Number(pharm.id)) {
      res.status(404).json({ error: 'Inventory record not found.' });
      return;
    }

    const body = req.body || {};
    const prevQty = Number(inv.quantity);
    const prevPrice = Number(inv.listed_price);
    const prevStatus = String(inv.availability_status);

    const nextQty = body.quantity !== undefined ? Number(body.quantity) : prevQty;
    const nextPrice = body.listed_price !== undefined ? Number(body.listed_price) : prevPrice;
    const nextThreshold = body.low_stock_threshold !== undefined ? Math.max(Number(body.low_stock_threshold), 1) : Number(inv.low_stock_threshold);
    const nextManual = body.is_manually_unavailable !== undefined ? Boolean(body.is_manually_unavailable) : Boolean(inv.is_manually_unavailable);
    const nextBatch = body.batch_number !== undefined ? (String(body.batch_number || '').trim() || null) : (inv.batch_number ? String(inv.batch_number) : null);

    if (Number.isNaN(nextQty) || nextQty < 0) {
      res.status(400).json({ error: 'Quantity must never become negative.' });
      return;
    }
    if (Number.isNaN(nextPrice) || nextPrice < 0) {
      res.status(400).json({ error: 'Listed price cannot be negative.' });
      return;
    }

    const nextStatus = computeAvailabilityStatus(nextQty, nextThreshold, nextManual);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE pharmacy_inventory SET
        quantity = ?, low_stock_threshold = ?, listed_price = ?,
        availability_status = ?, is_manually_unavailable = ?, batch_number = ?,
        last_stock_update = ?, updated_at = datetime('now')
       WHERE id = ?`,
    ).run(nextQty, nextThreshold, nextPrice, nextStatus, nextManual ? 1 : 0, nextBatch, nowIso, invId);

    db.prepare(
      `INSERT INTO stock_update_history (
        inventory_id, pharmacy_id, medicine_id, updated_by_user_id, previous_quantity,
        new_quantity, previous_price, new_price, previous_status, new_status, update_source, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      invId,
      Number(pharm.id),
      Number(inv.medicine_id),
      req.currentUser!.id,
      prevQty,
      nextQty,
      prevPrice,
      nextPrice,
      prevStatus,
      nextStatus,
      body.is_manually_unavailable !== undefined ? 'quick_toggle' : 'manual',
      String(body.notes || 'Inventory updated').slice(0, 200),
    );

    if (nextStatus !== 'available') {
      const med = getMedicineWithIngredients(Number(inv.medicine_id));
      if (med) {
        db.prepare(
          'INSERT INTO notifications (user_id, pharmacy_id, notification_type, title, message) VALUES (?, ?, ?, ?, ?)',
        ).run(
          req.currentUser!.id,
          Number(pharm.id),
          nextStatus,
          `${nextStatus === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}: ${med.generic_name}`,
          `${med.generic_name} (${med.strength}) has ${nextQty} units remaining (threshold: ${nextThreshold}).`,
        );
      }
    }

    res.json({ id: invId, quantity: nextQty, listed_price: nextPrice, availability_status: nextStatus, last_stock_update: nowIso });
  });

  app.delete('/api/inventory/:id', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const invId = Number(req.params.id);
    const pharm = db.prepare('SELECT id FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as { id: number } | undefined;
    const inv = db.prepare('SELECT id, pharmacy_id FROM pharmacy_inventory WHERE id = ?').get(invId) as { id: number; pharmacy_id: number } | undefined;
    if (!pharm || !inv || inv.pharmacy_id !== pharm.id) {
      res.status(404).json({ error: 'Inventory record not found.' });
      return;
    }
    db.prepare('DELETE FROM pharmacy_inventory WHERE id = ?').run(invId);
    res.json({ deleted: true });
  });

  app.get('/api/inventory/history', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const pharm = db.prepare('SELECT id FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as { id: number } | undefined;
    if (!pharm) {
      res.json({ history: [] });
      return;
    }
    const rows = db
      .prepare(
        `SELECT h.*, m.generic_name, m.strength, m.dosage_form
         FROM stock_update_history h
         JOIN medicines m ON m.id = h.medicine_id
         WHERE h.pharmacy_id = ?
         ORDER BY h.created_at DESC
         LIMIT 50`,
      )
      .all(pharm.id);
    res.json({ history: rows });
  });

  app.post('/api/inventory/import-csv', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const pharm = db.prepare('SELECT id FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as { id: number } | undefined;
    if (!pharm) {
      res.status(400).json({ error: 'Please register your pharmacy profile first.' });
      return;
    }
    const csvText = String((req.body || {}).csv_text || '').trim();
    if (!csvText) {
      res.status(400).json({ error: 'CSV content is required.' });
      return;
    }

    const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      res.status(400).json({ error: 'CSV must include a header row and at least one data row.' });
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const medIdx = headers.indexOf('medicine_id');
    const qtyIdx = headers.indexOf('quantity');
    const priceIdx = headers.indexOf('listed_price');
    const threshIdx = headers.indexOf('low_stock_threshold');

    if (medIdx === -1 || qtyIdx === -1 || priceIdx === -1) {
      res.status(400).json({ error: 'CSV header must include medicine_id, quantity, and listed_price columns.' });
      return;
    }

    let updatedCount = 0;
    const errors: string[] = [];
    const nowIso = new Date().toISOString();

    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const medId = Number(cols[medIdx]);
      const qty = Number(cols[qtyIdx]);
      const price = Number(cols[priceIdx]);
      const threshold = threshIdx !== -1 && cols[threshIdx] ? Math.max(Number(cols[threshIdx]), 1) : 10;

      if (Number.isNaN(medId) || Number.isNaN(qty) || qty < 0 || Number.isNaN(price) || price < 0) {
        errors.push(`Line ${i + 1}: Invalid medicine_id, quantity, or listed_price.`);
        continue;
      }

      const med = db.prepare('SELECT id FROM medicines WHERE id = ?').get(medId);
      if (!med) {
        errors.push(`Line ${i + 1}: Medicine ID ${medId} not found in catalog.`);
        continue;
      }

      const existing = db
        .prepare('SELECT * FROM pharmacy_inventory WHERE pharmacy_id = ? AND medicine_id = ?')
        .get(pharm.id, medId) as Record<string, unknown> | undefined;
      const status = computeAvailabilityStatus(qty, threshold, false);

      if (existing) {
        const invId = Number(existing.id);
        db.prepare(
          `UPDATE pharmacy_inventory SET quantity = ?, listed_price = ?, low_stock_threshold = ?, availability_status = ?, last_stock_update = ?, updated_at = datetime('now')
           WHERE id = ?`,
        ).run(qty, price, threshold, status, nowIso, invId);
        db.prepare(
          `INSERT INTO stock_update_history (inventory_id, pharmacy_id, medicine_id, updated_by_user_id, previous_quantity, new_quantity, previous_price, new_price, previous_status, new_status, update_source, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv_import', 'CSV bulk update')`,
        ).run(invId, pharm.id, medId, req.currentUser!.id, Number(existing.quantity), qty, Number(existing.listed_price), price, String(existing.availability_status), status);
      } else {
        const ins = db
          .prepare(
            `INSERT INTO pharmacy_inventory (pharmacy_id, medicine_id, quantity, low_stock_threshold, listed_price, availability_status, last_stock_update)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(pharm.id, medId, qty, threshold, price, status, nowIso);
        const invId = Number(ins.lastInsertRowid);
        db.prepare(
          `INSERT INTO stock_update_history (inventory_id, pharmacy_id, medicine_id, updated_by_user_id, previous_quantity, new_quantity, previous_price, new_price, previous_status, new_status, update_source, notes)
           VALUES (?, ?, ?, ?, 0, ?, NULL, ?, 'new', ?, 'csv_import', 'CSV bulk insert')`,
        ).run(invId, pharm.id, medId, req.currentUser!.id, qty, price, status);
      }
      updatedCount += 1;
    }

    res.json({ updated_count: updatedCount, errors });
  });

  app.get('/api/inventory/export-csv', requireRole('pharmacy_owner'), (req: AuthedRequest, res) => {
    const pharm = db.prepare('SELECT id FROM pharmacies WHERE owner_id = ? ORDER BY id ASC LIMIT 1').get(req.currentUser!.id) as { id: number } | undefined;
    if (!pharm) {
      res.status(404).json({ error: 'Pharmacy not found.' });
      return;
    }
    const rows = db
      .prepare(
        `SELECT pi.medicine_id, m.generic_name, m.strength, m.dosage_form, pi.quantity, pi.listed_price, pi.low_stock_threshold, pi.availability_status, pi.last_stock_update
         FROM pharmacy_inventory pi
         JOIN medicines m ON m.id = pi.medicine_id
         WHERE pi.pharmacy_id = ?`,
      )
      .all(pharm.id) as Array<Record<string, unknown>>;

    const csvRows = [
      'medicine_id,generic_name,strength,dosage_form,quantity,listed_price,low_stock_threshold,availability_status,last_stock_update',
      ...rows.map((r) =>
        [
          r.medicine_id,
          `"${String(r.generic_name).replaceAll('"', '""')}"`,
          `"${String(r.strength)}"`,
          r.dosage_form,
          r.quantity,
          r.listed_price,
          r.low_stock_threshold,
          r.availability_status,
          r.last_stock_update,
        ].join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="medifind_inventory_${pharm.id}.csv"`);
    res.send(csvRows.join('\n'));
  });

  // -------------------- ADMIN --------------------
  app.get('/api/admin/dashboard', requireRole('admin'), (_req, res) => {
    const stats = {
      total_users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
      total_pharmacies: (db.prepare('SELECT COUNT(*) AS c FROM pharmacies').get() as { c: number }).c,
      verified_pharmacies: (db.prepare("SELECT COUNT(*) AS c FROM pharmacies WHERE verification_status = 'verified'").get() as { c: number }).c,
      pending_pharmacies: (db.prepare("SELECT COUNT(*) AS c FROM pharmacies WHERE verification_status = 'pending'").get() as { c: number }).c,
      total_medicines: (db.prepare('SELECT COUNT(*) AS c FROM medicines').get() as { c: number }).c,
      total_inventory_records: (db.prepare('SELECT COUNT(*) AS c FROM pharmacy_inventory').get() as { c: number }).c,
      available_inventory: (db.prepare("SELECT COUNT(*) AS c FROM pharmacy_inventory WHERE availability_status = 'available'").get() as { c: number }).c,
      low_stock_inventory: (db.prepare("SELECT COUNT(*) AS c FROM pharmacy_inventory WHERE availability_status = 'low_stock'").get() as { c: number }).c,
      out_of_stock_inventory: (db.prepare("SELECT COUNT(*) AS c FROM pharmacy_inventory WHERE availability_status = 'out_of_stock'").get() as { c: number }).c,
      total_searches: (db.prepare('SELECT COUNT(*) AS c FROM search_history').get() as { c: number }).c,
    };
    res.json({ stats });
  });

  app.get('/api/admin/pharmacies', requireRole('admin'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM pharmacies ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    res.json({ pharmacies: rows.map(serializePharmacy) });
  });

  app.put('/api/admin/pharmacies/:id/verify', requireRole('admin'), (req: AuthedRequest, res) => {
    const pharmId = Number(req.params.id);
    const pharm = db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(pharmId) as Record<string, unknown> | undefined;
    if (!pharm) {
      res.status(404).json({ error: 'Pharmacy not found.' });
      return;
    }

    const status = String((req.body || {}).status || '').trim();
    const notes = String((req.body || {}).notes || '').trim();
    if (!['verified', 'rejected', 'suspended', 'pending'].includes(status)) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }

    db.prepare("UPDATE pharmacies SET verification_status = ?, updated_at = datetime('now') WHERE id = ?").run(status, pharmId);
    db.prepare(
      "INSERT INTO pharmacy_verification (pharmacy_id, reviewed_by_admin_id, status, review_notes, reviewed_at) VALUES (?, ?, ?, ?, datetime('now'))",
    ).run(pharmId, req.currentUser!.id, status, notes || `Verification set to ${status}.`);
    db.prepare(
      'INSERT INTO admin_activity_logs (admin_user_id, action_type, target_entity, target_id, summary) VALUES (?, ?, ?, ?, ?)',
    ).run(req.currentUser!.id, 'PHARMACY_VERIFICATION', 'pharmacies', pharmId, `Set ${String(pharm.name)} status to ${status}`);

    const updated = db.prepare('SELECT * FROM pharmacies WHERE id = ?').get(pharmId) as Record<string, unknown>;
    res.json({ pharmacy: serializePharmacy(updated) });
  });

  app.get('/api/admin/users', requireRole('admin'), (_req, res) => {
    const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    res.json({ users: rows.map(mapSafeUser) });
  });

  app.put('/api/admin/users/:id/suspend', requireRole('admin'), (req: AuthedRequest, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.currentUser!.id) {
      res.status(400).json({ error: 'Cannot suspend your own administrator account.' });
      return;
    }
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as Record<string, unknown> | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const suspend = Boolean((req.body || {}).is_suspended);
    db.prepare("UPDATE users SET is_suspended = ?, updated_at = datetime('now') WHERE id = ?").run(suspend ? 1 : 0, targetId);
    db.prepare(
      'INSERT INTO admin_activity_logs (admin_user_id, action_type, target_entity, target_id, summary) VALUES (?, ?, ?, ?, ?)',
    ).run(req.currentUser!.id, 'USER_SUSPENSION', 'users', targetId, `${suspend ? 'Suspended' : 'Restored'} ${String(target.email)}`);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as Record<string, unknown>;
    res.json({ user: mapSafeUser(updated) });
  });

  app.post('/api/admin/categories', requireRole('admin'), (req: AuthedRequest, res) => {
    const { name, description } = req.body || {};
    const cleanName = String(name || '').trim();
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const exists = db.prepare('SELECT id FROM medicine_categories WHERE name = ?').get(cleanName);
    if (exists) {
      res.status(409).json({ error: 'Category already exists.' });
      return;
    }
    const ins = db.prepare('INSERT INTO medicine_categories (name, description) VALUES (?, ?)').run(cleanName, description ? String(description).trim() : null);
    res.status(201).json({ category: { id: Number(ins.lastInsertRowid), name: cleanName, description: description || null } });
  });

  app.post('/api/admin/medicines', requireRole('admin'), (req: AuthedRequest, res) => {
    const body = req.body || {};
    const required = ['generic_name', 'strength', 'dosage_form', 'category_id', 'normalized_composition'];
    for (const f of required) {
      if (!body[f] || String(body[f]).trim() === '') {
        res.status(400).json({ error: `Field '${f}' is required.` });
        return;
      }
    }
    try {
      const ins = db
        .prepare(
          `INSERT INTO medicines (
            category_id, generic_name, brand_examples, manufacturer, strength, dosage_form,
            pack_size, normalized_composition, description, requires_prescription, storage_instructions, is_demo
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        )
        .run(
          Number(body.category_id),
          String(body.generic_name).trim(),
          body.brand_examples ? String(body.brand_examples).trim() : null,
          body.manufacturer ? String(body.manufacturer).trim() : null,
          String(body.strength).trim(),
          String(body.dosage_form).trim(),
          body.pack_size ? String(body.pack_size).trim() : '10 units',
          String(body.normalized_composition).trim(),
          body.description ? String(body.description).trim() : null,
          body.requires_prescription !== false ? 1 : 0,
          'Store below 25°C in a dry place.',
        );
      const medId = Number(ins.lastInsertRowid);
      for (const part of String(body.normalized_composition).split('+')) {
        const clean = part.trim();
        if (clean) {
          db.prepare('INSERT INTO medicine_ingredients (medicine_id, ingredient_name, normalized_name, strength_value) VALUES (?, ?, ?, ?)').run(
            medId,
            clean,
            normalizeIngredientToken(clean),
            String(body.strength).trim(),
          );
        }
      }
      db.prepare(
        'INSERT INTO admin_activity_logs (admin_user_id, action_type, target_entity, target_id, summary) VALUES (?, ?, ?, ?, ?)',
      ).run(req.currentUser!.id, 'CATALOG_CREATE', 'medicines', medId, `Added ${String(body.generic_name).trim()} ${String(body.strength).trim()} to catalog`);

      res.status(201).json({ medicine: getMedicineWithIngredients(medId) });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Unable to add medicine.' });
    }
  });

  app.get('/api/admin/reports', requireRole('admin'), (_req, res) => {
    const topSearches = db
      .prepare('SELECT query_text AS query, COUNT(*) AS count FROM search_history GROUP BY query_text ORDER BY count DESC LIMIT 8')
      .all();

    const frequentlyUnavailable = db
      .prepare(
        `SELECT m.generic_name AS medicine, COUNT(pi.id) AS count
         FROM pharmacy_inventory pi
         JOIN medicines m ON m.id = pi.medicine_id
         WHERE pi.availability_status = 'out_of_stock'
         GROUP BY m.generic_name
         ORDER BY count DESC
         LIMIT 8`,
      )
      .all();

    const pharmacyPerformance = db
      .prepare(
        `SELECT p.name AS pharmacy_name, p.verification_status, p.is_demo,
                SUM(CASE WHEN pi.availability_status = 'available' THEN 1 ELSE 0 END) AS available_count,
                SUM(CASE WHEN pi.availability_status = 'low_stock' THEN 1 ELSE 0 END) AS low_stock_count,
                SUM(CASE WHEN pi.availability_status = 'out_of_stock' THEN 1 ELSE 0 END) AS out_of_stock_count
         FROM pharmacies p
         LEFT JOIN pharmacy_inventory pi ON pi.pharmacy_id = p.id
         GROUP BY p.id
         ORDER BY available_count DESC`,
      )
      .all();

    const categories = db.prepare('SELECT id, name, description FROM medicine_categories ORDER BY name ASC').all();
    const activityLogs = db.prepare('SELECT id, action_type, summary, created_at FROM admin_activity_logs ORDER BY created_at DESC LIMIT 25').all();

    res.json({
      top_searches: topSearches,
      frequently_unavailable: frequentlyUnavailable,
      pharmacy_performance: pharmacyPerformance,
      categories,
      activity_logs: activityLogs,
    });
  });

  // -------------------- AI ENDPOINTS --------------------
  app.post('/api/ai/composition-search', rateLimit(40, 60_000), (req, res) => {
    const query = String((req.body || {}).query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Composition query is required.' });
      return;
    }

    const tokens = parseCompositionQuery(query);
    const meds = getAllMedicinesWithIngredients();
    const matches = meds
      .map((med) => {
        const scoreRes = scoreCompositionMatch(med.generic_name, med.normalized_composition, med.ingredients, tokens, query);
        return scoreRes.matched ? { medicine: med, ...scoreRes } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.score - a.score);

    res.json({
      tokens,
      matches,
      safety_notice:
        'Composition matches reflect verified catalog active ingredients only. A qualified pharmacist or physician must confirm suitability before substitution.',
    });
  });

  app.post('/api/ai/assistant', rateLimit(20, 60_000), async (req, res) => {
    const message = String((req.body || {}).message || '').trim();
    if (!message) {
      res.status(400).json({ error: 'Message is required.' });
      return;
    }

    const meds = getAllMedicinesWithIngredients().slice(0, 20);
    const invStmt = db.prepare(
      `SELECT p.name, p.area, p.is_demo, pi.availability_status, pi.listed_price, pi.last_stock_update
       FROM pharmacy_inventory pi
       JOIN pharmacies p ON p.id = pi.pharmacy_id
       WHERE pi.medicine_id = ?`,
    );

    const contextLines = meds.map((med) => {
      const listings = invStmt.all(med.id) as Array<Record<string, unknown>>;
      const summary = listings
        .map((l) => `${l.name} (${l.availability_status}, INR ${Number(l.listed_price).toFixed(2)}, updated ${String(l.last_stock_update).slice(0, 10)})`)
        .join('; ');
      return `- ${med.generic_name} ${med.strength} (${med.dosage_form}) | Active Ingredients: ${med.normalized_composition} | Listed at: ${summary || 'None'}`;
    });

    try {
      const reply = await askMediFindAssistant(message, contextLines.join('\n'));
      res.json({ reply });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Gemini AI service.';
      res.status(502).json({ error: msg });
    }
  });

  // -------------------- VITE / STATIC SERVING --------------------
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`MediFind AI server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start MediFind AI server:', err);
  process.exit(1);
});
