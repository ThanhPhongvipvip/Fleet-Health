import React from 'react';
import { Card, Typography, Row, Col, Progress, Space, Badge } from 'antd';
import { ResponsiveContainer, AreaChart, Area, YAxis } from 'recharts';
import { useMetrics } from '../context/MetricsProvider';
import { formatBytes } from '../lib/format';

const { Text, Title } = Typography;

function getThresholdColor(percent: number): string {
  if (percent > 90) return '#ff4d4f';
  if (percent >= 70) return '#faad14';
  return '#52c41a';
}

interface MetricProps {
  label: string;
  percent: number;
  secondaryInfo?: React.ReactNode;
  history: any[];
}

function MetricBlock({ label, percent, secondaryInfo, history }: MetricProps) {
  const color = getThresholdColor(percent);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '16px', background: '#141414', borderRadius: '8px', border: '1px solid #303030' }}>
      <Text style={{ color: '#8c8c8c', textTransform: 'uppercase', fontSize: '12px', fontWeight: 600, letterSpacing: '0.5px' }}>{label}</Text>
      
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '16px' }}>
        <Progress
          type="circle"
          percent={percent}
          strokeColor={color}
          trailColor="#262626"
          size={72}
          format={(val) => <Text style={{ color: '#fff', fontSize: '18px', fontWeight: 500 }}>{val}%</Text>}
        />
        <div style={{ flex: 1, height: '60px', marginLeft: '16px' }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}>
              <defs>
                <linearGradient id={`color-${label}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={color} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey="value"
                stroke={color}
                fillOpacity={1}
                fill={`url(#color-${label})`}
                isAnimationActive={false}
                strokeWidth={2}
              />
              <YAxis domain={[0, 100]} hide />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
      
      <div style={{ marginTop: '16px', color: '#8c8c8c', fontSize: '13px' }}>
        {secondaryInfo || <Text style={{ color: '#8c8c8c' }}>&nbsp;</Text>}
      </div>
    </div>
  );
}

export function HostCard() {
  const { latest, history, status } = useMetrics();

  const isOnline = status === 'connected';
  const statusColor = isOnline ? '#52c41a' : (status === 'error' || status === 'disconnected' ? '#ff4d4f' : '#faad14');
  const statusText = isOnline ? 'ONLINE' : status.toUpperCase();

  const lastUpdated = latest?.timestamp ? new Date(latest.timestamp) : new Date();
  
  // Calculate relative time (just for display in this render)
  const secondsAgo = Math.floor((new Date().getTime() - lastUpdated.getTime()) / 1000);
  const timeText = secondsAgo < 2 ? '0s ago' : `${secondsAgo}s ago`;

  return (
    <Card 
      variant="borderless" 
      style={{ 
        background: '#1f1f1f', 
        borderRadius: '12px',
        border: '1px solid #303030',
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
      }}
      styles={{ body: { padding: '24px' } }}
    >
      <Row justify="space-between" align="middle" style={{ marginBottom: '24px' }}>
        <Col>
          <Space size="middle" align="center">
            <Badge color={statusColor} />
            <div>
              <Title level={4} style={{ margin: 0, color: '#fff', fontWeight: 600 }}>asr</Title>
              <Text style={{ color: '#8c8c8c', fontSize: '13px' }}>192.168.0.102</Text>
            </div>
          </Space>
        </Col>
        <Col style={{ textAlign: 'right' }}>
          <div style={{ color: statusColor, fontSize: '12px', fontWeight: 600, letterSpacing: '0.5px' }}>{statusText}</div>
          <Text style={{ color: '#8c8c8c', fontSize: '13px' }}>Updated {timeText}</Text>
        </Col>
      </Row>

      {latest ? (
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <MetricBlock
              label="CPU Usage"
              percent={latest.cpu.usagePercent}
              secondaryInfo={latest.cpu.coreCount ? `${latest.cpu.coreCount} Cores` : ''}
              history={history.cpu}
            />
          </Col>
          <Col xs={24} md={8}>
            <MetricBlock
              label="Memory Usage"
              percent={latest.ram.usagePercent}
              secondaryInfo={`${formatBytes(latest.ram.usedBytes)} / ${formatBytes(latest.ram.totalBytes)}`}
              history={history.ram}
            />
          </Col>
          <Col xs={24} md={8}>
            <MetricBlock
              label="Disk Usage"
              percent={latest.disk.usagePercent}
              secondaryInfo={`${formatBytes(latest.disk.usedBytes)} / ${formatBytes(latest.disk.totalBytes)}`}
              history={history.disk}
            />
          </Col>
        </Row>
      ) : (
        <div style={{ height: '180px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#8c8c8c' }}>Waiting for data...</Text>
        </div>
      )}
    </Card>
  );
}
