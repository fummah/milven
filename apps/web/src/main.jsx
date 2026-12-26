import React from 'react';
import ReactDOM from 'react-dom/client';
import { ConfigProvider, App as AntApp, message } from 'antd';
import { BrowserRouter } from 'react-router-dom';
import '@ant-design/v5-patch-for-react-19';
import App from './App.jsx';
import 'antd/dist/reset.css';
import './index.css';
import './styles/design-system.css';
import './styles/student-portal.css';
import './styles/admin-sidebar.css';
import './styles/sidebar-menu.css';
import './styles/ui-modern.css';
import './styles/ui-polish.css';
import './styles/layers.css';
import { SettingsProvider, useSettings } from './contexts/SettingsContext.jsx';
import NavProgress from './components/NavProgress.jsx';
import { Toaster } from './components/ui/toaster.jsx';
import { ExamSecurityProvider } from './contexts/ExamSecurityContext.jsx';
import { buildAntdTheme } from './lib/theme.js';
import { getExamPortalContainer } from './lib/examPortal.js';

// Keep Ant Design notifications visible inside the secure fullscreen exam root.
message.config({ getContainer: () => getExamPortalContainer() });

function ThemedApp() {
  const { settings } = useSettings();
  const theme = React.useMemo(
    () => buildAntdTheme(settings['brand.primaryColor'] || '#102540'),
    [settings]
  );
  return (
    <ConfigProvider theme={theme}>
      <AntApp>
        <BrowserRouter>
          <ExamSecurityProvider>
            <NavProgress />
            <App />
            <Toaster />
          </ExamSecurityProvider>
        </BrowserRouter>
      </AntApp>
    </ConfigProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
	<React.StrictMode>
		<SettingsProvider>
			<ThemedApp />
		</SettingsProvider>
	</React.StrictMode>
);


