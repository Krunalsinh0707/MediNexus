import React, { useEffect, useRef } from 'react';
import ChatMessage from './ChatMessage';
import TypingIndicator from './TypingIndicator';

const ChatWindow = ({ messages, loading, disabled = false, onSelectOption }) => {
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  return (
    <div className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-50/50 custom-scrollbar">
      {messages.map((msg, idx) => (
        <ChatMessage
          key={msg.id ?? msg.clientOperationKey ?? idx}
          msg={msg}
          disabled={disabled}
          onSelectOption={onSelectOption}
        />
      ))}

      {loading && <TypingIndicator />}
      <div ref={messagesEndRef} />
    </div>
  );
};

export default ChatWindow;
