import {
	ArrowLeftRight,
	Banknote,
	BookOpen,
	BriefcaseBusiness,
	Building,
	Building2,
	Calculator,
	ChartCandlestick,
	ChartNoAxesCombined,
	ChartPie,
	FileChartColumn,
	Landmark,
	Layers,
	LayoutGrid,
	Scale,
	ShieldCheck,
	TrendingUp,
	Wallet
} from 'lucide-react';

const VOLUME_ICONS = {
	'all volumes': LayoutGrid,
	'asset allocation': ChartPie,
	'portfolio construction': Layers,
	'performance measurement': ChartNoAxesCombined,
	'derivatives and risk management': ShieldCheck,
	'ethical and professional standards': Scale,
	'ethics and professional standards': Scale,
	'professional standards': Scale,
	'ethics': Scale,
	'risk management': ShieldCheck,
	'financial reporting and analysis': FileChartColumn,
	'portfolio management': BriefcaseBusiness,
	'portfolio management pathway': BriefcaseBusiness,
	'portfolio management and wealth planning': BriefcaseBusiness,
	'private markets': Building2,
	'private markets pathway': Building2,
	'private wealth': Wallet,
	'private wealth pathway': Wallet,
	'quantitative methods': Calculator,
	'economics': TrendingUp,
	'financial statement analysis': FileChartColumn,
	'corporate issuers': Building,
	'equity investments': ChartCandlestick,
	'fixed income': Banknote,
	'derivatives': ArrowLeftRight,
	'alternative investments': Landmark
};

function normalizeVolumeName(name) {
	return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function resolveAcademicVolumeIcon(name) {
	return VOLUME_ICONS[normalizeVolumeName(name)] || BookOpen;
}

export function AcademicVolumeIcon({ name, className = '' }) {
	const Icon = resolveAcademicVolumeIcon(name);
	return (
		<span className={`learning-sidebar-volume-icon ${className}`.trim()} aria-hidden="true">
			<Icon />
		</span>
	);
}

export function AcademicModuleIcon() {
	return (
		<span className="learning-sidebar-module-icon" aria-hidden="true">
			<BookOpen />
		</span>
	);
}

export function AcademicWholeVolumeIcon() {
	return (
		<span className="learning-sidebar-module-icon" aria-hidden="true">
			<Layers />
		</span>
	);
}
