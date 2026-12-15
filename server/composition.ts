const SYNONYM_MAP: Record<string, string> = {
  acetaminophen: 'paracetamol',
  albuterol: 'salbutamol',
  glyburide: 'glibenclamide',
  frusemide: 'furosemide',
  amoxycillin: 'amoxicillin',
  clavulanate: 'clavulanic acid',
  clavulanic: 'clavulanic acid',
  'vit d3': 'cholecalciferol',
  'vitamin d3': 'cholecalciferol',
};

export function normalizeIngredientToken(text: string): string {
  let cleaned = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [alias, canonical] of Object.entries(SYNONYM_MAP)) {
    if (cleaned === alias || cleaned.includes(alias)) {
      cleaned = cleaned.replaceAll(alias, canonical);
    }
  }
  return cleaned;
}

export function parseCompositionQuery(query: string): string[] {
  if (!query) return [];
  const parts = query.split(/[+,/&]|\band\b/i);
  const tokens: string[] = [];
  for (const part of parts) {
    const stripped = part.replace(/\b\d+\s*(mg|mcg|g|ml|iu|%)\b/gi, '');
    const norm = normalizeIngredientToken(stripped);
    if (norm.length >= 2) {
      tokens.push(norm);
    }
  }
  return tokens;
}

export interface IngredientRecord {
  id: number;
  ingredient_name: string;
  normalized_name: string;
  strength_value: string;
}

export function scoreCompositionMatch(
  genericName: string,
  normalizedComposition: string,
  ingredients: IngredientRecord[],
  queryTokens: string[],
  rawQuery: string,
): { matched: boolean; score: number; matched_ingredients: string[]; exact_combination: boolean } {
  if (!queryTokens.length && !rawQuery) {
    return { matched: false, score: 0, matched_ingredients: [], exact_combination: false };
  }

  const rawLower = rawQuery.trim().toLowerCase();
  const ingNorms = ingredients.map((i) => i.normalized_name);
  const matchedIngredients: string[] = [];

  for (const token of queryTokens) {
    for (const ing of ingredients) {
      if (token.includes(ing.normalized_name) || ing.normalized_name.includes(token)) {
        if (!matchedIngredients.includes(ing.ingredient_name)) {
          matchedIngredients.push(ing.ingredient_name);
        }
      }
    }
  }

  const exactAll =
    queryTokens.length > 0 &&
    queryTokens.every((tok) => ingNorms.some((norm) => norm.includes(tok) || tok.includes(norm)));
  const genericHit = genericName.toLowerCase().includes(rawLower);
  const compHit = normalizedComposition.toLowerCase().includes(rawLower);

  if (!matchedIngredients.length && !genericHit && !compHit) {
    return { matched: false, score: 0, matched_ingredients: [], exact_combination: false };
  }

  let score = 55;
  if (exactAll && queryTokens.length === ingNorms.length) score = 100;
  else if (exactAll) score = 85;
  else if (matchedIngredients.length > 0) score = 65;

  return {
    matched: true,
    score,
    matched_ingredients: matchedIngredients,
    exact_combination: exactAll && queryTokens.length === ingNorms.length,
  };
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.asin(Math.sqrt(a));
  return Number((6371 * c).toFixed(2));
}
