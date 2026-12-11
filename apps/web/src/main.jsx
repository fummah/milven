import React from 'react';
import ReactDOM from 'react-dom/client';
import { ConfigProvider, App as AntApp } from 'antd';
import { BrowserRouter } from 'react-router-dom';
import '@ant-design/v5-patch-for-react-19';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import App from './App.jsx';
import 'antd/dist/reset.css';
import './index.css';
import { SettingsProvider, useSettings } from './contexts/SettingsContext.jsx';
import NavProgress from './components/NavProgress.jsx';
import { Toaster } from './components/ui/toaster.jsx';

function ThemedApp() {
  const { settings } = useSettings();
  const brandColor = settings['brand.primaryColor'] || '#102540';
    const fontFamily = '"Inter Variable", Inter, system-ui, sans-serif';
  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: brandColor,
          fontFamily,
          colorBgLayout: '#EEF2F7',
          colorBgContainer: '#FFFFFF',
          colorBorderSecondary: '#E2E8F0',
          colorText: '#0F172A',
          colorTextSecondary: '#475569'
        },
        components: {
          Layout: { bodyBg: '#EEF2F7', headerBg: '#FFFFFF', siderBg: '#FFFFFF' },
          Card: { colorBorderSecondary: '#E2E8F0' }
        }
      }}
    >
      <AntApp>
        <BrowserRouter>
          <NavProgress />
          <App />
          <Toaster />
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


