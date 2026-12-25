import { useState } from "react";
import { api } from "../lib/api";
import { MessageCircle, X, Send, Sparkles } from "lucide-react";

// Floating AI assistant for the customer side — answers questions about the
// business using its live menu, hours, location and reviews (Gemini).
export default function AiChat({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<{ role: "user" | "ai"; text: string }[]>([
    { role: "ai", text: "Hi! Ask me anything — menu, prices, timings, bookings or directions." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text }]);
    setBusy(true);
    try {
      const r = await api("/api/people/ai/chat", {
        method: "POST", body: JSON.stringify({ slug, message: text }),
      });
      setMsgs((m) => [...m, { role: "ai", text: r.reply }]);
    } catch {
      setMsgs((m) => [...m, { role: "ai", text: "Sorry, I'm having trouble right now. Please try again." }]);
    }
    setBusy(false);
  };

  return (
    <>
      {open && (
        <div className="fixed bottom-20 right-3 z-50 flex h-[28rem] w-[calc(100vw-1.5rem)] max-w-sm animate-pop flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 md:bottom-6 md:right-6">
          <div className="flex items-center gap-2 bg-gradient-to-r from-brand-600 to-indigo-600 px-4 py-3 text-white">
            <Sparkles size={16} />
            <p className="flex-1 text-sm font-semibold">BizPilot Assistant</p>
            <button onClick={() => setOpen(false)}><X size={16} /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100"}`}>
                  {m.text}
                </div>
              </div>
            ))}
            {busy && <p className="text-xs text-slate-400">Thinking…</p>}
          </div>
          <div className="flex gap-2 border-t p-2 dark:border-slate-700">
            <input className="input !py-2 text-sm" placeholder="Ask about menu, booking…"
              value={input} onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()} />
            <button className="btn-primary !px-3" onClick={send} disabled={busy}><Send size={16} /></button>
          </div>
        </div>
      )}
      <button onClick={() => setOpen(!open)} title="Ask BizPilot"
        className="fixed bottom-20 right-3 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-fuchsia-600 text-white shadow-lg transition hover:scale-105 md:bottom-6 md:right-6">
        {open ? <X size={20} /> : <MessageCircle size={20} />}
      </button>
    </>
  );
}
