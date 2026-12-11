import { useState } from 'react';
import { Card, Row, Col, Typography, Tag, Drawer } from 'antd';
import {
	RocketOutlined,
	TeamOutlined,
	ReadOutlined,
	BulbOutlined,
	CheckCircleOutlined,
	RiseOutlined,
	LinkedinOutlined,
	MailOutlined
} from '@ant-design/icons';
import { motion } from 'framer-motion';

const tips = [
	{
		key: 'profile',
		icon: <ReadOutlined />,
		title: 'Build your profile',
		desc: 'Complete your courses and certifications so employers can see your qualifications at a glance.'
	},
	{
		key: 'application',
		icon: <RiseOutlined />,
		title: 'Tailor your applications',
		desc: 'Match your skills and experience to each role. Use keywords from the job description.'
	},
	{
		key: 'network',
		icon: <TeamOutlined />,
		title: 'Network actively',
		desc: 'Connect with professionals in your field. Many opportunities come through referrals.'
	},
	{
		key: 'interview',
		icon: <BulbOutlined />,
		title: 'Prepare for interviews',
		desc: 'Research the company, practice common questions, and prepare questions to ask them.'
	}
];

const resources = [
	{ label: 'LinkedIn', icon: <LinkedinOutlined />, href: 'https://linkedin.com', color: '#0a66c2' },
	{ label: 'CFA Institute Career Insights', icon: <RiseOutlined />, href: 'https://www.cfainstitute.org/en/community/career', color: '#102540' },
	{ label: 'Job boards', icon: <MailOutlined />, href: '#', color: '#102540' }
];

const careerGuides = [
	{
		key: 'profile',
		title: 'Build Your Profile',
		icon: <ReadOutlined />,
		blocks: [
			{
				type: 'p',
				text: 'Build a professional profile that shows your skills, experience and interest in investment management.'
			},
			{
				type: 'p',
				text: 'Start with a clear CV and LinkedIn profile. Include your education, relevant work experience, projects, technical skills, leadership roles and achievements. If you are a CFA candidate, state your current level accurately—for example, “Passed CFA Level I” or “CFA Level II candidate”. Do not describe yourself as a CFA charterholder unless you have earned the charter.'
			},
			{
				type: 'p',
				text: 'Highlight evidence of skills employers value, such as financial analysis, research, Excel, communication, teamwork and attention to detail. Where possible, show what you achieved, not just what your responsibilities were.'
			},
			{
				type: 'list',
				title: 'Profile checklist',
				items: [
					'Use a professional email address and current contact details.',
					'Keep your CV concise, consistent and free of spelling errors.',
					'Add relevant coursework, investment research or case competition projects.',
					'Include measurable results where you can support them.',
					'Keep your LinkedIn headline and experience consistent with your CV.',
					'Use a professional photograph and complete the key sections of your LinkedIn profile.'
				]
			},
			{
				type: 'example',
				title: 'Example CV bullet',
				text: 'Analysed a listed company’s financial statements and valuation as part of a university investment research project; presented the investment thesis and key risks to a judging panel.'
			}
		]
	},
	{
		key: 'application',
		title: 'Tailor Your Application',
		icon: <RiseOutlined />,
		blocks: [
			{
				type: 'p',
				text: 'Adapt each application to the role and employer. A well-targeted application makes it easier for the employer to see why you are suitable.'
			},
			{
				type: 'p',
				text: 'Read the job description carefully. Identify the skills, qualifications and experience the employer asks for, then show where you have demonstrated them. Adjust your CV and cover letter for each role rather than sending the same generic application everywhere.'
			},
			{
				type: 'p',
				text: 'Use specific examples from work, studies, volunteering, student societies or personal projects. Be truthful about your experience and describe your CFA progress accurately.'
			},
			{
				type: 'list',
				title: 'Before submitting',
				items: [
					'Check that you meet the stated requirements.',
					'Use relevant keywords from the job description naturally.',
					'Put your most relevant skills and experience near the top.',
					'Explain why you are interested in the role and the organisation.',
					'Follow the requested file format, naming instructions and application method.',
					'Proofread the application and confirm that all required documents are attached.'
				]
			},
			{
				type: 'example',
				title: 'Example',
				text: 'If a role asks for financial modelling, do not only write “strong analytical skills.” Mention a relevant project, the analysis you completed and the tools you used.'
			}
		]
	},
	{
		key: 'network',
		title: 'Network Actively',
		icon: <TeamOutlined />,
		blocks: [
			{
				type: 'p',
				text: 'Build professional relationships by learning from people in the industry and staying involved in the finance community.'
			},
			{
				type: 'p',
				text: 'Networking is about genuine professional conversations, not only asking for a job. Connect with CFA charterholders, alumni, lecturers, recruiters and investment professionals. Attend industry events, CFA Society activities, career fairs and university sessions. Prepare a short introduction about your background and interests.'
			},
			{
				type: 'p',
				text: 'When contacting someone, explain briefly why you are reaching out and make a specific, reasonable request, such as asking about their career path or requesting a short informational conversation. Thank them for their time and follow up politely.'
			},
			{
				type: 'example',
				title: 'Example LinkedIn message',
				text: 'Hello [Name], I’m a [CFA Level] candidate interested in [area of finance]. I came across your experience in [specific area] and would appreciate the opportunity to learn about your career path. If you have time, could I ask you a few questions in a brief conversation? Thank you.'
			},
			{
				type: 'list',
				title: 'Good networking habits',
				items: [
					'Personalise connection requests.',
					'Be respectful of people’s time.',
					'Ask thoughtful questions and listen carefully.',
					'Follow up with a thank-you message.',
					'Keep your online profile professional.',
					'Maintain relationships even when you are not actively applying for a job.'
				]
			}
		]
	},
	{
		key: 'interview',
		title: 'Prepare for Interview',
		icon: <BulbOutlined />,
		blocks: [
			{
				type: 'p',
				text: 'Prepare examples that show how you think, communicate and handle work-related situations.'
			},
			{
				type: 'p',
				text: 'Research the organisation, the role and the wider industry. Review your application so you can explain every claim on your CV. Practise answering common questions clearly and use specific examples from your experience.'
			},
			{
				type: 'p',
				text: 'For competency questions, structure your response using STAR:'
			},
			{
				type: 'list',
				items: [
					{ term: 'Situation', text: 'What was happening?' },
					{ term: 'Task', text: 'What were you responsible for?' },
					{ term: 'Action', text: 'What did you do?' },
					{ term: 'Result', text: 'What happened, and what did you learn?' }
				]
			},
			{
				type: 'p',
				text: 'For technical interviews, revise the concepts relevant to the role and practise explaining your reasoning out loud. If you do not know an answer, be honest, explain how you would approach the problem and show your thinking.'
			},
			{
				type: 'list',
				title: 'Questions to practise',
				items: [
					'Tell me about yourself.',
					'Why are you interested in this role?',
					'Why do you want to work for this organisation?',
					'Describe a time you worked through a difficult problem.',
					'Tell me about a time you worked in a team or handled a disagreement.',
					'What have you learned through your CFA studies that is relevant to this role?',
					'What questions do you have for us?'
				]
			},
			{
				type: 'list',
				title: 'On the day',
				items: [
					'Confirm the interview time, format and location or meeting link.',
					'Join or arrive early.',
					'Dress appropriately for the organisation and role.',
					'Speak clearly and support your answers with examples.',
					'Prepare a few relevant questions for the interviewer.',
					'Send a brief thank-you message afterwards.'
				]
			}
		]
	}
];

function GuideContent({ blocks }) {
	return (
		<div className="space-y-5">
			{blocks.map((block, index) => {
				if (block.type === 'p') {
					return (
						<p key={index} className="text-[15px] leading-7 text-slate-600">
							{block.text}
						</p>
					);
				}

				if (block.type === 'list') {
					return (
						<div key={index}>
							{block.title && (
								<h4 className="mb-2 text-sm font-semibold text-[#102540]">{block.title}</h4>
							)}
							<ul className="space-y-2">
								{block.items.map((item, itemIndex) => (
									<li key={itemIndex} className="flex gap-2 text-[14px] leading-6 text-slate-600">
										<span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-[#d4a72c]" />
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
						</div>
					);
				}

				if (block.type === 'example') {
					return (
						<div key={index} className="rounded-xl border border-[#dbeafe] bg-[#f8fbff] p-4">
							<p className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1d4ed8]">{block.title}</p>
							<p className="text-[14px] italic leading-6 text-slate-600">{block.text}</p>
						</div>
					);
				}

				return null;
			})}
		</div>
	);
}

export function Careers() {
	const [activeGuide, setActiveGuide] = useState(null);

	return (
		<div className="min-h-screen bg-gray-50/50">
			{/* Hero */}
			<section
				className="relative overflow-hidden rounded-b-2xl px-6 py-16 md:py-20 text-center"
				style={{
					background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 40%, #2563eb 100%)',
					color: '#fff',
					boxShadow: '0 12px 40px rgba(16, 37, 64, 0.25)'
				}}
			>
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.5 }}
					className="max-w-3xl mx-auto"
				>
					<div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/15 mb-6">
						<RocketOutlined style={{ fontSize: 28 }} />
					</div>
					<Typography.Title level={1} style={{ color: '#fff', marginBottom: 12, fontWeight: 700 }}>
						Careers & Jobs
					</Typography.Title>
					<Typography.Paragraph style={{ color: 'rgba(255,255,255,0.9)', fontSize: 18, marginBottom: 0 }}>
						Resources and tips to advance in investment management. CFA® charterholders are highly valued by employers globally.
					</Typography.Paragraph>
				</motion.div>
			</section>

			{/* Tips grid */}
			<section className="max-w-6xl mx-auto px-4 py-12 md:py-16">
				<Typography.Title level={3} style={{ color: '#102540', marginBottom: 8, textAlign: 'center' }}>
					Career tips
				</Typography.Title>
				<Typography.Paragraph style={{ color: '#64748b', textAlign: 'center', marginBottom: 24 }}>
					Select a card to open the full guide.
				</Typography.Paragraph>
				<Row gutter={[20, 20]}>
					{tips.map((item, idx) => {
						const guide = careerGuides.find((entry) => entry.key === item.key);
						return (
							<Col xs={24} sm={12} lg={6} key={item.key}>
								<motion.div
									initial={{ opacity: 0, y: 16 }}
									whileInView={{ opacity: 1, y: 0 }}
									viewport={{ once: true }}
									transition={{ delay: idx * 0.08, duration: 0.4 }}
								>
									<Card
										hoverable
										onClick={() => setActiveGuide(guide)}
										onKeyDown={(event) => {
											if (event.key === 'Enter' || event.key === ' ') {
												event.preventDefault();
												setActiveGuide(guide);
											}
										}}
										role="button"
										tabIndex={0}
										aria-label={`Open ${item.title} guide`}
										className="h-full cursor-pointer border-0 shadow-md transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102540] focus-visible:ring-offset-2"
										style={{ borderRadius: 16 }}
										styles={{ body: { padding: 24 } }}
									>
										<div
											className="inline-flex items-center justify-center w-12 h-12 rounded-xl mb-4"
											style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)', color: '#fff' }}
										>
											<span style={{ fontSize: 20 }}>{item.icon}</span>
										</div>
										<Typography.Title level={5} style={{ marginBottom: 8, color: '#102540' }}>
											{item.title}
										</Typography.Title>
										<Typography.Text type="secondary" style={{ fontSize: 14, lineHeight: 1.6 }}>
											{item.desc}
										</Typography.Text>
										<div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#102540]">
											Read guide <span aria-hidden="true">→</span>
										</div>
									</Card>
								</motion.div>
							</Col>
						);
					})}
				</Row>
			</section>

			{/* Resources */}
			<section className="max-w-6xl mx-auto px-4 pb-16">
				<Typography.Title level={3} style={{ color: '#102540', marginBottom: 24, textAlign: 'center' }}>
					Useful resources
				</Typography.Title>
				<div className="flex flex-wrap justify-center gap-4">
					{resources.map((r, idx) => (
						<motion.a
							key={r.label}
							href={r.href}
							target="_blank"
							rel="noopener noreferrer"
							initial={{ opacity: 0, scale: 0.95 }}
							whileInView={{ opacity: 1, scale: 1 }}
							viewport={{ once: true }}
							transition={{ delay: idx * 0.1 }}
							className="inline-flex items-center gap-3 px-6 py-4 rounded-xl border border-gray-200 bg-white hover:border-[#102540] hover:shadow-md transition-all no-underline text-gray-800"
						>
							<span style={{ color: r.color, fontSize: 22 }}>{r.icon}</span>
							<span className="font-medium">{r.label}</span>
						</motion.a>
					))}
				</div>
			</section>

			{/* CTA */}
			<section className="max-w-3xl mx-auto px-4 pb-20">
				<Card
					className="border-0 shadow-lg"
					style={{
						borderRadius: 20,
						background: 'linear-gradient(135deg, #f0f7ff 0%, #e6f4ff 100%)',
						border: '1px solid #91caff'
					}}
					styles={{ body: { padding: 32 } }}
				>
					<div className="flex flex-wrap items-center gap-4">
						<div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#102540] text-white">
							<CheckCircleOutlined style={{ fontSize: 24 }} />
						</div>
						<div>
							<Typography.Title level={4} style={{ margin: 0, color: '#102540' }}>
								Ready to apply?
							</Typography.Title>
							<Typography.Text type="secondary">
								Complete your CFA® prep courses and practice exams to strengthen your profile for roles in investment management.
							</Typography.Text>
						</div>
					</div>
				</Card>
			</section>

			<Drawer
				title={
					<div className="flex items-center gap-3">
						<span
							className="inline-flex h-10 w-10 items-center justify-center rounded-xl"
							style={{ background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 100%)', color: '#fff', fontSize: 18 }}
						>
							{activeGuide?.icon}
						</span>
						<span className="text-lg font-bold text-[#102540]">{activeGuide?.title}</span>
					</div>
				}
				placement="right"
				open={Boolean(activeGuide)}
				onClose={() => setActiveGuide(null)}
				width={Math.min(560, typeof window !== 'undefined' ? window.innerWidth * 0.92 : 560)}
				className="career-guide-drawer"
				styles={{ body: { padding: 24 } }}
			>
				{activeGuide && <GuideContent blocks={activeGuide.blocks} />}
			</Drawer>
		</div>
	);
}
