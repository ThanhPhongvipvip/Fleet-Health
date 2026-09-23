import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConnectionBanner } from './ConnectionBanner';
import { useMetrics } from '../context/MetricsProvider';
import type { SystemSocketState } from '../hooks/useSystemSocket';

vi.mock('../context/MetricsProvider', () => ({
  useMetrics: vi.fn(),
}));

function mockState(overrides: Partial<SystemSocketState>): SystemSocketState {
  return {
    status: 'connected',
    latest: null,
    history: { cpu: [], ram: [], disk: [] },
    lastError: null,
    ...overrides,
  };
}

describe('ConnectionBanner', () => {
  it('renders nothing when connected with no error', () => {
    vi.mocked(useMetrics).mockReturnValue(mockState({ status: 'connected' }));
    const { container } = render(<ConnectionBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a warning alert while reconnecting', () => {
    vi.mocked(useMetrics).mockReturnValue(mockState({ status: 'reconnecting' }));
    render(<ConnectionBanner />);
    expect(screen.getByText(/Reconnecting/)).toBeInTheDocument();
  });

  it('renders an error alert when disconnected', () => {
    vi.mocked(useMetrics).mockReturnValue(mockState({ status: 'disconnected' }));
    render(<ConnectionBanner />);
    expect(screen.getByText(/Disconnected/)).toBeInTheDocument();
  });

  it('renders an error alert with lastError on connect_error', () => {
    vi.mocked(useMetrics).mockReturnValue(
      mockState({ status: 'error', lastError: 'timeout' })
    );
    render(<ConnectionBanner />);
    expect(screen.getByText(/Connection error: timeout/)).toBeInTheDocument();
  });

  it('renders a non-blocking warning when connected but system:error occurred', () => {
    vi.mocked(useMetrics).mockReturnValue(
      mockState({ status: 'connected', lastError: 'sensor failure' })
    );
    render(<ConnectionBanner />);
    expect(screen.getByText(/Metrics temporarily unavailable/)).toBeInTheDocument();
  });
});
