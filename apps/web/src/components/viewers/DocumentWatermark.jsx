import React from 'react';

/**
 * Subtle, semi-transparent, student-specific watermark overlay.
 * It is purely decorative and never intercepts pointer/keyboard input.
 */
export function DocumentWatermark({ watermark, compact = false }) {
	const lines = Array.isArray(watermark?.lines) ? watermark.lines.filter(Boolean) : [];
	if (!lines.length) return null;
	const text = lines.join('  •  ');
	const rows = compact ? 4 : 8;
	const cols = compact ? 2 : 4;
	return (
		<div className="document-watermark" aria-hidden="true">
			<div className="document-watermark-grid">
				{Array.from({ length: rows }).map((_, row) => (
					<div className="document-watermark-row" key={row}>
						{Array.from({ length: cols }).map((__, col) => (
							<span key={col}>{text}</span>
						))}
					</div>
				))}
			</div>
		</div>
	);
}

export default DocumentWatermark;
