import { useState, type FormEvent } from 'react';
import { MessageSquare, Send, ShieldAlert, X } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpen: () => void;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
}

const STARTER_PROMPTS = [
  'Which pharmacies currently list Paracetamol 500mg or 650mg?',
  'Explain what Amoxicillin + Clavulanic Acid means in the catalog.',
  'How do I check if stock availability is recently confirmed?',
];

export function AiAssistantDrawer({ open, onClose, onOpen }: AiAssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: 'assistant',
      text: 'Hello! I am the MediFind Catalog Assistant. I can help you understand generic active ingredients, check verified catalog listings, and find participating pharmacies. I cannot diagnose conditions, prescribe medicines, or confirm substitution without a doctor or pharmacist.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;

    const userMsg: ChatMessage = { id: Date.now(), role: 'user', text: clean };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: clean }),
      });
      setMessages((prev) => [...prev, { id: Date.now() + 1, role: 'assistant', text: res.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach MediFind AI Assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-[#172B4D] hover:bg-[#0F1E36] rounded-xl shadow-lg transition-colors cursor-pointer"
      >
        <MessageSquare className="w-4 h-4 text-[#14B8A6]" />
        <span>MediFind Assistant</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[calc(100vw-2.5rem)] max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden max-h-[80vh]">
      <div className="px-4 py-3.5 bg-[#172B4D] text-white flex items-center justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold">MediFind Catalog Assistant</h2>
          <p className="text-[11px] text-slate-300">Powered by Gemini · Catalog & Composition Guide</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close assistant"
          className="p-1 rounded hover:bg-white/10 text-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
        <span>Informational only — never medical advice. Confirm medicine suitability with a pharmacist or doctor.</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
              m.role === 'user'
                ? 'ml-auto bg-[#155EEF] text-white'
                : 'mr-auto bg-white border border-slate-200 text-[#172B4D]'
            }`}
          >
            {m.text}
          </div>
        ))}
        {loading && (
          <div className="mr-auto bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-500">
            Checking catalog records...
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}
      </div>

      {messages.length === 1 && (
        <div className="px-4 py-2 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => sendMessage(prompt)}
              className="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#172B4D] transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about active ingredients or catalog stock..."
          className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="p-2 rounded-lg bg-[#155EEF] text-white hover:bg-[#1149C7] disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
