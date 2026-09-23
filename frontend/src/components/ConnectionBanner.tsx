import { Alert } from 'antd';
import { useMetrics } from '../context/MetricsProvider';

export function ConnectionBanner() {
  const { status, lastError } = useMetrics();

  if (status === 'reconnecting') {
    return (
      <Alert
        type="warning"
        message="Reconnecting to server..."
        showIcon
        banner
      />
    );
  }

  if (status === 'disconnected') {
    return (
      <Alert
        type="error"
        message="Disconnected from server. Showing last known data."
        showIcon
        banner
      />
    );
  }

  if (status === 'error') {
    return (
      <Alert
        type="error"
        message={lastError ? `Connection error: ${lastError}` : 'Connection error'}
        showIcon
        banner
      />
    );
  }

  // status === "connected" but a system:error event arrived (a sampling
  // tick failed entirely). Socket is fine; the data source is not.
  if (status === 'connected' && lastError) {
    return (
      <Alert
        type="warning"
        message={`Metrics temporarily unavailable: ${lastError}`}
        showIcon
        banner
      />
    );
  }

  return null;
}
