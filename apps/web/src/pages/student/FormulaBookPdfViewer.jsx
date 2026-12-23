import React from 'react';
import { useParams } from 'react-router-dom';
import ProtectedPdfViewer from '../../components/viewers/ProtectedPdfViewer.jsx';

export default function FormulaBookPdfViewer() {
	const { id } = useParams();
	return (
		<ProtectedPdfViewer
			id={id}
			apiBase="/api/formula-books"
			backPathStudent="/student/formula-book"
			backPathAdmin="/admin/formulas"
			entityKey="book"
			windowTitleSuffix="Milven Formula Books"
			searchPlaceholder="Search in Milven Formula Book"
		/>
	);
}
