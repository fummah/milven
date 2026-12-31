import React, { useEffect, useState } from 'react';
import { Button, Input, InputNumber, Modal, Select, Space, Typography, message } from 'antd';
import { api } from '../../lib/api';

const { Text } = Typography;

function normalizeRows(mappings, sections, pageCount) {
	if (Array.isArray(mappings) && mappings.length) {
		return mappings.map((item, index) => ({
			key: item.id || `mapping-${index}`,
			title: item.title || '',
			pageStart: Number(item.pageStart) || 1,
			pageEnd: Number(item.pageEnd || item.pageStart) || 1,
			moduleId: item.moduleId || null,
			topicId: item.topicId || null
		}));
	}
	return (sections || []).filter(item => !item.source?.startsWith('outline')).map((item, index) => ({
		key: `seed-${index}`,
		title: item.title || '',
		pageStart: Number(item.pageStart || item.page || 1),
		pageEnd: Number(item.pageEnd || item.page || item.pageStart || 1),
		moduleId: item.moduleId || null,
		topicId: item.topicId || null
	})).filter(row => row.pageStart >= 1 && row.pageStart <= pageCount && row.pageEnd <= pageCount);
}

export default function SmartReaderMappingModal({
	open,
	apiBase,
	id,
	pageCount,
	sections,
	initialMappings,
	onClose,
	onSaved
}) {
	const [rows, setRows] = useState([]);
	const [modules, setModules] = useState([]);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	useEffect(() => {
		if (!open) return undefined;
		let cancelled = false;
		setLoading(true);
		setError('');
		api.get(`${apiBase}/${encodeURIComponent(id)}/section-mappings`)
			.then(res => {
				if (cancelled) return;
				setModules(res.data?.modules || []);
				setRows(normalizeRows(res.data?.mappings?.length ? res.data.mappings : initialMappings, sections, pageCount));
			})
			.catch(err => {
				if (cancelled) return;
				setError(err?.response?.data?.error || 'Could not load section mappings.');
				setRows(normalizeRows(initialMappings, sections, pageCount));
			})
			.finally(() => { if (!cancelled) setLoading(false); });
		return () => { cancelled = true; };
	}, [open, apiBase, id, pageCount, sections, initialMappings]);

	const updateRow = (key, patch) => setRows(current => current.map(row => (row.key === key ? { ...row, ...patch } : row)));
	const addRow = () => setRows(current => [...current, {
		key: `new-${Date.now()}`,
		title: '',
		pageStart: 1,
		pageEnd: 1,
		moduleId: null,
		topicId: null
	}]);
	const removeRow = key => setRows(current => current.filter(row => row.key !== key));

	const handleSave = async () => {
		const clean = [];
		for (const row of rows) {
			const title = String(row.title || '').trim();
			const pageStart = Number(row.pageStart);
			const pageEnd = Number(row.pageEnd);
			if (!title) {
				setError('Every section mapping needs a title.');
				return;
			}
			if (!Number.isInteger(pageStart) || !Number.isInteger(pageEnd) || pageStart < 1 || pageEnd < pageStart || pageEnd > pageCount) {
				setError(`"${title}" has an invalid page range.`);
				return;
			}
			clean.push({
				title,
				pageStart,
				pageEnd,
				moduleId: row.moduleId || null,
				topicId: row.topicId || null
			});
		}
		setSaving(true);
		setError('');
		try {
			const res = await api.put(`${apiBase}/${encodeURIComponent(id)}/section-mappings`, { mappings: clean });
			message.success('Section mappings saved.');
			onSaved?.(res.data?.mappings || []);
			onClose?.();
		} catch (err) {
			setError(err?.response?.data?.error || 'Could not save section mappings.');
		} finally {
			setSaving(false);
		}
	};

	return (
		<Modal
			open={open}
			title="Edit section mappings"
			onCancel={onClose}
			width={920}
			centered
			footer={[
				<Button key="cancel" onClick={onClose}>Cancel</Button>,
				<Button key="add" onClick={addRow} disabled={saving || loading}>Add section</Button>,
				<Button key="save" type="primary" loading={saving} disabled={loading} onClick={handleSave}>Save mappings</Button>
			]}
		>
			<Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
				Manual mappings override automatically detected headings and academic page maps for student contents and related learning.
			</Text>
			{error && <div role="alert" style={{ color: '#b91c1c', marginBottom: 10 }}>{error}</div>}
			{loading ? <div style={{ padding: 20, color: '#64748b' }}>Loading mappings...</div> : (
				<div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
					{!rows.length && <div style={{ color: '#64748b', padding: '12px 0' }}>No sections yet. Add a section or seed from detected contents.</div>}
					{rows.map(row => {
						const selectedModule = modules.find(item => item.id === row.moduleId);
						const topics = selectedModule?.topics || [];
						return (
							<div key={row.key} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, display: 'grid', gap: 8 }}>
								<div style={{ display: 'grid', gridTemplateColumns: '1fr 92px 92px', gap: 8 }}>
									<Input
										value={row.title}
										onChange={event => updateRow(row.key, { title: event.target.value })}
										placeholder="Section title"
										aria-label="Section title"
									/>
									<InputNumber
										min={1}
										max={pageCount}
										value={row.pageStart}
										onChange={value => updateRow(row.key, { pageStart: Number(value) || 1 })}
										aria-label="Start page"
										style={{ width: '100%' }}
									/>
									<InputNumber
										min={1}
										max={pageCount}
										value={row.pageEnd}
										onChange={value => updateRow(row.key, { pageEnd: Number(value) || 1 })}
										aria-label="End page"
										style={{ width: '100%' }}
									/>
								</div>
								<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
									<Select
										allowClear
										value={row.moduleId || undefined}
										placeholder="Academic module (optional)"
										onChange={value => updateRow(row.key, { moduleId: value || null, topicId: null })}
										options={modules.map(item => ({ value: item.id, label: item.name }))}
									/>
									<Select
										allowClear
										value={row.topicId || undefined}
										placeholder="Topic (optional)"
										disabled={!row.moduleId}
										onChange={value => updateRow(row.key, { topicId: value || null })}
										options={topics.map(item => ({ value: item.id, label: item.name }))}
									/>
									<Button danger onClick={() => removeRow(row.key)}>Remove</Button>
								</div>
							</div>
						);
					})}
				</div>
			)}
			<Space style={{ marginTop: 10 }}>
				<Text type="secondary" style={{ fontSize: 12 }}>{rows.length} section mapping(s)</Text>
			</Space>
		</Modal>
	);
}
