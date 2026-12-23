import React from 'react';
import { useParams } from 'react-router-dom';
import ProtectedPdfViewer from '../../components/viewers/ProtectedPdfViewer.jsx';

export default function ModuleNotePdfViewer() {
	const { id } = useParams();
	return (
		<ProtectedPdfViewer
			id={id}
			apiBase="/api/module-note-pdfs"
			backPathStudent="/student/module-notes"
			backPathAdmin="/admin/module-notes"
			entityKey="book"
			windowTitleSuffix="Milven Notes"
			searchPlaceholder="Search in Milven Notes"
		/>
	);
}
