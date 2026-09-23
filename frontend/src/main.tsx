import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'antd/dist/reset.css';
import { App } from './App';
import { MetricsProvider } from './context/MetricsProvider';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MetricsProvider>
      <App />
    </MetricsProvider>
  </StrictMode>
);
