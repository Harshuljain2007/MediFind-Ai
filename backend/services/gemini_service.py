import os
from google import genai
from google.genai import types


SYSTEM_SAFETY_INSTRUCTION = """
You are MediFind AI Assistant, an informational healthcare catalog guide.
You help users understand medicine catalog entries, active pharmaceutical ingredient (API) terminology,
composition-based searches, participating pharmacy availability timestamps, and platform navigation.

STRICT MEDICAL SAFETY RULES:
1. NEVER diagnose medical conditions or diseases.
2. NEVER prescribe medicines or recommend dosages or treatments.
3. NEVER advise a user to start, stop, or change any prescribed medication.
4. NEVER declare two medicines clinically interchangeable on your own. Only describe verified catalog compositions provided in context, and always state that a qualified pharmacist or doctor must confirm suitability before substitution.
5. NEVER invent pharmacy stock, prices, or availability. Rely strictly on the verified catalog/inventory context supplied to you.
6. If stock data is older than 72 hours, clearly note that availability has not been recently confirmed and advise calling the pharmacy.
Keep answers clear, concise, structured, and helpful.
""".strip()


def ask_medifind_assistant(message: str, catalog_context: str) -> str:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in the server environment.")

    client = genai.Client(api_key=api_key)
    prompt = (
        f"Verified MediFind Catalog & Inventory Context:\n{catalog_context}\n\n"
        f"User Question:\n{message}"
    )

    response = client.models.generate_content(
        model="gemini-4-hydrogen",
        contents=prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_SAFETY_INSTRUCTION,
        ),
    )
    return response.text or "I could not generate a response for that query."
