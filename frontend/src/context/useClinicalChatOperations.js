import { createContext, useContext } from 'react';

export const ClinicalChatOperationContext = createContext(null);

export function useClinicalChatOperations() {
  const ctx = useContext(ClinicalChatOperationContext);
  if (!ctx) {
    throw new Error(
      'useClinicalChatOperations must be used within ClinicalChatOperationProvider'
    );
  }
  return ctx;
}
