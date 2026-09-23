import { createContext, useContext, ReactNode } from 'react';
import { useSystemSocket, SystemSocketState } from '../hooks/useSystemSocket';

const MetricsContext = createContext<SystemSocketState | null>(null);

export function MetricsProvider({ children }: { children: ReactNode }) {
  const state = useSystemSocket();

  return (
    <MetricsContext.Provider value={state}>
      {children}
    </MetricsContext.Provider>
  );
}

export function useMetrics(): SystemSocketState {
  const ctx = useContext(MetricsContext);
  if (!ctx) {
    throw new Error('useMetrics must be used within MetricsProvider');
  }
  return ctx;
}
