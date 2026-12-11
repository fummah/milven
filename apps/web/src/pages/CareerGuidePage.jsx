import { useEffect } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { careerGuides, getCareerGuide } from './careers/careerGuides.jsx';

function fallbackCopy(text) {
	const textarea = document.createElement('textarea');
	textarea.value = text;
	textarea.setAttribute('readonly', '');
	textarea.style.position = 'fixed';
	textarea.style.opacity = '0';
	document.body.appendChild(textarea);
	let copied = false;
	try {
		textarea.focus();
		textarea.select();
		textarea.setSelectionRange(0, textarea.value.length);
		copied = document.execCommand('copy');
	} finally {
		document.body.removeChild(textarea);
	}
	if (!copied) throw new Error('Copy command was rejected');
}

async function copyToClipboard(text) {
	try {
		if (navigator.clipboard?.writeText) {
			try {
				await navigator.clipboard.writeText(text);
			} catch {
				fallbackCopy(text);
			}
		} else {
			fallbackCopy(text);
		}
		toast.success('Copied to clipboard');
	} catch {
		toast.error('Could not copy. Please select the text and copy it manually.');
	}
}

function ExampleCard({ block }) {
	return (
		<div className="rounded-xl border border-[#dbeafe] bg-[#f8fbff] p-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#1d4ed8]">{block.title}</p>
				<button
					type="button"
					onClick={() => copyToClipboard(block.text)}
					className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#cbd5e1] bg-white px-3 text-xs font-semibold text-[#102540] transition-colors hover:bg-[#f8fafc]"
				>
					<Copy className="h-3.5 w-3.5" aria-hidden="true" />
					Copy
				</button>
			</div>
			<p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-[#475569]">{block.text}</p>
		</div>
	);
}

function GuideBlock({ block }) {
	if (block.type === 'p') {
		return <p className="text-[16px] leading-7 text-[#475569]">{block.text}</p>;
	}

	if (block.type === 'list') {
		return (
			<section>
				{block.title && (
					<h3 className="mb-3 text-lg font-semibold text-[#102540]">{block.title}</h3>
				)}
				<ul className="space-y-2.5">
					{block.items.map((item, index) => (
						<li key={index} className="flex gap-3 text-[15px] leading-7 text-[#475569]">
							<span className="mt-1 flex h-5 w-5 flex-none items-center justify-center rounded-full border border-[#fde68a] bg-[#fffbeb] text-[#a16207]">
								<Check className="h-3 w-3" aria-hidden="true" />
							</span>
							<span>
								{typeof item === 'string' ? item : (
									<>
										<strong className="font-semibold text-[#102540]">{item.term}:</strong> {item.text}
									</>
								)}
							</span>
						</li>
					))}
				</ul>
			</section>
		);
	}

	if (block.type === 'example') {
		return <ExampleCard block={block} />;
	}

	return null;
}

export default function CareerGuidePage() {
	const { slug } = useParams();
	const navigate = useNavigate();
	const location = useLocation();
	const guide = getCareerGuide(slug);

	useEffect(() => {
		window.scrollTo({ top: 0, behavior: 'auto' });
	}, [slug]);

	useEffect(() => {
		if (guide) document.title = `${guide.title} | Milven Careers`;
		return () => {
			document.title = 'MILVEN FINANCE SCHOOL';
		};
	}, [guide]);

	const goBack = () => {
		if (location.state?.fromCareers) navigate(-1);
		else navigate('/careers');
	};

	if (!guide) {
		return (
			<div className="min-h-screen bg-background pt-1">
				<div className="mx-auto w-full max-w-[1400px] px-4 sm:px-6 lg:px-8">
					<button
						type="button"
						onClick={goBack}
						className="inline-flex h-10 items-center gap-2 rounded-full border border-[#cbd5e1] bg-white px-4 text-sm font-semibold text-[#102540] shadow-sm transition-colors hover:bg-[#f8fafc]"
					>
						<ArrowLeft className="h-4 w-4" aria-hidden="true" />
						Back to Careers
					</button>
					<div className="mx-auto mt-10 max-w-xl rounded-2xl border border-dashed border-[#cbd5e1] bg-white px-6 py-14 text-center">
						<h1 className="font-academic-heading text-3xl text-[#102540]">Career guide not found</h1>
						<p className="mt-2 text-sm text-[#64748b]">This guide may have moved. Browse the career guides to find the right one.</p>
						<Link to="/careers" className="mt-5 inline-flex h-10 items-center justify-center rounded-full bg-[#102540] px-5 text-sm font-semibold text-white hover:bg-[#1b3a5b]">
							View all career guides
						</Link>
					</div>
				</div>
			</div>
		);
	}

	const summary = guide.blocks.find((block) => block.type === 'p')?.text || guide.cardDescription;
	const relatedGuides = careerGuides.filter((item) => item.slug !== guide.slug);

	return (
		<div className="min-h-screen bg-background pt-1">
			<div className="mx-auto w-full max-w-[1400px] px-4 sm:px-6 lg:px-8">
				<button
					type="button"
					onClick={goBack}
					className="inline-flex h-10 items-center gap-2 rounded-full border border-[#cbd5e1] bg-white px-4 text-sm font-semibold text-[#102540] shadow-sm transition-colors hover:bg-[#f8fafc]"
				>
					<ArrowLeft className="h-4 w-4" aria-hidden="true" />
					Back to Careers
				</button>

				<section
					className="relative mt-4 flex min-h-[190px] w-full items-center overflow-hidden rounded-2xl px-6 py-7 md:min-h-[200px] md:px-10 md:py-8"
					style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 55%, #2563eb 100%)' }}
				>
					<div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full border border-[#d4a72c]/25" />
					<div className="relative flex w-full flex-col gap-4 md:flex-row md:items-center">
						<span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-white/10 text-[#f2d27a]">
							<span className="text-2xl">{guide.icon}</span>
						</span>
						<div className="min-w-0">
							<p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#f2d27a]">CAREER DEVELOPMENT</p>
							<h1
								className="font-academic-heading mt-1 leading-tight text-white"
								style={{ fontSize: 'clamp(28px, 3.6vw, 42px)' }}
							>
								{guide.title}
							</h1>
							<p className="mt-1 max-w-2xl text-sm leading-6 text-white/80">{summary}</p>
						</div>
					</div>
				</section>

				<article className="mx-auto mt-8 max-w-[1080px]">
					<h2 className="mb-4 border-b border-[#DCE3EC] pb-3 text-xl font-semibold text-[#102540]">Overview</h2>
					<div className="space-y-5">
						{guide.blocks.map((block, index) => (
							<GuideBlock key={index} block={block} />
						))}
					</div>
				</article>

				<section className="mx-auto mt-12 max-w-[1080px] pb-8">
					<div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#DCE3EC] pb-3">
						<h2 className="font-academic-heading text-2xl text-[#102540]">Explore other career guides</h2>
						<Link to="/careers" className="inline-flex items-center gap-1 text-sm font-semibold text-[#1d4ed8] hover:underline">
							All career guides
							<ArrowRight className="h-4 w-4" aria-hidden="true" />
						</Link>
					</div>
					<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
						{relatedGuides.map((item) => (
							<Link
								key={item.slug}
								to={`/careers/${item.slug}`}
								className="group rounded-xl border border-border bg-white p-4 text-inherit no-underline shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#c7d7ea] hover:shadow-md"
							>
								<div className="flex items-center gap-3">
									<span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-[#dbeafe] bg-[#f4f7fb] text-[#102540]">
										<span className="text-base">{item.icon}</span>
									</span>
									<span className="min-w-0 text-sm font-semibold text-[#102540]">{item.title}</span>
								</div>
								<p className="mt-2 text-xs leading-5 text-[#64748b]">{item.cardDescription}</p>
								<span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#1d4ed8]">
									Read guide
									<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
								</span>
							</Link>
						))}
					</div>
				</section>
			</div>
		</div>
	);
}
