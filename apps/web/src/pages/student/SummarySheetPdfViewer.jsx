import React from 'react';
import { useParams } from 'react-router-dom';
import ProtectedPdfViewer from '../../components/viewers/ProtectedPdfViewer.jsx';

export default function SummarySheetPdfViewer() {
	const { id } = useParams();
	return (
		<ProtectedPdfViewer
			id={id}
			apiBase="/api/summary-sheets"
			backPathStudent="/student/summary-sheets"
			backPathAdmin="/admin/summary-sheets"
			entityKey="sheet"
			windowTitleSuffix="Milven Summary Sheets"
			searchPlaceholder="Search in this summary sheet"
		/>
	);
}
