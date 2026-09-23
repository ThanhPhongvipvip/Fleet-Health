import { render, screen } from '@testing-library/react';
import { HostCard } from './HostCard';
import { MetricsProvider } from '../context/MetricsProvider';
import { vi, describe, it, expect } from 'vitest';
import * as useSystemSocketModule from '../hooks/useSystemSocket';
import { SystemSocketState } from '../hooks/useSystemSocket';

vi.mock('../hooks/useSystemSocket');

function renderWithState(state: Partial<SystemSocketState>) {
  const mockState: SystemSocketState = {
    status: 'connected',
    latest: {
      timestamp: new Date().toISOString(),
      cpu: { usagePercent: 50, coreCount: 4, perCoreUsagePercent: [] },
      ram: { usagePercent: 60, usedBytes: 1024, totalBytes: 2048 },
      disk: { usagePercent: 70, usedBytes: 500, totalBytes: 1000, mount: '/' },
    },
    history: { cpu: [], ram: [], disk: [] },
    lastError: null,
    ...state,
  };

  vi.spyOn(useSystemSocketModule, 'useSystemSocket').mockReturnValue(mockState);

  return render(
    <MetricsProvider>
      <HostCard />
    </MetricsProvider>
  );
}

describe('HostCard', () => {
  it('renders "Waiting for data..." when no latest data', () => {
    renderWithState({ latest: null });
    expect(screen.getByText('Waiting for data...')).toBeInTheDocument();
  });

  it('renders host info and metrics when data is available', () => {
    renderWithState({});
    expect(screen.getByText('asr')).toBeInTheDocument();
    expect(screen.getByText('192.168.0.102')).toBeInTheDocument();
    expect(screen.getByText('ONLINE')).toBeInTheDocument();
    expect(screen.getByText('CPU Usage')).toBeInTheDocument();
    expect(screen.getByText('Memory Usage')).toBeInTheDocument();
    expect(screen.getByText('Disk Usage')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();
    expect(screen.getByText('70%')).toBeInTheDocument();
  });
});
