// Tabler icon set behind the Ant Design icon names.
//
// vite.config.js aliases the bare specifier '@ant-design/icons' to this file, so
// every `import { UserOutlined } from '@ant-design/icons'` in the app renders the
// matching Tabler icon (thin 1.75 stroke, one consistent family) with no page
// changes. antd's own internals import deep paths ('@ant-design/icons/es/...'),
// which are NOT aliased, so Select arrows, Modal close buttons etc. are untouched.
// Any name not mapped below falls through to the original Ant icon.
import React from 'react';
import * as T from '@tabler/icons-react';

export * from '@ant-design/icons/es/index.js';

function wrap(TablerIcon, displayName) {
	const Comp = React.forwardRef(function TablerAntIcon({ className, style, spin, rotate, twoToneColor, ...rest }, ref) {
		const s = rotate ? { ...style, transform: `rotate(${rotate}deg)` } : style;
		return (
			<span ref={ref} role="img" aria-hidden={rest['aria-label'] ? undefined : true} className={`anticon tabler-anticon${className ? ` ${className}` : ''}`} style={s} {...rest}>
				<TablerIcon size="1em" stroke={1.75} className={spin ? 'anticon-spin' : undefined} />
			</span>
		);
	});
	Comp.displayName = displayName;
	return Comp;
}

const MAP = {
	AndroidOutlined: 'IconBrandAndroid', ApiOutlined: 'IconApi', AppleOutlined: 'IconBrandApple',
	AppstoreOutlined: 'IconLayoutGrid', ArrowDownOutlined: 'IconArrowDown', ArrowLeftOutlined: 'IconArrowLeft',
	ArrowRightOutlined: 'IconArrowRight', ArrowUpOutlined: 'IconArrowUp', BarChartOutlined: 'IconChartBar',
	BgColorsOutlined: 'IconPalette', BoldOutlined: 'IconBold', BookOutlined: 'IconBook', BranchesOutlined: 'IconGitBranch',
	BulbOutlined: 'IconBulb', CalculatorOutlined: 'IconCalculator', CalendarOutlined: 'IconCalendar',
	CaretRightOutlined: 'IconCaretRightFilled', CheckCircleFilled: 'IconCircleCheckFilled', CheckCircleOutlined: 'IconCircleCheck',
	CheckOutlined: 'IconCheck', ClearOutlined: 'IconEraser', ClockCircleOutlined: 'IconClock', CloseCircleOutlined: 'IconCircleX',
	CloseOutlined: 'IconX', CopyOutlined: 'IconCopy', CreditCardOutlined: 'IconCreditCard', CrownOutlined: 'IconCrown',
	DashboardOutlined: 'IconLayoutDashboard', DeleteFilled: 'IconTrashFilled', DeleteOutlined: 'IconTrash',
	DollarCircleOutlined: 'IconCoin', DollarOutlined: 'IconCurrencyDollar', DownOutlined: 'IconChevronDown',
	DownloadOutlined: 'IconDownload', EditOutlined: 'IconPencil', ExclamationCircleFilled: 'IconAlertCircleFilled',
	ExclamationCircleOutlined: 'IconAlertCircle', ExperimentOutlined: 'IconFlask', EyeInvisibleOutlined: 'IconEyeOff',
	EyeOutlined: 'IconEye', FacebookFilled: 'IconBrandFacebookFilled', FieldTimeOutlined: 'IconClockHour4',
	FileImageOutlined: 'IconPhoto', FilePdfOutlined: 'IconFileTypePdf', FilePptOutlined: 'IconPresentation',
	FileTextOutlined: 'IconFileText', FileZipOutlined: 'IconFileZip', FilterOutlined: 'IconFilter', FireOutlined: 'IconFlame',
	FolderOutlined: 'IconFolder', FormOutlined: 'IconForms', FunctionOutlined: 'IconMathFunction', GlobalOutlined: 'IconWorld',
	HistoryOutlined: 'IconHistory', HomeOutlined: 'IconHome', InboxOutlined: 'IconInbox', InfoCircleOutlined: 'IconInfoCircle',
	ItalicOutlined: 'IconItalic', KeyOutlined: 'IconKey', LeftOutlined: 'IconChevronLeft', LineChartOutlined: 'IconChartLine',
	LinkOutlined: 'IconLink', LinkedinFilled: 'IconBrandLinkedinFilled', LockOutlined: 'IconLock', LoginOutlined: 'IconLogin',
	LogoutOutlined: 'IconLogout', MailOutlined: 'IconMail', MenuFoldOutlined: 'IconLayoutSidebarLeftCollapse',
	MenuUnfoldOutlined: 'IconLayoutSidebarLeftExpand', OrderedListOutlined: 'IconListNumbers', PauseCircleOutlined: 'IconPlayerPause',
	PhoneOutlined: 'IconPhone', PictureOutlined: 'IconPhoto', PieChartOutlined: 'IconChartPie', PlayCircleFilled: 'IconPlayerPlayFilled',
	PlayCircleOutlined: 'IconPlayerPlay', PlusOutlined: 'IconPlus', PrinterOutlined: 'IconPrinter', ProfileOutlined: 'IconId',
	QuestionCircleOutlined: 'IconHelpCircle', ReadOutlined: 'IconBook2', RedoOutlined: 'IconArrowForwardUp', ReloadOutlined: 'IconRefresh',
	RightOutlined: 'IconChevronRight', RiseOutlined: 'IconTrendingUp', RobotOutlined: 'IconRobot', RocketOutlined: 'IconRocket',
	SafetyCertificateOutlined: 'IconCertificate', SafetyOutlined: 'IconShieldCheck', SaveOutlined: 'IconDeviceFloppy',
	ScheduleOutlined: 'IconCalendarEvent', SearchOutlined: 'IconSearch', SendOutlined: 'IconSend', SettingOutlined: 'IconSettings',
	ShoppingCartOutlined: 'IconShoppingCart', ShoppingOutlined: 'IconShoppingBag', SnippetsOutlined: 'IconNotebook',
	SolutionOutlined: 'IconClipboardText', StarFilled: 'IconStarFilled', StarOutlined: 'IconStar', StopOutlined: 'IconBan',
	TableOutlined: 'IconTable', TagsOutlined: 'IconTags', TeamOutlined: 'IconUsers', ThunderboltOutlined: 'IconBolt',
	TrophyOutlined: 'IconTrophy', TwitterSquareFilled: 'IconBrandX', UnderlineOutlined: 'IconUnderline', UndoOutlined: 'IconArrowBackUp',
	UnorderedListOutlined: 'IconList', UpOutlined: 'IconChevronUp', UploadOutlined: 'IconUpload', UserAddOutlined: 'IconUserPlus',
	UserOutlined: 'IconUser', VideoCameraOutlined: 'IconVideo', WarningOutlined: 'IconAlertTriangle', YoutubeFilled: 'IconBrandYoutubeFilled',
	AimOutlined: 'IconTarget', CloseCircleFilled: 'IconCircleXFilled', InfoCircleFilled: 'IconInfoCircleFilled'
};

const make = (name) => wrap(T[MAP[name]], name);

export const AndroidOutlined = make('AndroidOutlined');
export const ApiOutlined = make('ApiOutlined');
export const AppleOutlined = make('AppleOutlined');
export const AppstoreOutlined = make('AppstoreOutlined');
export const ArrowDownOutlined = make('ArrowDownOutlined');
export const ArrowLeftOutlined = make('ArrowLeftOutlined');
export const ArrowRightOutlined = make('ArrowRightOutlined');
export const ArrowUpOutlined = make('ArrowUpOutlined');
export const BarChartOutlined = make('BarChartOutlined');
export const BgColorsOutlined = make('BgColorsOutlined');
export const BoldOutlined = make('BoldOutlined');
export const BookOutlined = make('BookOutlined');
export const BranchesOutlined = make('BranchesOutlined');
export const BulbOutlined = make('BulbOutlined');
export const CalculatorOutlined = make('CalculatorOutlined');
export const CalendarOutlined = make('CalendarOutlined');
export const CaretRightOutlined = make('CaretRightOutlined');
export const CheckCircleFilled = make('CheckCircleFilled');
export const CheckCircleOutlined = make('CheckCircleOutlined');
export const CheckOutlined = make('CheckOutlined');
export const ClearOutlined = make('ClearOutlined');
export const ClockCircleOutlined = make('ClockCircleOutlined');
export const CloseCircleOutlined = make('CloseCircleOutlined');
export const CloseOutlined = make('CloseOutlined');
export const CopyOutlined = make('CopyOutlined');
export const CreditCardOutlined = make('CreditCardOutlined');
export const CrownOutlined = make('CrownOutlined');
export const DashboardOutlined = make('DashboardOutlined');
export const DeleteFilled = make('DeleteFilled');
export const DeleteOutlined = make('DeleteOutlined');
export const DollarCircleOutlined = make('DollarCircleOutlined');
export const DollarOutlined = make('DollarOutlined');
export const DownOutlined = make('DownOutlined');
export const DownloadOutlined = make('DownloadOutlined');
export const EditOutlined = make('EditOutlined');
export const ExclamationCircleFilled = make('ExclamationCircleFilled');
export const ExclamationCircleOutlined = make('ExclamationCircleOutlined');
export const ExperimentOutlined = make('ExperimentOutlined');
export const EyeInvisibleOutlined = make('EyeInvisibleOutlined');
export const EyeOutlined = make('EyeOutlined');
export const FacebookFilled = make('FacebookFilled');
export const FieldTimeOutlined = make('FieldTimeOutlined');
export const FileImageOutlined = make('FileImageOutlined');
export const FilePdfOutlined = make('FilePdfOutlined');
export const FilePptOutlined = make('FilePptOutlined');
export const FileTextOutlined = make('FileTextOutlined');
export const FileZipOutlined = make('FileZipOutlined');
export const FilterOutlined = make('FilterOutlined');
export const FireOutlined = make('FireOutlined');
export const FolderOutlined = make('FolderOutlined');
export const FormOutlined = make('FormOutlined');
export const FunctionOutlined = make('FunctionOutlined');
export const GlobalOutlined = make('GlobalOutlined');
export const HistoryOutlined = make('HistoryOutlined');
export const HomeOutlined = make('HomeOutlined');
export const InboxOutlined = make('InboxOutlined');
export const InfoCircleOutlined = make('InfoCircleOutlined');
export const ItalicOutlined = make('ItalicOutlined');
export const KeyOutlined = make('KeyOutlined');
export const LeftOutlined = make('LeftOutlined');
export const LineChartOutlined = make('LineChartOutlined');
export const LinkOutlined = make('LinkOutlined');
export const LinkedinFilled = make('LinkedinFilled');
export const LockOutlined = make('LockOutlined');
export const LoginOutlined = make('LoginOutlined');
export const LogoutOutlined = make('LogoutOutlined');
export const MailOutlined = make('MailOutlined');
export const MenuFoldOutlined = make('MenuFoldOutlined');
export const MenuUnfoldOutlined = make('MenuUnfoldOutlined');
export const OrderedListOutlined = make('OrderedListOutlined');
export const PauseCircleOutlined = make('PauseCircleOutlined');
export const PhoneOutlined = make('PhoneOutlined');
export const PictureOutlined = make('PictureOutlined');
export const PieChartOutlined = make('PieChartOutlined');
export const PlayCircleFilled = make('PlayCircleFilled');
export const PlayCircleOutlined = make('PlayCircleOutlined');
export const PlusOutlined = make('PlusOutlined');
export const PrinterOutlined = make('PrinterOutlined');
export const ProfileOutlined = make('ProfileOutlined');
export const QuestionCircleOutlined = make('QuestionCircleOutlined');
export const ReadOutlined = make('ReadOutlined');
export const RedoOutlined = make('RedoOutlined');
export const ReloadOutlined = make('ReloadOutlined');
export const RightOutlined = make('RightOutlined');
export const RiseOutlined = make('RiseOutlined');
export const RobotOutlined = make('RobotOutlined');
export const RocketOutlined = make('RocketOutlined');
export const SafetyCertificateOutlined = make('SafetyCertificateOutlined');
export const SafetyOutlined = make('SafetyOutlined');
export const SaveOutlined = make('SaveOutlined');
export const ScheduleOutlined = make('ScheduleOutlined');
export const SearchOutlined = make('SearchOutlined');
export const SendOutlined = make('SendOutlined');
export const SettingOutlined = make('SettingOutlined');
export const ShoppingCartOutlined = make('ShoppingCartOutlined');
export const ShoppingOutlined = make('ShoppingOutlined');
export const SnippetsOutlined = make('SnippetsOutlined');
export const SolutionOutlined = make('SolutionOutlined');
export const StarFilled = make('StarFilled');
export const StarOutlined = make('StarOutlined');
export const StopOutlined = make('StopOutlined');
export const TableOutlined = make('TableOutlined');
export const TagsOutlined = make('TagsOutlined');
export const TeamOutlined = make('TeamOutlined');
export const ThunderboltOutlined = make('ThunderboltOutlined');
export const TrophyOutlined = make('TrophyOutlined');
export const TwitterSquareFilled = make('TwitterSquareFilled');
export const UnderlineOutlined = make('UnderlineOutlined');
export const UndoOutlined = make('UndoOutlined');
export const UnorderedListOutlined = make('UnorderedListOutlined');
export const UpOutlined = make('UpOutlined');
export const UploadOutlined = make('UploadOutlined');
export const UserAddOutlined = make('UserAddOutlined');
export const UserOutlined = make('UserOutlined');
export const VideoCameraOutlined = make('VideoCameraOutlined');
export const WarningOutlined = make('WarningOutlined');
export const YoutubeFilled = make('YoutubeFilled');
export const AimOutlined = make('AimOutlined');
export const CloseCircleFilled = make('CloseCircleFilled');
export const InfoCircleFilled = make('InfoCircleFilled');
