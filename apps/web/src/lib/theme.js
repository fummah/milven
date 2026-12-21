// Milven design system for Ant Design.
//
// The app uses Ant Design for most screens and shadcn/ui for newer ones.
// This file maps the same tokens defined in src/index.css (:root) onto antd's
// theme API, so both libraries share one look: neutral slate surfaces, hairline
// borders, 8–12px radii, no heavy shadows, Milven navy as the only strong colour.
//
// If you change a colour here, change the matching CSS variable in index.css.

export const tokens = {
	navy: '#102540',
	navyHover: '#1b3557',
	gold: '#c8961e',
	foreground: '#0f172a',
	body: '#334155',
	muted: '#64748b',
	subtle: '#94a3b8',
	border: '#e2e8f0',
	borderSoft: '#eef2f6',
	surface: '#ffffff',
	canvas: '#f8fafc',
	hover: '#f1f5f9',
	success: '#16a34a',
	warning: '#d97706',
	error: '#dc2626',
	info: '#2563eb'
};

const fontFamily = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
export const headingFontFamily = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif';
const focusRing = '0 0 0 3px rgba(16, 37, 64, 0.10)';

// Mirrors the --z-* custom properties in src/index.css. Keep both in sync.
export const zIndexLayers = {
	content: 0,
	sticky: 100,
	stickyPanel: 110,
	sidebar: 200,
	navPopover: 300,
	viewer: 900,
	modalBackdrop: 1000,
	modal: 1100,
	dropdown: 1200,
	popover: 1300,
	tooltip: 1300,
	confirm: 1400,
	toast: 2000,
	progress: 2100,
	examWarning: 2200
};

export function buildAntdTheme(brandColor = tokens.navy) {
	const primary = brandColor || tokens.navy;
	return {
		cssVar: false,
		hashed: true,
		token: {
			colorPrimary: primary,
			colorInfo: tokens.info,
			colorSuccess: tokens.success,
			colorWarning: tokens.warning,
			colorError: tokens.error,
			colorLink: primary,
			colorLinkHover: tokens.navyHover,

			colorText: tokens.foreground,
			colorTextSecondary: tokens.muted,
			colorTextTertiary: tokens.subtle,
			colorTextQuaternary: '#cbd5e1',
			colorTextHeading: tokens.foreground,
			colorTextDescription: tokens.muted,
			colorTextPlaceholder: tokens.subtle,

			colorBgLayout: tokens.canvas,
			colorBgContainer: tokens.surface,
			colorBgElevated: tokens.surface,
			colorBgSpotlight: tokens.foreground,
			colorFillAlter: tokens.canvas,
			colorFillSecondary: tokens.hover,
			colorFillTertiary: tokens.hover,
			colorFillQuaternary: tokens.canvas,
			controlItemBgHover: tokens.hover,
			controlItemBgActive: tokens.hover,
			controlItemBgActiveHover: '#e2e8f0',

			colorBorder: tokens.border,
			colorBorderSecondary: tokens.borderSoft,
			colorSplit: tokens.borderSoft,

			fontFamily,
			fontSize: 14,
			fontSizeSM: 13,
			fontSizeLG: 15,
			fontSizeHeading1: 30,
			fontSizeHeading2: 24,
			fontSizeHeading3: 20,
			fontSizeHeading4: 17,
			fontSizeHeading5: 15,
			fontWeightStrong: 600,
			lineHeight: 1.5,

			borderRadius: 10,
			borderRadiusSM: 8,
			borderRadiusLG: 12,
			borderRadiusXS: 6,
			controlHeight: 38,
			controlHeightSM: 32,
			controlHeightLG: 40,
			controlOutline: 'rgba(16, 37, 64, 0.10)',
			controlOutlineWidth: 3,

			boxShadow: '0 1px 2px rgba(16, 37, 64, 0.06)',
			boxShadowSecondary: '0 16px 40px -16px rgba(15, 23, 42, 0.22)',
			boxShadowTertiary: '0 1px 2px rgba(16, 37, 64, 0.04)',

			motionDurationFast: '0.15s',
			motionDurationMid: '0.18s',
			motionDurationSlow: '0.2s',
			zIndexBase: zIndexLayers.content,
			zIndexPopupBase: zIndexLayers.modalBackdrop,

			wireframe: false
		},
		components: {
			Layout: {
				bodyBg: 'transparent', // the academic canvas is painted on <body> (design-system.css)
				headerBg: tokens.surface,
				siderBg: tokens.surface,
				headerHeight: 64,
				headerPadding: '0 24px'
			},
			Button: {
				fontWeight: 500,
				primaryShadow: '0 1px 2px rgba(16, 37, 64, 0.16)',
				defaultShadow: '0 1px 2px rgba(16, 37, 64, 0.05)',
				dangerShadow: '0 1px 2px rgba(220, 38, 38, 0.14)',
				defaultBg: tokens.surface,
				defaultBorderColor: '#dbe3ee',
				defaultColor: '#334155',
				defaultHoverBg: '#f8fafc',
				defaultHoverColor: tokens.foreground,
				defaultHoverBorderColor: '#cbd5e1',
				defaultActiveBg: '#f1f5f9',
				defaultActiveColor: tokens.foreground,
				defaultActiveBorderColor: '#cbd5e1',
				textHoverBg: '#f1f5f9',
				paddingInline: 14,
				paddingInlineLG: 18,
				contentFontSize: 14,
				contentFontSizeLG: 14,
				borderRadius: 10,
				borderRadiusSM: 9,
				borderRadiusLG: 10
			},
			Card: {
				headerFontSize: 15,
				headerFontSizeSM: 14,
				headerHeight: 52,
				headerHeightSM: 44,
				headerBg: 'transparent',
				paddingLG: 20,
				borderRadiusLG: 14,
				boxShadowTertiary: '0 1px 2px rgba(16, 37, 64, 0.04)',
				extraColor: tokens.muted
			},
			Table: {
				headerBg: tokens.canvas,
				headerColor: tokens.muted,
				headerSplitColor: 'transparent',
				headerBorderRadius: 0,
				rowHoverBg: tokens.canvas,
				rowSelectedBg: '#f1f5f9',
				rowSelectedHoverBg: '#e2e8f0',
				borderColor: tokens.borderSoft,
				cellPaddingBlock: 12,
				cellPaddingInline: 16,
				cellPaddingBlockMD: 10,
				cellPaddingBlockSM: 8,
				cellFontSize: 14,
				footerBg: tokens.surface
			},
			Menu: {
				itemBg: 'transparent',
				subMenuItemBg: 'transparent',
				popupBg: tokens.surface,
				itemColor: '#475569',
				itemHoverColor: tokens.foreground,
				itemHoverBg: tokens.hover,
				itemSelectedColor: tokens.foreground,
				itemSelectedBg: tokens.hover,
				itemActiveBg: '#e2e8f0',
				groupTitleColor: tokens.subtle,
				groupTitleFontSize: 11,
				itemHeight: 36,
				itemMarginInline: 8,
				itemMarginBlock: 2,
				itemBorderRadius: 6,
				subMenuItemBorderRadius: 6,
				itemPaddingInline: 12,
				iconSize: 16,
				collapsedIconSize: 16,
				iconMarginInlineEnd: 10,
				activeBarBorderWidth: 0,
				activeBarWidth: 0,
				fontSize: 14
			},
			Tag: {
				defaultBg: '#f1f5f9',
				defaultColor: '#475569',
				borderRadiusSM: 999,
				fontSizeSM: 12,
				lineHeightSM: 1.8
			},
			Input: { activeBorderColor: primary, activeShadow: focusRing, hoverBorderColor: '#cbd5e1', paddingInline: 12 },
			InputNumber: { activeBorderColor: primary, activeShadow: focusRing, hoverBorderColor: '#cbd5e1' },
			Select: {
				activeBorderColor: primary,
				activeOutlineColor: 'rgba(16, 37, 64, 0.10)',
				hoverBorderColor: '#cbd5e1',
				optionSelectedBg: '#f1f5f9',
				optionSelectedColor: '#102540',
				optionSelectedFontWeight: 500,
				optionActiveBg: '#f8fafc',
				optionHeight: 36
			},
			DatePicker: { activeBorderColor: primary, activeShadow: focusRing, hoverBorderColor: '#cbd5e1' },
			Form: { labelColor: '#334155', labelFontSize: 13, verticalLabelPadding: '0 0 6px', itemMarginBottom: 18 },
			Modal: {
				titleFontSize: 17,
				titleColor: tokens.foreground,
				headerBg: tokens.surface,
				contentBg: tokens.surface,
				footerBg: tokens.surface,
				borderRadiusLG: 16
			},
			Message: { zIndexPopup: zIndexLayers.toast },
			Notification: { zIndexPopup: zIndexLayers.toast },
			Drawer: { footerPaddingBlock: 12, footerPaddingInline: 20 },
			Tabs: {
				itemColor: tokens.muted,
				itemHoverColor: tokens.foreground,
				itemSelectedColor: tokens.foreground,
				itemActiveColor: tokens.foreground,
				inkBarColor: primary,
				titleFontSize: 14,
				horizontalItemPadding: '10px 0',
				horizontalItemGutter: 24,
				cardBg: tokens.canvas
			},
			Segmented: {
				trackBg: tokens.hover,
				itemSelectedBg: tokens.surface,
				itemColor: tokens.muted,
				itemHoverColor: tokens.foreground,
				itemSelectedColor: tokens.foreground
			},
			Pagination: { itemActiveBg: tokens.surface, itemBg: 'transparent' },
			Breadcrumb: { itemColor: tokens.muted, lastItemColor: tokens.foreground, linkColor: tokens.muted, separatorColor: '#cbd5e1', fontSize: 13 },
			Dropdown: { paddingBlock: 6, controlPaddingHorizontal: 10, borderRadiusLG: 12 },
			Tooltip: { colorBgSpotlight: tokens.foreground, borderRadius: 8, fontSize: 12 },
			Alert: { withDescriptionPadding: '14px 16px' },
			Progress: { defaultColor: primary, remainingColor: tokens.hover, circleTextColor: tokens.foreground },
			Switch: { colorPrimary: primary, colorPrimaryHover: tokens.navyHover },
			Checkbox: { colorPrimary: primary, borderRadiusSM: 6 },
			Radio: { colorPrimary: primary, buttonSolidCheckedBg: primary },
			Statistic: { titleFontSize: 13, contentFontSize: 26 },
			Descriptions: { labelBg: tokens.canvas, titleColor: tokens.foreground, labelColor: tokens.muted },
			Empty: { colorTextDescription: tokens.muted },
			Steps: { iconSize: 28, dotSize: 8 },
			Collapse: { headerBg: tokens.canvas, contentBg: tokens.surface, headerPadding: '12px 16px' },
			List: { itemPadding: '12px 0' },
			Avatar: { colorTextPlaceholder: tokens.muted },
			Upload: { colorFillAlter: tokens.canvas },
			Typography: { titleMarginBottom: '0.4em', titleMarginTop: '1em' }
		}
	};
}
