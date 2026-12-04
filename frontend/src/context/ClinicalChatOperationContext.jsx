import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import clinicalChatService from '../services/clinicalChatService';
import { createChatOperationStore } from '../clinicalChat/chatOperationStore';
import { clearPendingOperationMetadata } from '../clinicalChat/chatOperationStorage';
import {
  canCheckOperationStatus,
  DEFAULT_RETRY_AFTER_SECONDS,
  OPERATION_STATUS,
} from '../clinicalChat/chatOperationModel';
import { ClinicalChatOperationContext } from './useClinicalChatOperations';

export function ClinicalChatOperationProvider({ children }) {
  const { user } = useAuth();
  const [store] = useState(() =>
    createChatOperationStore({
      service: clinicalChatService,
    })
  );
  const storeState = useSyncExternalStore(store.subscribe, store.getState);

  const role = (user?.role || '').toLowerCase();
  const isPatientActor = Boolean(
    user?.id != null && (!role || role === 'patient' || role === 'user')
  );
  const accountScopeId = isPatientActor ? String(user.id) : null;

  useEffect(() => {
    if (user != null && !isPatientActor) {
      // Non-patient actor authenticated in this tab: clear any leftover patient metadata.
      clearPendingOperationMetadata();
    }
    store.setAccountScope(accountScopeId);
  }, [store, user, isPatientActor, accountScopeId]);

  const activeOpKey = storeState.activeOperation?.key ?? null;
  const activeOpStatus = storeState.activeOperation?.status ?? null;
  const activeOpNextCheckAt = storeState.activeOperation?.nextCheckAt ?? null;
  const activeOpAutoAttempts = storeState.activeOperation?.autoReconciliationAttempts ?? 0;

  useEffect(() => {
    if (!accountScopeId || activeOpStatus !== OPERATION_STATUS.WAITING_COMPLETION) {
      return undefined;
    }
    const op = store.getState().activeOperation;
    if (
      !op ||
      !canCheckOperationStatus(op, {
        accountScopeId,
        now: op.nextCheckAt ?? Date.now(),
        automatic: true,
      })
    ) {
      return undefined;
    }

    const targetTime = activeOpNextCheckAt ?? Date.now() + DEFAULT_RETRY_AFTER_SECONDS * 1000;
    const delayMs = Math.max(0, targetTime - Date.now());
    const timer = setTimeout(() => {
      store.checkOperationStatus({ automatic: true });
    }, delayMs);

    return () => clearTimeout(timer);
  }, [
    store,
    accountScopeId,
    activeOpKey,
    activeOpStatus,
    activeOpNextCheckAt,
    activeOpAutoAttempts,
  ]);

  const reloadConsultations = useCallback(async () => {
    await store.loadConversations();
    const convId = store.getState().selectedConversationId;
    if (convId) {
      await store.loadConversationMessages(convId);
    }
  }, [store]);

  const value = useMemo(
    () => ({
      ...storeState,
      selectConversation: store.selectConversation,
      loadConversations: store.loadConversations,
      loadConversationMessages: store.loadConversationMessages,
      reloadConsultations,
      deleteConversation: store.deleteConversation,
      startNewConversation: store.startNewConversation,
      sendPatientMessage: store.sendPatientMessage,
      retryOriginalRequest: store.retryOriginalRequest,
      checkOperationStatus: store.checkOperationStatus,
      dismissOperationNotice: store.dismissOperationNotice,
    }),
    [store, storeState, reloadConsultations]
  );

  return (
    <ClinicalChatOperationContext.Provider value={value}>
      {children}
    </ClinicalChatOperationContext.Provider>
  );
}
