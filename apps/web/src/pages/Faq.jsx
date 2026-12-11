import React, { useEffect, useState } from 'react';
import { Card, Collapse, Typography, Empty, Row, Col } from 'antd';
import { QuestionCircleOutlined, CustomerServiceOutlined } from '@ant-design/icons';
import { api } from '../lib/api';
import { motion } from 'framer-motion';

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

function mergeFaqs(documentFaqs, apiFaqs) {
	const seen = new Set();
	return [...documentFaqs, ...apiFaqs].reduce((items, item) => {
		const question = String(item?.question || '').trim();
		if (!question) return items;
		const key = question.toLowerCase().replace(/\s+/g, ' ');
		if (seen.has(key)) return items;
		seen.add(key);
		items.push({ question, answer: String(item?.answer || '') });
		return items;
	}, []);
}

export function Faq() {
	const [faq, setFaq] = useState([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		api.get('/api/settings/faq')
			.then((res) => setFaq(mergeFaqs(DOCUMENT_FAQS, Array.isArray(res.data?.faq) ? res.data.faq : [])))
			.catch(() => setFaq(DOCUMENT_FAQS))
			.finally(() => setLoading(false));
	}, []);

	return (
		<div className="min-h-screen bg-gray-50/50">
			{/* Hero */}
			<section
				className="relative overflow-hidden rounded-b-2xl px-6 py-14 md:py-16 text-center"
				style={{
					background: 'linear-gradient(135deg, #102540 0%, #1b3a5b 50%, #2563eb 100%)',
					color: '#fff',
					boxShadow: '0 12px 40px rgba(16, 37, 64, 0.2)'
				}}
			>
				<motion.div
					initial={{ opacity: 0, y: 16 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.5 }}
					className="max-w-2xl mx-auto"
				>
					<div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/15 mb-5">
						<QuestionCircleOutlined style={{ fontSize: 28 }} />
					</div>
					<Typography.Title level={1} style={{ color: '#fff', marginBottom: 8, fontWeight: 700 }}>
						Frequently Asked Questions
					</Typography.Title>
					<Typography.Paragraph style={{ color: 'rgba(255,255,255,0.9)', fontSize: 17, marginBottom: 0 }}>
						Find answers about our CFA® prep courses, study materials, practice exams, and support.
					</Typography.Paragraph>
				</motion.div>
			</section>

			{/* FAQ content */}
			<section className="max-w-3xl mx-auto px-4 py-12 md:py-16">
				<Card
					loading={loading}
					className="border-0 shadow-lg"
					style={{ borderRadius: 20 }}
					styles={{ body: { padding: loading ? 32 : 0 } }}
				>
					{faq.length === 0 && !loading ? (
						<Empty
							image={Empty.PRESENTED_IMAGE_SIMPLE}
							description="No FAQs yet."
							style={{ padding: 48 }}
						/>
					) : (
						<Collapse
							accordion
							bordered={false}
							className="faq-accordion"
							items={faq.map((item, i) => ({
								key: String(i),
								label: (
									<span className="font-medium text-gray-800" style={{ fontSize: 15 }}>
										{item.question || 'Question'}
									</span>
								),
								children: (
									<Typography.Paragraph
										style={{ margin: 0, color: '#525252', lineHeight: 1.7, fontSize: 15 }}
									>
										{item.answer || ''}
									</Typography.Paragraph>
								),
								style: {
									background: '#fff',
									borderRadius: 12,
									marginBottom: 8,
									border: '1px solid #e5e7eb',
									overflow: 'hidden'
								}
							}))}
							expandIconPosition="end"
							style={{ background: 'transparent' }}
						/>
					)}
				</Card>
			</section>

			{/* Contact CTA */}
			<section className="max-w-3xl mx-auto px-4 pb-20">
				<Card
					className="border-0 shadow-md"
					style={{
						borderRadius: 16,
						background: 'linear-gradient(135deg, #f0f7ff 0%, #e6f4ff 100%)',
						border: '1px solid #91caff'
					}}
					styles={{ body: { padding: 24 } }}
				>
					<Row gutter={16} align="middle">
						<Col flex="none">
							<div
								className="inline-flex items-center justify-center w-12 h-12 rounded-xl"
								style={{ background: '#102540', color: '#fff' }}
							>
								<CustomerServiceOutlined style={{ fontSize: 22 }} />
							</div>
						</Col>
						<Col flex="auto">
							<Typography.Title level={5} style={{ margin: 0, color: '#102540' }}>
								Still have questions?
							</Typography.Title>
							<Typography.Text type="secondary">
								Contact support for help with your account, courses, or certificates.
							</Typography.Text>
						</Col>
					</Row>
				</Card>
			</section>
		</div>
	);
}
