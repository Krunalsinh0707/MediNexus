import React from 'react';
import { Send } from 'lucide-react';

const ChatInput = ({ inputMsg, setInputMsg, onSend, loading, disabled = false }) => {
  const handleSubmit = (e) => {
    e.preventDefault();
    if (disabled || loading) return;
    onSend();
  };

  return (
    <div className="p-3 bg-white border-t border-slate-100">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <input
          type="text"
          value={inputMsg}
          onChange={(e) => setInputMsg(e.target.value)}
          placeholder="Ask HealthBot..."
          aria-label="Ask HealthBot"
          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-bold focus:outline-none focus:border-[#0F9D8A] focus:ring-2 focus:ring-teal-500/10 transition-all"
        />
        <button
          type="submit"
          disabled={disabled || loading || !inputMsg.trim()}
          aria-label="Send message"
          className="p-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-colors shrink-0"
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
};

export default ChatInput;
