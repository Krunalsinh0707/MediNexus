import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, X, Minus, History as HistoryIcon, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useClinicalChatOperations } from '../../context/useClinicalChatOperations';
import {
  isOperationBlockingNewSubmission,
  OPERATION_STATUS,
} from '../../clinicalChat/chatOperationModel';
import ChatWindow from './ChatWindow';
import ChatInput from './ChatInput';
import SuggestedQuestions from './SuggestedQuestions';
import ChatHistoryPanel from './ChatHistoryPanel';
import ChatOperationBanner from './ChatOperationBanner';
import { clinicalWriteError } from '../../pages/clinicalWriteErrors';

const MotionDiv = motion.div;
const MotionButton = motion.button;

const DEFAULT_WELCOME_MESSAGES = [
  {
    id: 'welcome-default',
    sender: 'assistant',
    text: "Hello! I'm HealthBot. How can I help you today?",
    time: 'Just now',
  },
];

const ChatbotDrawer = () => {
  const { user } = useAuth();
  const {
    accountScopeId,
    activeOperation,
    conversations,
    messagesByConversation,
    selectedConversationId,
    loadingMessages,
    selectConversation,
    loadConversations,
    loadConversationMessages,
    reloadConsultations,
    deleteConversation,
    startNewConversation,
    sendPatientMessage,
    retryOriginalRequest,
    checkOperationStatus,
    dismissOperationNotice,
  } = useClinicalChatOperations();

  const [isOpen, setIsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [inputMsg, setInputMsg] = useState('');
  const [historyError, setHistoryError] = useState('');

  const isOperationBlocked = isOperationBlockingNewSubmission(activeOperation);
  const isSending = activeOperation?.status === OPERATION_STATUS.SENDING;

  useEffect(() => {
    if (accountScopeId && isOpen) {
      loadConversations().catch((err) => {
        console.error('Failed to load consultations', err);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountScopeId, isOpen]);

  useEffect(() => {
    if (accountScopeId && isOpen && selectedConversationId) {
      loadConversationMessages(selectedConversationId).catch((err) => {
        console.error('Failed to fetch messages', err);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountScopeId, isOpen, selectedConversationId]);

  const fetchSessionMessages = async (convId) => {
    selectConversation(convId);
    try {
      await loadConversationMessages(convId);
    } catch (err) {
      console.error('Failed to fetch messages', err);
    }
  };

  const handleNewSession = async () => {
    if (isOperationBlocked) return;
    await startNewConversation({ title: 'Health Consultation' });
  };

  const handleDeleteSession = async (convId) => {
    setHistoryError('');
    try {
      await deleteConversation(convId);
    } catch (err) {
      console.error('Failed to delete consultation session', err);
      setHistoryError(clinicalWriteError(err, 'hide'));
    }
  };

  const handleSend = async (customText) => {
    const raw = customText !== undefined ? customText : inputMsg;
    const query = typeof raw === 'string' ? raw.trim() : '';
    if (!query || isOperationBlocked) return;

    if (customText === undefined) {
      setInputMsg('');
    }
    await sendPatientMessage(selectedConversationId, query);
  };

  if (!user) return null;

  const rawMessages = selectedConversationId
    ? messagesByConversation[selectedConversationId] || []
    : [];

  const displayMessages =
    rawMessages.length > 0
      ? rawMessages.map((m) => ({
          id: m.id,
          clientOperationKey: m.clientOperationKey,
          sender: m.sender_type === 'patient' ? 'user' : 'assistant',
          text: m.body,
          time: m.created_at
            ? new Date(m.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })
            : m.isPending
            ? 'Pending...'
            : 'Just now',
          isPending: m.isPending,
          clarification_options: m.clarification_options,
          workflow_state: m.workflow_state,
        }))
      : DEFAULT_WELCOME_MESSAGES;

  const activeConv = conversations.find((c) => c.id === selectedConversationId) || null;
  const isResolved = activeConv?.status === 'RESOLVED';

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end pointer-events-auto">
      {/* FLOATING CHAT PANEL */}
      <AnimatePresence>
        {isOpen && (
          <MotionDiv
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-[420px] h-[580px] max-h-[calc(100vh-120px)] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
          >
            {/* PANEL HEADER */}
            <div className="bg-slate-900 px-4 py-3 text-white flex items-center justify-between z-10 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-[#0F9D8A]">
                  <Bot size={22} />
                </div>
                <div>
                  <h3 className="text-sm font-black tracking-tight text-white">HealthBot</h3>
                  <div className="flex items-center gap-1.5 text-[11px] text-teal-400 font-semibold">
                    <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
                    <span>Hospital Assistant</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowHistory(!showHistory)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
                  title="Chat Sessions"
                  aria-label="Chat Sessions"
                >
                  <HistoryIcon size={18} />
                </button>
                <button
                  type="button"
                  onClick={handleNewSession}
                  disabled={isOperationBlocked}
                  className="p-1.5 text-slate-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors"
                  title="New Consultation"
                  aria-label="New Consultation"
                >
                  <Plus size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
                  title="Minimize"
                  aria-label="Minimize"
                >
                  <Minus size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
                  title="Close"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* SAVED HISTORY DRAWER SLIDE-OVER */}
            {showHistory && (
              <ChatHistoryPanel
                conversations={conversations}
                activeId={selectedConversationId}
                onSelectConv={fetchSessionMessages}
                onNewConv={handleNewSession}
                onDeleteConv={handleDeleteSession}
                error={historyError}
                disabled={isOperationBlocked}
                onClose={() => setShowHistory(false)}
              />
            )}

            {/* CHAT MESSAGES WINDOW */}
            <ChatWindow
              messages={displayMessages}
              loading={loadingMessages || isSending}
              disabled={isOperationBlocked || isResolved}
              onSelectOption={handleSend}
            />

            {/* SHARED OPERATION STATUS & RECONCILIATION BANNER */}
            <ChatOperationBanner
              compact
              operation={activeOperation}
              accountScopeId={accountScopeId}
              currentConversationId={selectedConversationId}
              onCheckStatus={() => checkOperationStatus()}
              onRetryOriginal={() =>
                retryOriginalRequest({ conversationId: selectedConversationId })
              }
              onReloadConsultations={reloadConsultations}
              onDismiss={dismissOperationNotice}
            />

            {/* SUGGESTED QUESTIONS */}
            <SuggestedQuestions
              disabled={isOperationBlocked || isResolved}
              onSelectQuestion={handleSend}
            />

            {/* INPUT FIELD */}
            <ChatInput
              inputMsg={inputMsg}
              setInputMsg={setInputMsg}
              onSend={() => handleSend()}
              loading={isSending}
              disabled={isOperationBlocked || isResolved}
            />
          </MotionDiv>
        )}
      </AnimatePresence>

      {/* FLOATING ROUND HEALTHBOT LAUNCHER BUTTON */}
      <div className="flex flex-col items-center">
        <MotionButton
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? 'Minimize HealthBot' : 'Open HealthBot Assistant'}
          title={isOpen ? 'Minimize HealthBot' : 'Open HealthBot Assistant'}
          className={`w-14 h-14 rounded-full shadow-2xl flex items-center justify-center transition-all border-2 ${
            isOpen
              ? 'bg-slate-900 border-teal-400 text-teal-400 shadow-teal-500/20'
              : 'bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 border-teal-500/50 text-teal-400 hover:border-teal-400 shadow-slate-900/40 hover:shadow-teal-500/30'
          }`}
        >
          <div className="relative flex items-center justify-center">
            <Bot size={26} className="text-[#0F9D8A]" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full animate-ping" />
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full" />
          </div>
        </MotionButton>
        <span className="text-[10px] font-bold text-slate-700 bg-white/95 shadow-sm border border-slate-200/80 px-2 py-0.5 rounded-full mt-1.5 select-none pointer-events-none">
          HealthBot
        </span>
      </div>
    </div>
  );
};

export default ChatbotDrawer;
