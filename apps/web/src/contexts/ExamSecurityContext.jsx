import React, { createContext, useContext, useMemo, useState } from 'react';

const ExamSecurityContext = createContext({
	secureExamActive: false,
	setSecureExamActive: () => {}
});

export function ExamSecurityProvider({ children }) {
	const [secureExamActive, setSecureExamActive] = useState(false);
	const value = useMemo(() => ({ secureExamActive, setSecureExamActive }), [secureExamActive]);
	return (
		<ExamSecurityContext.Provider value={value}>
			{children}
		</ExamSecurityContext.Provider>
	);
}

export function useExamSecurity() {
	return useContext(ExamSecurityContext);
}
