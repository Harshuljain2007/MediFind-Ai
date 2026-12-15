-- MediFind AI — Normalized MySQL 8.0 Database Schema
-- Project: Smart Generic Medicine Availability Locator

CREATE DATABASE IF NOT EXISTS medifind_ai
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE medifind_ai;

-- 1. Users (Customers, Pharmacy Owners, Administrators)
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone VARCHAR(25) NULL,
  city VARCHAR(100) NULL,
  pin_code VARCHAR(15) NULL,
  role ENUM('customer', 'pharmacy_owner', 'admin') NOT NULL DEFAULT 'customer',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_suspended TINYINT(1) NOT NULL DEFAULT 0,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  share_location_default TINYINT(1) NOT NULL DEFAULT 0,
  save_search_history TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role),
  INDEX idx_users_email (email)
) ENGINE=InnoDB;

-- 2. Pharmacies
CREATE TABLE pharmacies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  owner_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  license_number VARCHAR(80) NOT NULL UNIQUE,
  address_line VARCHAR(255) NOT NULL,
  area VARCHAR(120) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  pin_code VARCHAR(15) NOT NULL,
  latitude DECIMAL(10, 7) NOT NULL,
  longitude DECIMAL(10, 7) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  email VARCHAR(190) NULL,
  operating_hours VARCHAR(180) NOT NULL DEFAULT '08:00 AM - 10:00 PM (Mon-Sun)',
  is_24_hours TINYINT(1) NOT NULL DEFAULT 0,
  verification_status ENUM('pending', 'verified', 'rejected', 'suspended') NOT NULL DEFAULT 'pending',
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pharmacies_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_pharmacies_city_pin (city, pin_code),
  INDEX idx_pharmacies_geo (latitude, longitude),
  INDEX idx_pharmacies_status (verification_status)
) ENGINE=InnoDB;

-- 3. Pharmacy Verification Audit Trail
CREATE TABLE pharmacy_verification (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pharmacy_id INT NOT NULL,
  reviewed_by_admin_id INT NULL,
  status ENUM('pending', 'verified', 'rejected', 'suspended') NOT NULL DEFAULT 'pending',
  license_document_ref VARCHAR(255) NULL,
  review_notes TEXT NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_verification_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  CONSTRAINT fk_verification_admin FOREIGN KEY (reviewed_by_admin_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_verification_pharmacy (pharmacy_id)
) ENGINE=InnoDB;

-- 4. Medicine Categories
CREATE TABLE medicine_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 5. Medicines Catalog
CREATE TABLE medicines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  generic_name VARCHAR(180) NOT NULL,
  brand_examples VARCHAR(255) NULL,
  manufacturer VARCHAR(180) NULL,
  strength VARCHAR(80) NOT NULL,
  dosage_form ENUM('Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Inhaler', 'Drops', 'Ointment', 'Powder') NOT NULL,
  pack_size VARCHAR(60) NOT NULL DEFAULT '10 units',
  normalized_composition VARCHAR(500) NOT NULL,
  description TEXT NULL,
  requires_prescription TINYINT(1) NOT NULL DEFAULT 1,
  storage_instructions VARCHAR(180) NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_medicines_category FOREIGN KEY (category_id) REFERENCES medicine_categories(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_medicine_variant (generic_name, strength, dosage_form),
  INDEX idx_medicines_generic (generic_name),
  INDEX idx_medicines_comp (normalized_composition(255)),
  INDEX idx_medicines_form_strength (dosage_form, strength)
) ENGINE=InnoDB;

-- 6. Normalized Active Pharmaceutical Ingredients (APIs) per Medicine
CREATE TABLE medicine_ingredients (
  id INT AUTO_INCREMENT PRIMARY KEY,
  medicine_id INT NOT NULL,
  ingredient_name VARCHAR(140) NOT NULL,
  normalized_name VARCHAR(140) NOT NULL,
  strength_value VARCHAR(60) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ingredients_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  INDEX idx_ingredients_normalized (normalized_name),
  INDEX idx_ingredients_medicine (medicine_id)
) ENGINE=InnoDB;

-- 7. Pharmacy Inventory
CREATE TABLE pharmacy_inventory (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pharmacy_id INT NOT NULL,
  medicine_id INT NOT NULL,
  quantity INT NOT NULL DEFAULT 0,
  low_stock_threshold INT NOT NULL DEFAULT 10,
  listed_price DECIMAL(10, 2) NOT NULL,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  availability_status ENUM('available', 'low_stock', 'out_of_stock') NOT NULL DEFAULT 'out_of_stock',
  is_manually_unavailable TINYINT(1) NOT NULL DEFAULT 0,
  batch_number VARCHAR(60) NULL,
  expiry_date DATE NULL,
  last_stock_update DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventory_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  CONSTRAINT fk_inventory_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  CONSTRAINT chk_inventory_quantity CHECK (quantity >= 0),
  CONSTRAINT chk_inventory_price CHECK (listed_price >= 0),
  UNIQUE KEY uq_pharmacy_medicine (pharmacy_id, medicine_id),
  INDEX idx_inventory_status (availability_status),
  INDEX idx_inventory_medicine_price (medicine_id, listed_price),
  INDEX idx_inventory_updated (last_stock_update)
) ENGINE=InnoDB;

-- 8. Stock Update History (Immutable Audit Log)
CREATE TABLE stock_update_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  inventory_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  medicine_id INT NOT NULL,
  updated_by_user_id INT NULL,
  previous_quantity INT NOT NULL,
  new_quantity INT NOT NULL,
  previous_price DECIMAL(10, 2) NULL,
  new_price DECIMAL(10, 2) NULL,
  previous_status VARCHAR(30) NOT NULL,
  new_status VARCHAR(30) NOT NULL,
  update_source ENUM('manual', 'csv_import', 'quick_toggle', 'seed') NOT NULL DEFAULT 'manual',
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_history_inventory FOREIGN KEY (inventory_id) REFERENCES pharmacy_inventory(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_history_pharmacy_date (pharmacy_id, created_at)
) ENGINE=InnoDB;

-- 9. User Saved / Favorite Pharmacies
CREATE TABLE user_favorites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  pharmacy_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  UNIQUE KEY uq_user_pharmacy_fav (user_id, pharmacy_id)
) ENGINE=InnoDB;

-- 10. Search History (Privacy-protected; never exposed to pharmacies)
CREATE TABLE search_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  query_text VARCHAR(200) NOT NULL,
  search_type ENUM('name', 'composition', 'ai_assisted', 'location') NOT NULL DEFAULT 'name',
  dosage_form_filter VARCHAR(60) NULL,
  strength_filter VARCHAR(60) NULL,
  results_count INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_search_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_search_query (query_text),
  INDEX idx_search_user_date (user_id, created_at)
) ENGINE=InnoDB;

-- 11. Notifications (Low-Stock Alerts & Verification Notices)
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  pharmacy_id INT NULL,
  notification_type ENUM('low_stock', 'out_of_stock', 'verification', 'system') NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_pharmacy FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  INDEX idx_notifications_user_read (user_id, is_read)
) ENGINE=InnoDB;

-- 12. Admin Activity Logs
CREATE TABLE admin_activity_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  admin_user_id INT NULL,
  action_type VARCHAR(80) NOT NULL,
  target_entity VARCHAR(80) NOT NULL,
  target_id INT NULL,
  summary VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_admin_logs_user FOREIGN KEY (admin_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_admin_logs_date (created_at)
) ENGINE=InnoDB;
