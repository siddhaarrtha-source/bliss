import { useEffect, useRef, useState } from 'react';
import { MessageCircle, RotateCcw, Send, X } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const STARTER_PROMPTS = [
  'Which products do you currently offer?',
  'How do I track my order?',
  'What is your return & refund policy?',
  'How can I contact Bliss support?',
];

export function WellnessChatbot() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [open, messages, sending]);

  async function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setErrorMsg(null);
    setSending(true);

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await resp.json()) as { reply?: string; error?: string };
      if (!resp.ok || !data.reply) {
        throw new Error(data.error || 'Unable to get a response from the assistant.');
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m-${Date.now()}`,
          role: 'model',
          text: data.reply as string,
        },
      ]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to reach the assistant right now.'
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  function handleReset() {
    setMessages([]);
    setErrorMsg(null);
  }

  return (
    <div className="fixed bottom-16 right-5 z-40 no-print flex flex-col items-end">
      {open && (
        <section
          aria-label="Bliss Wellness Assistant"
          className="mb-3 w-[calc(100vw-2.5rem)] sm:w-[370px] h-[min(520px,calc(100vh-10rem))] bg-white border border-[#D4DBD1] rounded-xl shadow-xl flex flex-col overflow-hidden"
        >
          {/* Chat Header */}
          <div className="bg-[#1A3A2A] text-white px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
            <div>
              <h2 className="font-['Poppins',sans-serif] text-sm font-semibold leading-tight">
                Bliss Assistant
              </h2>
              <p className="text-[11px] text-[#C9DACD] mt-0.5">
                Products, orders &amp; wellness support
              </p>
            </div>

            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Start new conversation"
                  title="New chat"
                  className="p-1.5 text-[#D8E5DA] hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close chat"
                className="p-1.5 text-[#D8E5DA] hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages Viewport */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto bg-[#FAFBF9] p-4 space-y-3.5">
            <div className="bg-white border border-[#E1E5DD] rounded-xl p-3.5 text-xs text-[#39423B] leading-relaxed">
              Welcome to Bliss. Ask me about our Ayurvedic capsules, categories, order tracking,
              delivery, or our Privacy &amp; Product Policy.
            </div>

            {messages.length === 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-medium text-[#556157]">Suggested questions</p>
                <div className="flex flex-col gap-1.5">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="text-left text-xs text-[#1A3A2A] bg-[#F4F7F1] hover:bg-[#E7EFE2] border border-[#DCE4D8] rounded-lg px-3 py-2 transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#1A3A2A] text-white rounded-br-sm'
                      : 'bg-white border border-[#E1E5DD] text-[#161D18] rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="bg-white border border-[#E1E5DD] text-[#556157] rounded-xl rounded-bl-sm px-3.5 py-2.5 text-xs">
                  Typing...
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="bg-[#FDF3F2] border border-[#E7C3BE] text-[#8C2D23] rounded-lg px-3 py-2.5 text-xs">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="bg-white border-t border-[#E1E5DD] p-3 shrink-0"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about products, orders, or policies..."
                maxLength={1000}
                disabled={sending}
                className="flex-1 px-3 py-2 text-xs bg-[#FAFBF9] border border-[#D4DBD1] rounded-lg focus:outline-none focus:border-[#1A3A2A] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message"
                className="inline-flex items-center justify-center p-2.5 text-white bg-[#1A3A2A] rounded-lg hover:bg-[#132B1F] disabled:opacity-45 transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close Bliss Assistant' : 'Open Bliss Assistant'}
        className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1A3A2A] hover:bg-[#132B1F] rounded-xl shadow-lg transition-colors cursor-pointer whitespace-nowrap"
      >
        <MessageCircle className="w-4 h-4" aria-hidden="true" />
        <span>{open ? 'Close Chat' : 'Chat with Bliss'}</span>
      </button>
    </div>
  );
}
