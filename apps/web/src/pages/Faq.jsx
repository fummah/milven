import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
	BookOpen,
	CreditCard,
	FileText,
	GraduationCap,
	Headset,
	HelpCircle,
	Mail,
	Minus,
	Plus,
	Search,
	SearchX,
	Wrench,
	X
} from 'lucide-react';
import { api } from '../lib/api';
import { useSettings } from '../contexts/SettingsContext.jsx';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const DOCUMENT_FAQS = [
	{
		question: "What is the Milven Consulting CFA Student System?",
		answer: "It is an online study resource for CFA Program candidates at Levels I, II and III. It brings together study materials and practice resources in one place to help you prepare for your selected level."
	},
	{
		question: "Who can use the system?",
		answer: "CFA candidates studying at Level I, Level II or Level III can use the system. Select the level that matches your current CFA exam registration."
	},
	{
		question: "What resources are available?",
		answer: "Depending on your level and subscription, the system may include curriculum volumes, practice questions, slides, mock exams, formula books and summary notes. The available resources are organized by CFA level and subject."
	},
	{
		question: "Does the system cover all three CFA levels?",
		answer: "Yes. The system offers resources for Levels I, II and III. You need to use the materials for the level you are preparing for."
	},
	{
		question: "Is the system a replacement for the CFA Institute curriculum?",
		answer: "The system is a study-support platform. Check the current CFA Institute curriculum and your official candidate resources for the complete, authoritative exam information and learning outcomes."
	},
	{
		question: "Does Milven Consulting guarantee that I will pass?",
		answer: "No. The system provides study and practice resources, but exam results depend on many factors, including your preparation, understanding and performance on exam day. No study resource can guarantee a pass."
	},
	{
		question: "How do I know which level's materials to use?",
		answer: "Use the level for which you are currently registered to sit the exam. If you are unsure, check your CFA Institute account or exam confirmation before selecting materials."
	},
	{
		question: "How are the materials organized?",
		answer: "Resources are arranged by level and, where applicable, by subject or topic. Open the section for your level and follow the available topic or resource labels."
	},
	{
		question: "What are the volumes?",
		answer: "Volumes are the main subject-based study materials available in the system. Use them to study the topics included in your level's curriculum."
	},
	{
		question: "What are the summary notes for?",
		answer: "Summary notes condense key ideas for revision. They work best after you have studied the relevant topic in more detail; they should not be treated as a substitute for understanding the material."
	},
	{
		question: "What are the slides for?",
		answer: "Slides present selected concepts in a structured, visual format. Use them to review or reinforce topics alongside your other study materials."
	},
	{
		question: "What is the formula book?",
		answer: "The formula book gathers key formulas relevant to your level. Use it to revise formulas and practise applying them. Make sure you understand what each variable represents and when a formula applies."
	},
	{
		question: "How should I use the practice questions?",
		answer: "Attempt questions after studying the related topic. Review your answers, identify why any mistakes occurred, and revisit the relevant material before trying similar questions again."
	},
	{
		question: "How should I use the mock exams?",
		answer: "Use a mock exam to practise applying your knowledge across topics and to assess your readiness. If possible, attempt it under timed conditions, then review both correct and incorrect answers."
	},
	{
		question: "Should I start with questions or study notes?",
		answer: "A useful approach is to study the topic first, then answer related questions, review mistakes and revisit difficult areas. You can also use questions diagnostically to find topics that need more attention."
	},
	{
		question: "Do the materials follow the current CFA curriculum?",
		answer: "Materials should be matched to the exam year or curriculum stated for them. Before studying, check the material's level and applicable exam year. If that information is missing or unclear, contact Milven support using the approved contact details."
	},
	{
		question: "Can I use materials for a different CFA level?",
		answer: "Use the materials intended for your registered level. Topics and learning expectations differ between levels, so materials from another level may not match your preparation needs."
	},
	{
		question: "How do I access the system?",
		answer: "Go to https://dev.milven.zbsburial.com and sign in using the account details provided when your access was arranged. If this is your first login, follow the activation instructions sent to you."
	},
	{
		question: "I have not received my login details. What should I do?",
		answer: "Check your email inbox, spam and junk folders for a message from Milven. If you still cannot find your login details, contact Support and include the name and email address used when registering."
	},
	{
		question: "I forgot my password. How do I reset it?",
		answer: "Select Forgot password on the sign-in page and follow the instructions sent to your registered email address. If no reset email arrives, check your spam folder and confirm that you entered the correct email address."
	},
	{
		question: "My password reset link is not working. What can I do?",
		answer: "Request a new reset link and use the most recent email. If the link has expired or the problem continues, contact Support and describe the error."
	},
	{
		question: "Can I use the system on my phone or tablet?",
		answer: "The system can be accessed on any machine as long as you have an internet connection. For the best experience, use an up-to-date browser and a reliable internet connection."
	},
	{
		question: "Can I use the system on more than one device?",
		answer: "If you change devices and cannot sign in, log out of the previous session and try again. Contact support if the issue continues."
	},
	{
		question: "Can I share my account with another student?",
		answer: "Accounts are intended for the registered user. Do not share your login details unless Milven has expressly permitted it under its access terms."
	},
	{
		question: "A page or resource is not loading. What should I do?",
		answer: "Refresh the page, check your internet connection and try again using an up-to-date browser. If the problem persists, try another browser or device and contact support with the page name, time of the issue and a screenshot if possible."
	},
	{
		question: "I can sign in, but I cannot see my materials. What should I do?",
		answer: "Check that you are signed into the correct account and have selected the correct CFA level. If the materials are still missing, contact Support and state your registered email, level and the resources you cannot see."
	},
	{
		question: "A file will not open or download. How can I fix this?",
		answer: "Check your internet connection, refresh the page and try again. Make sure your device has an app that can open the file type. If the problem continues, send support the resource name and any error message displayed."
	},
	{
		question: "The system is slow or keeps signing me out. What can I try?",
		answer: "Check your internet connection, close unused browser tabs, clear your browser cache or try another supported browser. If the issue continues across devices or networks, contact support with details of what happened."
	},
	{
		question: "How do I report an error in a question or answer?",
		answer: "Send the question's level, subject or topic, question number or page, and a short description of the issue to Support. Include a screenshot if possible. Do not post confidential account details in a public channel."
	},
	{
		question: "How do I subscribe or purchase access?",
		answer: "Follow the purchase instructions on https://dev.milven.zbsburial.com. Before paying, check that you have selected the correct CFA level and reviewed the current price and access terms."
	},
	{
		question: "How much does access cost?",
		answer: "Current prices are listed at https://dev.milven.zbsburial.com. Prices may vary by level, package or promotion. Confirm the price and what it includes before making payment."
	},
	{
		question: "What payment methods are accepted?",
		answer: "Use only the official payment details published by Milven. If you are unsure whether a payment request is genuine, verify it with Support."
	},
	{
		question: "When will my access be activated after payment?",
		answer: "Access is activated within 24 hours after payment has been verified. If you have paid and cannot access the system after that period, send proof of payment and your registered email to Support."
	},
	{
		question: "How long does access last?",
		answer: "Check the package details before purchase so you know when your access begins and ends."
	},
	{
		question: "Can I upgrade or change my CFA level after purchasing?",
		answer: "Contact Support before making another payment so the team can confirm the available options and any price adjustment."
	},
	{
		question: "Can I cancel my purchase or request a refund?",
		answer: "Review this policy before purchasing. To make a request, contact Support with your account email, purchase date and reason."
	},
	{
		question: "I paid, but I have not received access. What should I do?",
		answer: "First, allow the stated activation period for payment verification. If access is still unavailable, send Support your registered email, level, payment date and proof of payment. Do not send your password or PIN."
	},
	{
		question: "Can I download or print the materials?",
		answer: "Follow the usage terms shown in the system. Do not redistribute or sell Milven materials."
	},
	{
		question: "Can I copy, share or resell the materials?",
		answer: "No. Materials are provided for personal study use unless Milven's terms explicitly state otherwise. Copying, sharing or reselling resources without permission may violate the system's terms and the rights of their owners."
	},
	{
		question: "How should I plan my study using the system?",
		answer: "Create a regular study schedule based on your exam date and available study time. Work through topics in manageable blocks, practise questions regularly, keep track of weak areas and leave time for revision and mock exams."
	},
	{
		question: "How often should I practise questions?",
		answer: "Practise questions consistently throughout your preparation. Use them to check understanding after studying a topic and revisit difficult questions after reviewing the underlying concepts."
	},
	{
		question: "What should I do if I score poorly on a mock exam?",
		answer: "Use the result to identify topics that need more work. Review your mistakes, return to the relevant material, practise those areas and take another mock when you are ready. One mock result alone does not determine your exam outcome."
	},
	{
		question: "Does the system include official CFA exam questions?",
		answer: "The question bank contains Milven-created questions."
	},
	{
		question: "Does the system register me for the CFA exam?",
		answer: "No. Students are responsible for registering with CFA Institute and meeting its exam requirements. Check your CFA Institute account for registration deadlines, fees and exam information."
	},
	{
		question: "Can Milven advise me on exam registration or exam-day rules?",
		answer: "The system provides study resources. For current registration requirements, exam policies and exam-day instructions, consult CFA Institute directly through its official website and your candidate account."
	},
	{
		question: "What information should I include when contacting support?",
		answer: "Include your name, registered email address, CFA level, a clear description of the issue and any relevant screenshot or payment reference. Never send your password, PIN or full card details."
	},
	{
		question: "How long does support take to respond?",
		answer: "Milven aims to respond within an hour, during working hours of 8 am–5 pm. Include complete information in your first message to help the team resolve your issue more quickly."
	}
];

const CATEGORY_FILTERS = [
	{ value: 'all', label: 'All Questions' },
	{ value: 'General', label: 'General' },
	{ value: 'CFA Courses', label: 'CFA Courses' },
	{ value: 'Study Materials', label: 'Study Materials' },
	{ value: 'Exams & Practice', label: 'Exams & Practice' },
	{ value: 'Subscriptions & Payments', label: 'Subscriptions & Payments' },
	{ value: 'Technical Support', label: 'Technical Support' }
];

const CATEGORY_META = {
	General: { icon: HelpCircle, tone: 'border-[#fef3c7] bg-[#fffbeb] text-[#a16207]' },
	'CFA Courses': { icon: GraduationCap, tone: 'border-[#dbeafe] bg-[#eff6ff] text-[#1d4ed8]' },
	'Study Materials': { icon: BookOpen, tone: 'border-[#ede9fe] bg-[#f5f3ff] text-[#7c3aed]' },
	'Exams & Practice': { icon: FileText, tone: 'border-[#ffedd5] bg-[#fff7ed] text-[#c2410c]' },
	'Subscriptions & Payments': { icon: CreditCard, tone: 'border-[#dcfce7] bg-[#f0fdf4] text-[#15803d]' },
	'Technical Support': { icon: Wrench, tone: 'border-[#e2e8f0] bg-[#f8fafc] text-[#475569]' }
};

const CATEGORY_OVERRIDES = {
	"What is the Milven Consulting CFA Student System?": "General",
	"Who can use the system?": "General",
	"What resources are available?": "General",
	"Does the system cover all three CFA levels?": "General",
	"Is the system a replacement for the CFA Institute curriculum?": "General",
	"Does Milven Consulting guarantee that I will pass?": "General",
	"How do I know which level's materials to use?": "CFA Courses",
	"How are the materials organized?": "Study Materials",
	"What are the volumes?": "Study Materials",
	"What are the summary notes for?": "Study Materials",
	"What are the slides for?": "Study Materials",
	"What is the formula book?": "Study Materials",
	"How should I use the practice questions?": "Exams & Practice",
	"How should I use the mock exams?": "Exams & Practice",
	"Should I start with questions or study notes?": "Exams & Practice",
	"Do the materials follow the current CFA curriculum?": "CFA Courses",
	"Can I use materials for a different CFA level?": "CFA Courses",
	"How do I access the system?": "Technical Support",
	"I have not received my login details. What should I do?": "Technical Support",
	"I forgot my password. How do I reset it?": "Technical Support",
	"My password reset link is not working. What can I do?": "Technical Support",
	"Can I use the system on my phone or tablet?": "Technical Support",
	"Can I use the system on more than one device?": "Technical Support",
	"Can I share my account with another student?": "Technical Support",
	"A page or resource is not loading. What should I do?": "Technical Support",
	"I can sign in, but I cannot see my materials. What should I do?": "Technical Support",
	"A file will not open or download. How can I fix this?": "Technical Support",
	"The system is slow or keeps signing me out. What can I try?": "Technical Support",
	"How do I report an error in a question or answer?": "Exams & Practice",
	"How do I subscribe or purchase access?": "Subscriptions & Payments",
	"How much does access cost?": "Subscriptions & Payments",
	"What payment methods are accepted?": "Subscriptions & Payments",
	"When will my access be activated after payment?": "Subscriptions & Payments",
	"How long does access last?": "Subscriptions & Payments",
	"Can I upgrade or change my CFA level after purchasing?": "Subscriptions & Payments",
	"Can I cancel my purchase or request a refund?": "Subscriptions & Payments",
	"I paid, but I have not received access. What should I do?": "Subscriptions & Payments",
	"Can I download or print the materials?": "Study Materials",
	"Can I copy, share or resell the materials?": "Study Materials",
	"How should I plan my study using the system?": "General",
	"How often should I practise questions?": "Exams & Practice",
	"What should I do if I score poorly on a mock exam?": "Exams & Practice",
	"Does the system include official CFA exam questions?": "Exams & Practice",
	"Does the system register me for the CFA exam?": "CFA Courses",
	"Can Milven advise me on exam registration or exam-day rules?": "CFA Courses",
	"What information should I include when contacting support?": "Technical Support",
	"How long does support take to respond?": "Technical Support"
};

const CATEGORY_KEYWORDS = [
	{ category: 'Subscriptions & Payments', keywords: ['subscribe', 'purchase', 'payment', 'cost', 'refund', 'activation', 'access last', 'upgrade'] },
	{ category: 'Technical Support', keywords: ['login', 'password', 'access the system', 'phone or tablet', 'device', 'not loading', 'cannot see my materials', 'file will not open', 'slow', 'signing me out', 'contacting support', 'support take'] },
	{ category: 'Exams & Practice', keywords: ['practice questions', 'mock exam', 'official cfa exam questions', 'report an error in a question'] },
	{ category: 'Study Materials', keywords: ['volumes', 'summary notes', 'slides', 'formula book', 'download or print', 'copy, share or resell', 'materials organized'] },
	{ category: 'CFA Courses', keywords: ['which level', 'different cfa level', 'current cfa curriculum', 'register me for the cfa exam', 'exam registration', 'exam-day rules'] }
];

function categorizeFaq(item) {
	const question = String(item?.question || '').trim();
	if (CATEGORY_OVERRIDES[question]) return CATEGORY_OVERRIDES[question];
	const text = `${question} ${item?.answer || ''}`.toLowerCase();
	const match = CATEGORY_KEYWORDS.find((rule) => rule.keywords.some((keyword) => text.includes(keyword)));
	return match?.category || 'General';
}

function mergeFaqs(documentFaqs, apiFaqs) {
	const seen = new Set();
	return [...documentFaqs, ...apiFaqs].reduce((items, item) => {
		const question = String(item?.question || '').trim();
		if (!question) return items;
		const key = question.toLowerCase().replace(/\s+/g, ' ');
		if (seen.has(key)) return items;
		seen.add(key);
		items.push({
			question,
			answer: String(item?.answer || ''),
			category: item?.category || categorizeFaq(item)
		});
		return items;
	}, []);
}

function escapeRegExp(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlightText(text, tokens) {
	if (!tokens.length) return text;
	const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
	return text.split(pattern).map((part, index) => {
		const isMatch = tokens.some((token) => token.toLowerCase() === part.toLowerCase());
		return isMatch ? (
			<mark key={index} className="rounded-[3px] bg-[#fef3c7] px-0.5 text-[#102540]">{part}</mark>
		) : part;
	});
}

function FaqItem({ item, tokens, open, onOpenChange }) {
	const meta = CATEGORY_META[item.category] || CATEGORY_META.General;
	const Icon = meta.icon;

	return (
		<Collapsible open={open} onOpenChange={onOpenChange}>
			<div
				className={cn(
					'faq-item rounded-xl border bg-white transition-all duration-200',
					open ? 'border-[#c7d7ea] shadow-sm' : 'border-border hover:border-[#c7d7ea] hover:shadow-sm'
				)}
			>
				<CollapsibleTrigger asChild>
					<button type="button" className="flex w-full items-start gap-3 px-4 py-4 text-left sm:gap-3.5 sm:px-5">
						<span className={cn('mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-lg border', meta.tone)}>
							<Icon className="h-4 w-4" aria-hidden="true" />
						</span>
						<span className="min-w-0 flex-1">
							<span className="block text-[15px] font-semibold leading-snug text-[#102540] sm:text-[16px] md:text-[17px]">
								{highlightText(item.question, tokens)}
							</span>
							<span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#94a3b8]">
								{item.category}
							</span>
						</span>
						<span
							className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full border border-border bg-[#f8fafc] text-[#102540]"
							aria-hidden="true"
						>
							{open ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
						</span>
					</button>
				</CollapsibleTrigger>
				<CollapsibleContent forceMount asChild>
					<div
						className={cn('grid transition-all duration-200 ease-out', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}
						aria-hidden={!open}
					>
						<div className="overflow-hidden">
							<div className="border-t border-[#eef2f7] px-4 pb-5 pt-4 sm:px-5 sm:pl-[4.4rem]">
								<p className="max-w-[1000px] text-[15px] leading-[1.7] text-[#475569] md:text-[16px]">
									{highlightText(item.answer, tokens)}
								</p>
							</div>
						</div>
					</div>
				</CollapsibleContent>
			</div>
		</Collapsible>
	);
}

export function Faq() {
	const [faq, setFaq] = useState([]);
	const [loading, setLoading] = useState(true);
	const [searchQuery, setSearchQuery] = useState('');
	const [activeCategory, setActiveCategory] = useState('all');
	const [openItems, setOpenItems] = useState([]);
	const { settings } = useSettings();
	const supportEmail = settings?.['system.supportEmail'] || 'support@milven.finance';

	useEffect(() => {
		api.get('/api/settings/faq')
			.then((res) => setFaq(mergeFaqs(DOCUMENT_FAQS, Array.isArray(res.data?.faq) ? res.data.faq : [])))
			.catch(() => setFaq(mergeFaqs(DOCUMENT_FAQS, [])))
			.finally(() => setLoading(false));
	}, []);

	useEffect(() => {
		setOpenItems([]);
	}, [searchQuery, activeCategory]);

	const queryTokens = useMemo(
		() => searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean),
		[searchQuery]
	);

	const searchFiltered = useMemo(() => {
		if (!queryTokens.length) return faq;
		return faq.filter((item) => {
			const text = `${item.question} ${item.answer}`.toLowerCase();
			return queryTokens.every((token) => text.includes(token));
		});
	}, [faq, queryTokens]);

	const categoryCounts = useMemo(() => {
		const counts = { all: searchFiltered.length };
		for (const filter of CATEGORY_FILTERS) {
			if (filter.value === 'all') continue;
			counts[filter.value] = searchFiltered.filter((item) => item.category === filter.value).length;
		}
		return counts;
	}, [searchFiltered]);

	const filteredFaqs = useMemo(
		() => (activeCategory === 'all' ? searchFiltered : searchFiltered.filter((item) => item.category === activeCategory)),
		[searchFiltered, activeCategory]
	);

	const clearFilters = () => {
		setSearchQuery('');
		setActiveCategory('all');
	};

	const toggleItem = (question) => {
		setOpenItems((previous) => (
			previous.includes(question)
				? previous.filter((item) => item !== question)
				: [...previous, question]
		));
	};

	return (
		<div className="min-h-screen bg-background">
			<section
				className="relative overflow-hidden rounded-b-3xl px-4 pb-12 pt-7 text-center md:pb-14 md:pt-8"
				style={{
					background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 50%, #2563eb 100%)',
					color: '#fff'
				}}
			>
				<div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-[#d4a72c]/20" />
				<div className="pointer-events-none absolute -left-16 bottom-0 h-48 w-48 rounded-full bg-[#d4a72c]/10 blur-3xl" />
				<motion.div
					initial={{ opacity: 0, y: 10 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.4 }}
					className="relative mx-auto max-w-4xl"
				>
					<p className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-[#f2d27a]">
						<BookOpen className="h-4 w-4" aria-hidden="true" />
						MILVEN HELP CENTRE
					</p>
					<h1
						className="font-academic-heading mt-2 leading-tight text-white"
						style={{ fontSize: 'clamp(24px, 4.2vw, 42px)' }}
					>
						How can we help you?
					</h1>
					<p className="mx-auto mt-2 max-w-2xl text-[14px] leading-6 text-white/80 sm:text-[15px]">
						Find answers to frequently asked questions about your CFA® preparation.
					</p>
					<div className="relative mx-auto mt-4 w-full max-w-2xl">
						<Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#64748b]" aria-hidden="true" />
						<Input
							type="text"
							value={searchQuery}
							onChange={(event) => setSearchQuery(event.target.value)}
							placeholder="Search frequently asked questions..."
							aria-label="Search frequently asked questions"
							autoComplete="off"
							className="h-12 rounded-xl border-0 bg-white pl-12 pr-12 text-[15px] text-[#102540] shadow-[0_12px_30px_-18px_rgba(16,37,64,0.65)] placeholder:text-[#94a3b8] focus-visible:ring-2 focus-visible:ring-[#d4a72c]"
						/>
						{searchQuery && (
							<button
								type="button"
								onClick={() => setSearchQuery('')}
								aria-label="Clear search"
								className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#64748b] transition-colors hover:bg-[#f1f5f9] hover:text-[#102540]"
							>
								<X className="h-4 w-4" />
							</button>
						)}
					</div>
				</motion.div>
			</section>

			<section className="relative z-10 mx-auto -mt-6 w-full max-w-[1400px] px-4 sm:px-6 lg:px-8">
				<div className="faq-categories rounded-2xl border border-border bg-white p-3 shadow-[0_12px_30px_-24px_rgba(16,37,64,0.55)]">
					<ToggleGroup
						type="single"
						value={activeCategory}
						onValueChange={(value) => value && setActiveCategory(value)}
						className="flex flex-nowrap items-center justify-start gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible"
						aria-label="Filter FAQs by category"
					>
						{CATEGORY_FILTERS.map((filter) => {
							const count = categoryCounts[filter.value] ?? 0;
							const active = activeCategory === filter.value;
							return (
								<ToggleGroupItem
									key={filter.value}
									value={filter.value}
									aria-label={`${filter.label}, ${count} questions`}
									className={cn(
										'h-9 flex-none rounded-full border border-transparent px-3.5 text-[12px] font-semibold text-[#475569] transition-colors hover:bg-[#f1f5f9] data-[state=on]:border-[#102540] data-[state=on]:bg-[#102540] data-[state=on]:text-white',
										active && 'shadow-sm'
									)}
								>
									{filter.label}
									<span className={cn('ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold', active ? 'bg-white/20 text-white' : 'bg-[#f1f5f9] text-[#64748b]')}>
										{loading ? '…' : count}
									</span>
								</ToggleGroupItem>
							);
						})}
					</ToggleGroup>
				</div>
			</section>

			<section className="mx-auto mt-8 w-full max-w-[1400px] px-4 sm:px-6 lg:px-8">
				<div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#DCE3EC] pb-4">
					<div>
						<p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#a16207]">FAQ</p>
						<h2 className="font-academic-heading text-2xl text-[#102540] md:text-3xl">Frequently Asked Questions</h2>
					</div>
					<span className="faq-count rounded-full bg-[#eff6ff] px-3 py-1.5 text-xs font-semibold text-[#1d4ed8]">
						{loading ? 'Loading…' : `${filteredFaqs.length} question${filteredFaqs.length === 1 ? '' : 's'}`}
					</span>
				</div>
				<span className="sr-only" aria-live="polite">
					{loading ? 'Loading FAQs' : `${filteredFaqs.length} questions match your filters`}
				</span>
				<div className="mt-4 space-y-2.5">
					{loading ? (
						Array.from({ length: 5 }).map((_, index) => (
							<div key={index} className="rounded-xl border border-border bg-white p-4">
								<Skeleton className="h-5 w-2/3" />
								<Skeleton className="mt-2 h-4 w-1/3" />
							</div>
						))
					) : filteredFaqs.length === 0 ? (
						<div className="faq-empty rounded-2xl border border-dashed border-[#cbd5e1] bg-white px-6 py-14 text-center">
							<div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f1f5f9] text-[#64748b]">
								<SearchX className="h-6 w-6" aria-hidden="true" />
							</div>
							<h3 className="mt-3 text-lg font-semibold text-[#102540]">No questions found</h3>
							<p className="mx-auto mt-1 max-w-md text-sm text-[#64748b]">
								Try a different search term or clear your filters to see all questions.
							</p>
							<button
								type="button"
								onClick={clearFilters}
								className="mt-5 inline-flex h-9 items-center justify-center rounded-full bg-[#102540] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1b3a5b]"
							>
								Clear Filters
							</button>
						</div>
					) : (
						filteredFaqs.map((item) => (
							<FaqItem
								key={item.question}
								item={item}
								tokens={queryTokens}
								open={openItems.includes(item.question)}
								onOpenChange={() => toggleItem(item.question)}
							/>
						))
					)}
				</div>
			</section>

			<section className="faq-support mx-auto mt-12 w-full max-w-[1280px] px-4 pb-20 sm:px-6 lg:px-8">
				<div
					className="relative overflow-hidden rounded-2xl px-6 py-8 md:px-10"
					style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 60%, #2563eb 100%)' }}
				>
					<div className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full border border-[#d4a72c]/25" />
					<div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
						<div className="flex items-start gap-4">
							<span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-white/10 text-[#f2d27a]">
								<Headset className="h-6 w-6" aria-hidden="true" />
							</span>
							<div>
								<h2 className="font-academic-heading text-2xl text-white">Still have questions?</h2>
								<p className="mt-1 text-sm text-white/75">Our support team is here to help.</p>
							</div>
						</div>
						<a
							href={`mailto:${supportEmail}`}
							className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[#102540] shadow-sm transition-colors hover:bg-[#f8fafc]"
						>
							<Mail className="h-4 w-4" aria-hidden="true" />
							Contact Support
						</a>
					</div>
				</div>
			</section>
		</div>
	);
}

