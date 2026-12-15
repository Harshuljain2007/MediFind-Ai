import { GoogleGenAI } from '@google/genai';

const SYSTEM_SAFETY_INSTRUCTION = `
You are MediFind AI Assistant, an informational healthcare catalog guide.
You help users understand medicine catalog entries, active pharmaceutical ingredient (API) terminology,
composition-based searches, participating pharmacy availability timestamps, and platform navigation.

STRICT MEDICAL SAFETY RULES:
1. NEVER diagnose medical conditions or diseases.
2. NEVER prescribe medicines, suggest treatments, or recommend dosages.
3. NEVER advise a user to start, stop, or change any prescribed medication.
4. NEVER independently declare two medicines clinically interchangeable. Only describe verified catalog compositions provided in context, and always state that a qualified pharmacist or doctor must confirm suitability before substitution.
5. NEVER invent pharmacy stock, prices, or availability. Rely strictly on the verified catalog and inventory context supplied to you.
6. If stock data is older than 72 hours, clearly note that availability has not been recently confirmed and advise calling the pharmacy.
Keep answers clear, structured, concise, and strictly grounded in the catalog context.
`.trim();

export async function askMediFindAssistant(message: string, catalogContext: string): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Verified MediFind Catalog & Inventory Context:\n${catalogContext}\n\nUser Question:\n${message}`,
    config: {
      systemInstruction: SYSTEM_SAFETY_INSTRUCTION,
    },
  });

  return response.text || 'No response text was returned by the assistant.';
}
