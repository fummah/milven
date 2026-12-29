import React from 'react';
import { Tag, Tooltip } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, LoadingOutlined, WarningOutlined } from '@ant-design/icons';
import { getResourceProcessingInfo } from '../../lib/resourceProcessing.js';

export default function ResourceProcessingBadge({ resource, compact = false }) {
  const info = getResourceProcessingInfo(resource);
  const icon = info.tone === 'error'
    ? <CloseCircleOutlined />
    : info.tone === 'success'
      ? <CheckCircleOutlined />
      : info.tone === 'warning'
        ? <WarningOutlined />
        : <LoadingOutlined spin />;
  const color = info.tone === 'error'
    ? 'error'
    : info.tone === 'success'
      ? 'success'
      : info.tone === 'warning'
        ? 'warning'
        : 'processing';
  return (
    <Tooltip title={info.detail || info.label}>
      <Tag color={color} icon={icon} style={{ marginInlineEnd: 0, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
        <span className="resource-processing-badge-label">{info.label}</span>
      </Tag>
    </Tooltip>
  );
}
