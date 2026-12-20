import * as React from 'react';
import { Loader2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Skeleton } from './skeleton';

const ApexChart = React.lazy(() => import('react-apexcharts'));

export const MILVEN_CHART_COLORS = ['#1d4ed8', '#d4a72c', '#0ea5e9', '#8b5cf6', '#16a34a', '#ef4444'];

const BASE_OPTIONS = {
	chart: {
		fontFamily: "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
		toolbar: { show: false },
		zoom: { enabled: false },
		animations: { enabled: true, speed: 450 },
		parentHeightOffset: 0
	},
	colors: MILVEN_CHART_COLORS,
	dataLabels: { enabled: false },
	grid: { borderColor: '#eef2f7', strokeDashArray: 4 },
	tooltip: { theme: 'light' },
	legend: { fontFamily: "'Plus Jakarta Sans Variable', sans-serif", fontSize: '12px' },
	stroke: { curve: 'smooth', width: 2.5 }
};

function mergeOptions(base, override) {
	if (!override) return base;
	const output = { ...base };
	for (const key of Object.keys(override)) {
		const value = override[key];
		if (value && typeof value === 'object' && !Array.isArray(value) && base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
			output[key] = mergeOptions(base[key], value);
		} else {
			output[key] = value;
		}
	}
	return output;
}

export function MilvenChart({ type = 'area', series, options, height = 260, className, loading = false, ariaLabel }) {
	const merged = React.useMemo(() => mergeOptions(BASE_OPTIONS, options), [options]);

	if (loading) {
		return <Skeleton className={cn('w-full rounded-xl', className)} style={{ height }} />;
	}

	return (
		<div className={cn('milven-chart relative w-full', className)} style={{ minHeight: height }} aria-label={ariaLabel} role="img">
			<React.Suspense
				fallback={
					<div className="flex h-full items-center justify-center text-muted-foreground" style={{ height }}>
						<Loader2 className="h-5 w-5 animate-spin" />
					</div>
				}
			>
				<ApexChart type={type} series={series} options={merged} height={height} width="100%" />
			</React.Suspense>
		</div>
	);
}

export function Sparkline({ values = [], color = '#1d4ed8', height = 48 }) {
	return (
		<MilvenChart
			type="area"
			height={height}
			series={[{ name: 'Trend', data: values }]}
			options={{
				colors: [color],
				stroke: { width: 2, curve: 'smooth' },
				fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.02, stops: [0, 100] } },
				grid: { show: false, padding: { top: 0, right: 0, bottom: 0, left: 0 } },
				xaxis: { labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
				yaxis: { labels: { show: false } },
				tooltip: { enabled: false },
				chart: { sparkline: { enabled: true } }
			}}
		/>
	);
}
