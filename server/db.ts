import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'medifind.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      city TEXT,
      pin_code TEXT,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'pharmacy_owner', 'admin')),
      is_active INTEGER NOT NULL DEFAULT 1,
      is_suspended INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      share_location_default INTEGER NOT NULL DEFAULT 0,
      save_search_history INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pharmacies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      license_number TEXT NOT NULL UNIQUE,
      address_line TEXT NOT NULL,
      area TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      pin_code TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      operating_hours TEXT NOT NULL DEFAULT '08:00 AM - 10:00 PM (Mon-Sun)',
      is_24_hours INTEGER NOT NULL DEFAULT 0,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'rejected', 'suspended')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pharmacy_verification (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
      reviewed_by_admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      license_document_ref TEXT,
      review_notes TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicine_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS medicines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES medicine_categories(id) ON DELETE RESTRICT,
      generic_name TEXT NOT NULL,
      brand_examples TEXT,
      manufacturer TEXT,
      strength TEXT NOT NULL,
      dosage_form TEXT NOT NULL,
      pack_size TEXT NOT NULL DEFAULT '10 units',
      normalized_composition TEXT NOT NULL,
      description TEXT,
      requires_prescription INTEGER NOT NULL DEFAULT 1,
      storage_instructions TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(generic_name, strength, dosage_form)
    );

    CREATE TABLE IF NOT EXISTS medicine_ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      ingredient_name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      strength_value TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pharmacy_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
      medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      listed_price REAL NOT NULL CHECK (listed_price >= 0),
      currency TEXT NOT NULL DEFAULT 'INR',
      availability_status TEXT NOT NULL DEFAULT 'out_of_stock' CHECK (availability_status IN ('available', 'low_stock', 'out_of_stock')),
      is_manually_unavailable INTEGER NOT NULL DEFAULT 0,
      batch_number TEXT,
      last_stock_update TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(pharmacy_id, medicine_id)
    );

    CREATE TABLE IF NOT EXISTS stock_update_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      inventory_id INTEGER NOT NULL REFERENCES pharmacy_inventory(id) ON DELETE CASCADE,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
      medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      updated_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      previous_quantity INTEGER NOT NULL,
      new_quantity INTEGER NOT NULL,
      previous_price REAL,
      new_price REAL,
      previous_status TEXT NOT NULL,
      new_status TEXT NOT NULL,
      update_source TEXT NOT NULL DEFAULT 'manual',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pharmacy_id INTEGER NOT NULL REFERENCES pharmacies(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, pharmacy_id)
    );

    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      query_text TEXT NOT NULL,
      search_type TEXT NOT NULL DEFAULT 'name',
      dosage_form_filter TEXT,
      strength_filter TEXT,
      results_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pharmacy_id INTEGER REFERENCES pharmacies(id) ON DELETE CASCADE,
      notification_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action_type TEXT NOT NULL,
      target_entity TEXT NOT NULL,
      target_id INTEGER,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM medicines').get() as { cnt: number };
  if (countRow.cnt > 0) {
    return;
  }

  seedInitialData();
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function seedInitialData(): void {
  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, phone, city, pin_code, role, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const custRes = insertUser.run(
    'Aarav Sharma (DEMO)',
    'customer.demo@medifind.local',
    hashPassword(crypto.randomBytes(16).toString('hex')),
    '+91-98100-11223',
    'Bengaluru',
    '560001',
    'customer',
  );
  const owner1Res = insertUser.run(
    'Priya Nair (DEMO)',
    'pharmacy1.demo@medifind.local',
    hashPassword(crypto.randomBytes(16).toString('hex')),
    '+91-98450-22110',
    'Bengaluru',
    '560038',
    'pharmacy_owner',
  );
  const owner2Res = insertUser.run(
    'Rohan Kulkarni (DEMO)',
    'pharmacy2.demo@medifind.local',
    hashPassword(crypto.randomBytes(16).toString('hex')),
    '+91-98450-33445',
    'Bengaluru',
    '560034',
    'pharmacy_owner',
  );

  const custId = Number(custRes.lastInsertRowid);
  const owner1Id = Number(owner1Res.lastInsertRowid);
  const owner2Id = Number(owner2Res.lastInsertRowid);

  const catMap = new Map<string, number>();
  const insertCat = db.prepare('INSERT INTO medicine_categories (name, description) VALUES (?, ?)');
  const categories = [
    ['Analgesics & Antipyretics', 'Pain relief and fever management generic formulations'],
    ['Antibiotics', 'Prescription antimicrobial generic formulations'],
    ['Cardiovascular & Lipid', 'Blood pressure and cholesterol management generics'],
    ['Diabetes Care', 'Oral hypoglycemic generic formulations'],
    ['Gastrointestinal', 'Acid-suppression and digestive generics'],
    ['Respiratory & Allergy', 'Bronchodilators and antihistamine generics'],
  ];
  for (const [name, desc] of categories) {
    const res = insertCat.run(name, desc);
    catMap.set(name, Number(res.lastInsertRowid));
  }

  const insertMed = db.prepare(`
    INSERT INTO medicines (
      category_id, generic_name, brand_examples, manufacturer, strength, dosage_form,
      pack_size, normalized_composition, description, requires_prescription, storage_instructions, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);
  const insertIng = db.prepare(`
    INSERT INTO medicine_ingredients (medicine_id, ingredient_name, normalized_name, strength_value)
    VALUES (?, ?, ?, ?)
  `);

  const medsSeed: Array<{
    generic_name: string;
    brands: string;
    mfg: string;
    strength: string;
    form: string;
    pack: string;
    comp: string;
    ings: Array<[string, string, string]>;
    cat: string;
    rx: number;
  }> = [
    {
      generic_name: 'Paracetamol',
      brands: 'Dolo 500, Crocin, Calpol',
      mfg: 'Jan Aushadhi / Generic Pharma',
      strength: '500 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Paracetamol 500mg',
      ings: [['Paracetamol', 'paracetamol', '500 mg']],
      cat: 'Analgesics & Antipyretics',
      rx: 0,
    },
    {
      generic_name: 'Paracetamol',
      brands: 'Dolo 650, P-650',
      mfg: 'Jan Aushadhi / Generic Pharma',
      strength: '650 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Paracetamol 650mg',
      ings: [['Paracetamol', 'paracetamol', '650 mg']],
      cat: 'Analgesics & Antipyretics',
      rx: 0,
    },
    {
      generic_name: 'Ibuprofen',
      brands: 'Brufen 400, Ibugesic',
      mfg: 'Cipla Generic',
      strength: '400 mg',
      form: 'Tablet',
      pack: '10 tablets',
      comp: 'Ibuprofen 400mg',
      ings: [['Ibuprofen', 'ibuprofen', '400 mg']],
      cat: 'Analgesics & Antipyretics',
      rx: 0,
    },
    {
      generic_name: 'Amoxicillin + Clavulanic Acid',
      brands: 'Augmentin 625, Moxikind-CV',
      mfg: 'Alkem Generic',
      strength: '500 mg + 125 mg',
      form: 'Tablet',
      pack: '10 tablets',
      comp: 'Amoxicillin 500mg + Clavulanic Acid 125mg',
      ings: [
        ['Amoxicillin', 'amoxicillin', '500 mg'],
        ['Clavulanic Acid', 'clavulanic acid', '125 mg'],
      ],
      cat: 'Antibiotics',
      rx: 1,
    },
    {
      generic_name: 'Azithromycin',
      brands: 'Azithral 500, Azee 500',
      mfg: 'Sun Pharma Generic',
      strength: '500 mg',
      form: 'Tablet',
      pack: '5 tablets',
      comp: 'Azithromycin 500mg',
      ings: [['Azithromycin', 'azithromycin', '500 mg']],
      cat: 'Antibiotics',
      rx: 1,
    },
    {
      generic_name: 'Cefixime',
      brands: 'Taxim-O 200, Zifi 200',
      mfg: 'Lupin Generic',
      strength: '200 mg',
      form: 'Tablet',
      pack: '10 tablets',
      comp: 'Cefixime 200mg',
      ings: [['Cefixime', 'cefixime', '200 mg']],
      cat: 'Antibiotics',
      rx: 1,
    },
    {
      generic_name: 'Metformin Hydrochloride',
      brands: 'Glycomet 500, Gluconorm',
      mfg: 'USV Generic',
      strength: '500 mg',
      form: 'Tablet',
      pack: '20 tablets',
      comp: 'Metformin Hydrochloride 500mg',
      ings: [['Metformin Hydrochloride', 'metformin hydrochloride', '500 mg']],
      cat: 'Diabetes Care',
      rx: 1,
    },
    {
      generic_name: 'Glimepiride + Metformin',
      brands: 'Amaryl M2, Glimestar-M2',
      mfg: 'Sanofi / Generic',
      strength: '2 mg + 500 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Glimepiride 2mg + Metformin 500mg',
      ings: [
        ['Glimepiride', 'glimepiride', '2 mg'],
        ['Metformin', 'metformin', '500 mg'],
      ],
      cat: 'Diabetes Care',
      rx: 1,
    },
    {
      generic_name: 'Amlodipine',
      brands: 'Amlong 5, Stamlo 5',
      mfg: 'Micro Labs Generic',
      strength: '5 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Amlodipine Besylate 5mg',
      ings: [['Amlodipine Besylate', 'amlodipine besylate', '5 mg']],
      cat: 'Cardiovascular & Lipid',
      rx: 1,
    },
    {
      generic_name: 'Atorvastatin',
      brands: 'Atorva 10, Tonact 10',
      mfg: 'Zydus Generic',
      strength: '10 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Atorvastatin 10mg',
      ings: [['Atorvastatin', 'atorvastatin', '10 mg']],
      cat: 'Cardiovascular & Lipid',
      rx: 1,
    },
    {
      generic_name: 'Telmisartan',
      brands: 'Telma 40, Telmikind 40',
      mfg: 'Glenmark Generic',
      strength: '40 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Telmisartan 40mg',
      ings: [['Telmisartan', 'telmisartan', '40 mg']],
      cat: 'Cardiovascular & Lipid',
      rx: 1,
    },
    {
      generic_name: 'Omeprazole',
      brands: 'Omez 20, Ocid 20',
      mfg: "Dr. Reddy's Generic",
      strength: '20 mg',
      form: 'Capsule',
      pack: '15 capsules',
      comp: 'Omeprazole 20mg',
      ings: [['Omeprazole', 'omeprazole', '20 mg']],
      cat: 'Gastrointestinal',
      rx: 0,
    },
    {
      generic_name: 'Pantoprazole',
      brands: 'Pan 40, Pantocid 40',
      mfg: 'Alkem Generic',
      strength: '40 mg',
      form: 'Tablet',
      pack: '15 tablets',
      comp: 'Pantoprazole Sodium 40mg',
      ings: [['Pantoprazole Sodium', 'pantoprazole sodium', '40 mg']],
      cat: 'Gastrointestinal',
      rx: 0,
    },
    {
      generic_name: 'Cetirizine Hydrochloride',
      brands: 'Cetzine, Okacet',
      mfg: 'GSK / Generic',
      strength: '10 mg',
      form: 'Tablet',
      pack: '10 tablets',
      comp: 'Cetirizine Hydrochloride 10mg',
      ings: [['Cetirizine Hydrochloride', 'cetirizine hydrochloride', '10 mg']],
      cat: 'Respiratory & Allergy',
      rx: 0,
    },
    {
      generic_name: 'Salbutamol',
      brands: 'Asthalin Inhaler',
      mfg: 'Cipla Generic',
      strength: '100 mcg/puff',
      form: 'Inhaler',
      pack: '200 metered doses',
      comp: 'Salbutamol Sulfate 100mcg',
      ings: [['Salbutamol Sulfate', 'salbutamol sulfate', '100 mcg']],
      cat: 'Respiratory & Allergy',
      rx: 1,
    },
  ];

  const medIds: number[] = [];
  for (const m of medsSeed) {
    const res = insertMed.run(
      catMap.get(m.cat)!,
      m.generic_name,
      m.brands,
      m.mfg,
      m.strength,
      m.form,
      m.pack,
      m.comp,
      `Standard generic formulation containing ${m.comp} (${m.form}). Confirm suitability with a qualified pharmacist or doctor.`,
      m.rx,
      'Store below 25°C in a dry place away from direct sunlight.',
    );
    const medId = Number(res.lastInsertRowid);
    medIds.push(medId);
    for (const [ingName, normName, strVal] of m.ings) {
      insertIng.run(medId, ingName, normName, strVal);
    }
  }

  const insertPharm = db.prepare(`
    INSERT INTO pharmacies (
      owner_id, name, license_number, address_line, area, city, state, pin_code,
      latitude, longitude, phone, email, operating_hours, is_24_hours, verification_status, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const pharmaciesSeed = [
    [owner1Id, 'JanSeva Generic Pharmacy (DEMO)', 'KA-BLR-DEMO-001', '100 Feet Road, Indiranagar', 'Indiranagar', 'Bengaluru', 'Karnataka', '560038', 12.9784, 77.6408, '+91-80-4110-1001', 'janseva.demo@medifind.local', '08:00 AM - 10:30 PM (Mon-Sun)', 0, 'verified'],
    [owner2Id, 'Civic Care Community Meds (DEMO)', 'KA-BLR-DEMO-002', '80 Feet Road, 4th Block, Koramangala', 'Koramangala', 'Bengaluru', 'Karnataka', '560034', 12.9352, 77.6245, '+91-80-4110-1002', 'civiccare.demo@medifind.local', '24 Hours Open', 1, 'verified'],
    [owner1Id, 'Arogya Generic Kendra (DEMO)', 'KA-BLR-DEMO-003', '11th Main Road, Jayanagar', 'Jayanagar', 'Bengaluru', 'Karnataka', '560011', 12.9299, 77.5824, '+91-80-4110-1003', 'arogya.demo@medifind.local', '07:30 AM - 10:00 PM (Mon-Sun)', 0, 'verified'],
    [owner2Id, 'Metro Essential Pharmacy (DEMO)', 'KA-BLR-DEMO-004', 'MG Road, Near Trinity Circle', 'MG Road', 'Bengaluru', 'Karnataka', '560001', 12.9746, 77.6193, '+91-80-4110-1004', 'metro.demo@medifind.local', '09:00 AM - 09:30 PM (Mon-Sat)', 0, 'verified'],
    [owner2Id, 'Sahyadri Local Chemist (DEMO)', 'KA-BLR-DEMO-005', 'Sampige Road, Malleshwaram', 'Malleshwaram', 'Bengaluru', 'Karnataka', '560003', 13.0031, 77.5643, '+91-80-4110-1005', 'sahyadri.demo@medifind.local', '08:30 AM - 09:30 PM (Mon-Sun)', 0, 'pending'],
  ] as const;

  const pharmIds: Array<{ id: number; ownerId: number; name: string }> = [];
  for (const row of pharmaciesSeed) {
    const res = insertPharm.run(...row);
    pharmIds.push({ id: Number(res.lastInsertRowid), ownerId: row[0], name: row[1] });
  }

  const insertInv = db.prepare(`
    INSERT INTO pharmacy_inventory (
      pharmacy_id, medicine_id, quantity, low_stock_threshold, listed_price,
      availability_status, is_manually_unavailable, batch_number, last_stock_update
    ) VALUES (?, ?, ?, 10, ?, ?, 0, ?, ?)
  `);
  const insertHist = db.prepare(`
    INSERT INTO stock_update_history (
      inventory_id, pharmacy_id, medicine_id, updated_by_user_id, previous_quantity,
      new_quantity, previous_price, new_price, previous_status, new_status, update_source, notes
    ) VALUES (?, ?, ?, ?, 0, ?, NULL, ?, 'seed', ?, 'seed', 'Initial DEMO seed data')
  `);
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, pharmacy_id, notification_type, title, message)
    VALUES (?, ?, ?, ?, ?)
  `);

  pharmIds.forEach((pharm, pIdx) => {
    medIds.forEach((medId, mIdx) => {
      if ((pIdx + mIdx) % 4 === 0 && mIdx > 5) return;
      let qty = (mIdx * 9 + pIdx * 7) % 65;
      if ((pIdx === 2 && (mIdx === 3 || mIdx === 7)) || (pIdx === 1 && mIdx === 9)) {
        qty = 0;
      } else if ((pIdx + mIdx) % 5 === 0) {
        qty = 6;
      }
      const status = qty === 0 ? 'out_of_stock' : qty <= 10 ? 'low_stock' : 'available';
      const price = Number((18 + mIdx * 11.5 + pIdx * 3.25).toFixed(2));
      const staleHours = pIdx === 3 && mIdx % 2 === 0 ? 96 : (pIdx + 1) * 4;
      const updatedAt = isoHoursAgo(staleHours);
      const batch = `BATCH-DM-${pIdx + 1}${mIdx + 10}`;

      const invRes = insertInv.run(pharm.id, medId, qty, price, status, batch, updatedAt);
      const invId = Number(invRes.lastInsertRowid);
      insertHist.run(invId, pharm.id, medId, pharm.ownerId, qty, price, status);

      if (status !== 'available') {
        insertNotif.run(
          pharm.ownerId,
          pharm.id,
          status === 'out_of_stock' ? 'out_of_stock' : 'low_stock',
          `${status === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}: ${medsSeed[mIdx].generic_name}`,
          `${medsSeed[mIdx].generic_name} (${medsSeed[mIdx].strength}) at ${pharm.name} has ${qty} units remaining.`,
        );
      }
    });
  });

  const insertSearch = db.prepare(`
    INSERT INTO search_history (user_id, query_text, search_type, results_count)
    VALUES (?, ?, ?, ?)
  `);
  insertSearch.run(custId, 'Paracetamol', 'composition', 4);
  insertSearch.run(custId, 'Amoxicillin + Clavulanic Acid', 'composition', 3);
  insertSearch.run(custId, 'Metformin', 'name', 4);
  insertSearch.run(custId, 'Atorvastatin 10 mg', 'name', 3);
}
