import re
from math import radians, cos, sin, asin, sqrt

SYNONYM_MAP = {
    "acetaminophen": "paracetamol",
    "albuterol": "salbutamol",
    "glyburide": "glibenclamide",
    "frusemide": "furosemide",
    "amoxycillin": "amoxicillin",
    "clavulanate": "clavulanic acid",
    "clavulanic": "clavulanic acid",
    "vit d3": "cholecalciferol",
    "vitamin d3": "cholecalciferol",
}


def normalize_ingredient_token(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", text.lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    for alias, canonical in SYNONYM_MAP.items():
        if cleaned == alias or alias in cleaned:
            cleaned = cleaned.replace(alias, canonical)
    return cleaned


def parse_composition_query(query: str) -> list[str]:
    if not query:
        return []
    parts = re.split(r"[+,/&]|and", query, flags=re.IGNORECASE)
    tokens = []
    for part in parts:
        cleaned = re.sub(r"\b\d+\s*(mg|mcg|g|ml|iu|%)\b", "", part, flags=re.IGNORECASE)
        norm = normalize_ingredient_token(cleaned)
        if norm and len(norm) >= 2:
            tokens.append(norm)
    return tokens


def score_medicine_composition_match(medicine, query_tokens: list[str], raw_query: str) -> dict:
    """
    Matches a catalog medicine strictly against normalized active ingredients,
    never assuming equivalence purely from brand name similarity.
    """
    if not query_tokens and not raw_query:
        return {"matched": False, "score": 0, "matched_ingredients": []}

    raw_lower = (raw_query or "").strip().lower()
    ing_norms = [ing.normalized_name for ing in medicine.ingredients]
    matched_ingredients = []

    for token in query_tokens:
        for ing in medicine.ingredients:
            if token in ing.normalized_name or ing.normalized_name in token:
                if ing.ingredient_name not in matched_ingredients:
                    matched_ingredients.append(ing.ingredient_name)

    exact_all_tokens = bool(query_tokens) and all(
        any(tok in norm or norm in tok for norm in ing_norms) for tok in query_tokens
    )
    generic_hit = raw_lower in medicine.generic_name.lower()
    comp_hit = raw_lower in medicine.normalized_composition.lower()

    if not matched_ingredients and not generic_hit and not comp_hit:
        return {"matched": False, "score": 0, "matched_ingredients": []}

    score = 0
    if exact_all_tokens and len(query_tokens) == len(ing_norms):
        score = 100
    elif exact_all_tokens:
        score = 85
    elif matched_ingredients:
        score = 65
    elif generic_hit or comp_hit:
        score = 55

    return {
        "matched": True,
        "score": score,
        "matched_ingredients": matched_ingredients,
        "exact_combination": exact_all_tokens and len(query_tokens) == len(ing_norms),
    }


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lon1, lat1, lon2, lat2 = map(radians, [lon1, lat1, lon2, lat2])
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    a = sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2
    c = 2 * asin(sqrt(a))
    return round(6371 * c, 2)
