import { Layout, Typography, ConfigProvider, theme, Space, Badge } from 'antd';
import { ConnectionBanner } from './components/ConnectionBanner';
import { HostCard } from './components/HostCard';
import { useMetrics } from './context/MetricsProvider';
import { useEffect, useState } from 'react';

const { Header, Content, Footer } = Layout;
const { Title, Text } = Typography;

export function App() {
  const { status } = useMetrics();
  const [now, setNow] = useState(new Date());

  // Force re-render for time ago text
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const isOnline = status === 'connected';

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#177ddc',
          colorBgBase: '#000000',
          colorBgContainer: '#141414',
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: '#000000' }}>
        <Header
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: 'auto',
            padding: 0,
            background: 'transparent',
            borderBottom: '1px solid #1f1f1f',
          }}
        >
          <div
            style={{
              maxWidth: '1200px',
              width: '100%',
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '20px 24px',
            }}
          >
            <div>
              <Title level={3} style={{ color: '#fff', margin: '0 0 4px 0', fontWeight: 600 }}>
                Fleet Health
              </Title>
              <Text style={{ color: '#8c8c8c', fontSize: '14px' }}>
                Real-time infrastructure monitoring
              </Text>
            </div>
            
            <Space align="center" style={{ background: '#141414', padding: '6px 12px', borderRadius: '16px', border: '1px solid #303030' }}>
              <Badge status={isOnline ? "success" : "default"} />
              <Text style={{ color: '#d9d9d9', fontSize: '13px', fontWeight: 500 }}>
                {isOnline ? '1 Online' : '0 Online'}
              </Text>
            </Space>
          </div>
          
          <div style={{ maxWidth: '1200px', width: '100%', margin: '0 auto', padding: '0 24px' }}>
             <ConnectionBanner />
          </div>
        </Header>
        
        <Content style={{ padding: '32px 24px' }}>
          <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
            <HostCard />
          </div>
        </Content>
        
        <Footer style={{ textAlign: 'center', background: 'transparent', padding: '24px', borderTop: '1px solid #1f1f1f' }}>
          <div style={{ maxWidth: '1200px', margin: '0 auto', display: 'flex', justifyContent: 'space-between' }}>
            <Text style={{ color: '#595959', fontSize: '13px' }}>
              <Badge status="default" text={<span style={{ color: '#595959' }}>v1.0.0</span>} />
            </Text>
            <Text style={{ color: '#595959', fontSize: '13px' }}>
              {now.toLocaleString()}
            </Text>
          </div>
        </Footer>
      </Layout>
    </ConfigProvider>
  );
}
