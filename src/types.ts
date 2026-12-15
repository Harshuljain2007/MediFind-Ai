export type UserRole = 'customer' | 'pharmacy_owner' | 'admin';

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  city: string | null;
  pin_code: string | null;
  role: UserRole;
  is_active: boolean;
  is_suspended: boolean;
  is_demo: boolean;
  share_location_default: boolean;
  save_search_history: boolean;
  created_at: string;
}

export interface Ingredient {
  id: number;
  ingredient_name: string;
  normalized_name: string;
  strength_value: string;
}

export interface Medicine {
  id: number;
  category_id: number;
  category_name: string;
  generic_name: string;
  brand_examples: string | null;
  manufacturer: string | null;
  strength: string;
  dosage_form: string;
  pack_size: string;
  normalized_composition: string;
  description: string | null;
  requires_prescription: boolean;
  storage_instructions: string | null;
  is_demo: boolean;
  ingredients: Ingredient[];
}

export interface Pharmacy {
  id: number;
  owner_id: number;
  name: string;
  license_number: string;
  address_line: string;
  area: string;
  city: string;
  state: string;
  pin_code: string;
  latitude: number;
  longitude: number;
  phone: string;
  email: string | null;
  operating_hours: string;
  is_24_hours: boolean;
  verification_status: 'pending' | 'verified' | 'rejected' | 'suspended';
  is_verified: boolean;
  is_demo: boolean;
  updated_at: string;
  distance_km?: number | null;
  available_medicines_count?: number;
}

export interface MedicineSearchResult {
  inventory_id: number;
  medicine: Medicine;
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
  availability_status: 'available' | 'low_stock' | 'out_of_stock';
  last_stock_update: string;
  is_stale: boolean;
  availability_note: string;
}

export interface InventoryItem {
  id: number;
  medicine_id: number;
  medicine: Medicine;
  quantity: number;
  low_stock_threshold: number;
  listed_price: number;
  currency: string;
  availability_status: 'available' | 'low_stock' | 'out_of_stock';
  is_manually_unavailable: boolean;
  batch_number: string | null;
  last_stock_update: string;
  is_stale: boolean;
}

export interface PlatformStats {
  medicines_catalog: number;
  verified_pharmacies: number;
  total_pharmacies: number;
  active_stock_listings: number;
  recorded_stock_updates: number;
}

export type AppView =
  | { page: 'home' }
  | { page: 'search'; initialQuery?: string; initialMode?: 'all' | 'composition' }
  | { page: 'medicine'; id: number }
  | { page: 'nearby' }
  | { page: 'pharmacy'; id: number }
  | { page: 'profile' }
  | { page: 'pharmacy-dashboard' }
  | { page: 'admin-dashboard' };
