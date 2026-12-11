import React from 'react';
import { ReadOutlined, RiseOutlined, TeamOutlined, BulbOutlined } from '@ant-design/icons';

export const careerGuides = [
	{
		key: 'profile',
		slug: 'build-your-profile',
		cardTitle: 'Build your profile',
		cardDescription: 'Complete your courses and certifications so employers can see your qualifications at a glance.',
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
		slug: 'tailor-your-applications',
		cardTitle: 'Tailor your applications',
		cardDescription: 'Match your skills and experience to each role. Use keywords from the job description.',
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
		slug: 'network-actively',
		cardTitle: 'Network actively',
		cardDescription: 'Connect with professionals in your field. Many opportunities come through referrals.',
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
		slug: 'prepare-for-interview',
		cardTitle: 'Prepare for interviews',
		cardDescription: 'Research the company, practice common questions, and prepare questions to ask them.',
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

export function getCareerGuide(slug) {
	return careerGuides.find((guide) => guide.slug === slug) || null;
}
