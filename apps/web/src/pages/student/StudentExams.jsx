import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Form, InputNumber, Select, Input, DatePicker, Popconfirm, Row, Col } from 'antd';
import { FileTextOutlined, PlusOutlined } from '@ant-design/icons';
import { api } from '../../lib/api';
import { DAYJS_DATE_TIME_FORMAT, formatDate, formatDateTime } from '../../lib/dateFormat';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { ArrowUpRight, BookOpenCheck, CalendarDays, CheckCircle2, Clock3, LayoutGrid, LineChart, Loader2, Play, Plus, RotateCcw, Search, Sparkles, Timer, Trash2, TrendingUp, Trophy, XCircle } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button as UiButton } from '../../components/ui/button';
import { Card as UiCard } from '../../components/ui/card';
import { Input as UiInput } from '../../components/ui/input';
import { Skeleton } from '../../components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '../../components/ui/toggle-group';
import { MilvenChart } from '../../components/ui/milven-chart';
import { DatePicker as MilvenDatePicker } from '../../components/ui/date-picker';
import { SearchableSelect } from '../../components/ui/searchable-select';
import { Form as RhfForm, FormField, FormItem, FormLabel, FormControl, FormMessage } from '../../components/ui/form';
import { ModalInlineError } from '../../components/ui/modal-inline-error';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { startOfDay } from 'date-fns';
import ActiveExamConflictModal from '../../components/exam/ActiveExamConflictModal.jsx';
import { extractActiveConflict, isTerminalAttemptStatus } from '../../lib/examLifecycle.js';
import './premium-practice-questions.css';

const PRACTICE_PAGE_SIZE = 6;

const PRACTICE_FORM_SCHEMA = z.object({
	name: z.string().trim().max(120, 'Name is too long').optional().or(z.literal('')),
	courseId: z.string().optional().or(z.literal('')),
	volumeId: z.string().optional().or(z.literal('')),
	moduleId: z.string().optional().or(z.literal('')),
	questionType: z.string().optional().or(z.literal('')),
	difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional().or(z.literal('')),
	questionCount: z.coerce.number({ invalid_type_error: 'Enter a number' }).int('Use a whole number').min(1, 'At least 1 question').max(200, 'Maximum 200 questions'),
	timeLimitMinutes: z.preprocess(
		(value) => (value === '' || value === null || value === undefined || Number.isNaN(value) ? undefined : value),
		z.coerce.number({ invalid_type_error: 'Enter a number' }).int('Use a whole number').min(5, 'Minimum 5 minutes').max(600, 'Maximum 600 minutes').optional()
	)
});

function getQuestionTypeOptions(level) {
  if (level === 'LEVEL1') {
    return [{ label: 'MCQ', value: 'MCQ' }];
  }
  if (level === 'LEVEL2') {
    return [{ label: 'Vignette MCQ', value: 'VIGNETTE_MCQ' }];
  }
  if (level === 'LEVEL3') {
    return [
      { label: 'Vignette MCQ', value: 'VIGNETTE_MCQ' },
      { label: 'Constructed Response', value: 'CONSTRUCTED_RESPONSE' }
    ];
  }
  return [{ label: 'MCQ', value: 'MCQ' }];
}

function getDefaultQuestionType(level) {
  const options = getQuestionTypeOptions(level);
  return options[0]?.value;
}

const PRACTICE_FILTERS = [
  { value: 'all', label: 'All Exams' },
  { value: 'completed', label: 'Completed' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'missed', label: 'Missed' }
];

function formatPracticeDateTime(value) {
  return formatDateTime(value, 'Not scheduled');
}

function getPracticeExamMeta(exam, now = new Date()) {
  const startDate = exam.startAt ? new Date(exam.startAt) : null;
  const endDate = exam.endAt ? new Date(exam.endAt) : null;
  const latestAttempt = exam.latestAttempt;
  const terminal = isTerminalAttemptStatus(latestAttempt?.status);
  const submitted = latestAttempt?.eligibleCompleted === true
    || (latestAttempt?.eligibleCompleted === undefined && terminal);
  const withinWindow = (!startDate || now >= startDate) && (!endDate || now <= endDate);
  const inProgress = Boolean(latestAttempt && latestAttempt.status === 'IN_PROGRESS' && withinWindow);
  const canDelete = !exam.hasAttempts && (!startDate || now < startDate);

  let status = 'Open';
  let statusTone = 'open';
  if (submitted) {
    status = 'Completed';
    statusTone = 'completed';
  } else if (endDate && now > endDate) {
    status = 'Missed';
    statusTone = 'missed';
  } else if (startDate && now < startDate) {
    status = 'Upcoming';
    statusTone = 'upcoming';
  }

  return {
    startDate,
    endDate,
    submitted,
    inProgress,
    canDelete,
    status,
    statusTone,
    score: submitted ? Math.round(exam.latestAttempt?.scorePercent ?? 0) : null,
    duration: exam.timeLimitMinutes ?? exam.durationMinutes ?? null
  };
}

export function StudentExams() {
  const [loading, setLoading] = useState(false);
  const [enrolled, setEnrolled] = useState([]);
  const [examsByCourse, setExamsByCourse] = useState({});
  const [startingExamId, setStartingExamId] = useState(null);
  const [practicePage, setPracticePage] = useState(1);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [practiceSubmitting, setPracticeSubmitting] = useState(false);
  const [practiceError, setPracticeError] = useState('');
  const practiceForm = useForm({
    resolver: zodResolver(PRACTICE_FORM_SCHEMA),
    defaultValues: { name: '', courseId: undefined, volumeId: '', moduleId: '', questionType: '', difficulty: undefined, questionCount: 20, timeLimitMinutes: 60 }
  });
  const [customExamOpen, setCustomExamOpen] = useState(false);
  const [customExamSubmitting, setCustomExamSubmitting] = useState(false);
  const [customExamError, setCustomExamError] = useState('');
  const [customExamForm] = Form.useForm();
  const [topics, setTopics] = useState([]);
  const [volumes, setVolumes] = useState([]);
  const [selectedCourseLevel, setSelectedCourseLevel] = useState(null);
  const [practiceExamCount, setPracticeExamCount] = useState(0);
  const [practiceFilter, setPracticeFilter] = useState('all');
  const [practiceSearch, setPracticeSearch] = useState('');
  const [practiceFromDate, setPracticeFromDate] = useState(undefined);
  const [activeConflict, setActiveConflict] = useState(null);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.get('practice') !== '1') return;
    const requestedCount = Number(searchParams.get('questionCount'));
    const questionType = searchParams.get('questionType') || '';
    practiceForm.reset({
      name: '',
      courseId: searchParams.get('courseId') || undefined,
      volumeId: searchParams.get('volumeId') || '',
      moduleId: searchParams.get('moduleId') || '',
      questionType: ['MCQ', 'VIGNETTE_MCQ', 'CONSTRUCTED_RESPONSE'].includes(questionType) ? questionType : '',
      difficulty: undefined,
      questionCount: Number.isFinite(requestedCount) && requestedCount > 0 ? Math.min(200, Math.max(1, requestedCount)) : 20,
      timeLimitMinutes: 60
    });
    setPracticeError('');
    setPracticeOpen(true);
  }, [searchParams, practiceForm]);

  useEffect(() => {
    const subscription = practiceForm.watch((_, { name }) => {
      if (name) setPracticeError('');
    });
    return () => subscription.unsubscribe();
  }, [practiceForm]);

  const questionTypeOptions = useMemo(
    () => getQuestionTypeOptions(selectedCourseLevel),
    [selectedCourseLevel]
  );

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const en = await api.get('/api/learning/me/courses');
        setEnrolled(en.data.courses || []);
        // Count student's practice exams for auto-generated name
        const { data: examsData } = await api.get('/api/exams/public');
        const studentExams = (examsData?.exams || []).filter(e => e.createdById);
        setPracticeExamCount(studentExams.length);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const enrolledCourseIds = useMemo(
    () => (enrolled || []).map(c => c.courseId).filter(Boolean),
    [enrolled]
  );

  const loadExams = React.useCallback(async () => {
    const obj = {};
    try {
      const { data } = await api.get('/api/exams/public');
      const allExams = data.exams || [];
      const examsByCourseMap = {};
      const studentExams = [];
      allExams.forEach(exam => {
        if (exam.createdById && exam.type !== 'MOCK') {
          studentExams.push(exam);
        } else if (exam.courseId && enrolledCourseIds.includes(exam.courseId) && exam.type !== 'MOCK') {
          if (!examsByCourseMap[exam.courseId]) examsByCourseMap[exam.courseId] = [];
          examsByCourseMap[exam.courseId].push(exam);
        }
      });
      enrolledCourseIds.forEach(cid => {
        obj[cid] = examsByCourseMap[cid] || [];
      });
      if (studentExams.length > 0) {
        try {
          const { data: attemptsData } = await api.get('/api/exams/attempts/me');
          const attempts = attemptsData?.attempts || [];
          const attemptsByExam = {};
          attempts.forEach(a => {
            if (studentExams.some(e => e.id === a.examId)) {
              if (!attemptsByExam[a.examId]) attemptsByExam[a.examId] = [];
              attemptsByExam[a.examId].push(a);
            }
          });
          studentExams.forEach(exam => {
            exam.attempts = attemptsByExam[exam.id] || [];
            exam.hasAttempts = (attemptsByExam[exam.id] || []).length > 0;
            exam.latestAttempt = (attemptsByExam[exam.id] || []).sort((a, b) =>
              new Date(b.startedAt || 0) - new Date(a.startedAt || 0)
            )[0];
          });
        } catch {}
        obj['_my_custom'] = studentExams;
      }
    } catch (e) {
      console.error('Failed to load exams:', e);
    }
    setExamsByCourse(obj);
  }, [enrolledCourseIds.join(',')]);

  useEffect(() => {
    loadExams();
  }, [loadExams]);

  const customExamItems = useMemo(() => {
    return examsByCourse['_my_custom'] || [];
  }, [examsByCourse]);

  const practiceExamItems = useMemo(() => {
    const now = new Date();
    return customExamItems.map(exam => ({ exam, meta: getPracticeExamMeta(exam, now) }));
  }, [customExamItems]);

  const practiceStats = useMemo(() => {
    const completed = practiceExamItems.filter(item => item.meta.submitted);
    const scores = completed.map(item => item.meta.score).filter(score => Number.isFinite(score));
    return {
      total: practiceExamItems.length,
      completed: completed.length,
      upcoming: practiceExamItems.filter(item => item.meta.status === 'Upcoming').length,
      inProgress: practiceExamItems.filter(item => item.meta.inProgress).length,
      missed: practiceExamItems.filter(item => item.meta.status === 'Missed').length,
      averageScore: scores.length > 0 ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : null
    };
  }, [practiceExamItems]);

  const practiceFilterCounts = useMemo(() => ({
    all: practiceExamItems.length,
    completed: practiceStats.completed,
    upcoming: practiceStats.upcoming,
    in_progress: practiceStats.inProgress,
    missed: practiceStats.missed
  }), [practiceExamItems.length, practiceStats]);

  const scoreTrend = useMemo(() => {
    return practiceExamItems
      .filter(({ meta }) => meta.submitted && Number.isFinite(meta.score))
      .map(({ exam, meta }) => {
        const stamp = exam.latestAttempt?.submittedAt || exam.latestAttempt?.startedAt || exam.startAt || exam.createdAt;
        return {
          stamp: stamp ? new Date(stamp).getTime() : 0,
          label: stamp ? formatDate(stamp, 'Exam') : 'Exam',
          score: meta.score
        };
      })
      .sort((a, b) => a.stamp - b.stamp)
      .slice(-10);
  }, [practiceExamItems]);

  const statusBreakdown = useMemo(() => {
    const open = Math.max(0, practiceStats.total - practiceStats.completed - practiceStats.upcoming - practiceStats.inProgress - practiceStats.missed);
    return [
      { label: 'Completed', value: practiceStats.completed, color: '#16a34a' },
      { label: 'Upcoming', value: practiceStats.upcoming, color: '#d97706' },
      { label: 'In progress', value: practiceStats.inProgress, color: '#1d4ed8' },
      { label: 'Missed', value: practiceStats.missed, color: '#ef4444' },
      { label: 'Open', value: open, color: '#0891b2' }
    ];
  }, [practiceStats]);

  const statusTotal = statusBreakdown.reduce((sum, item) => sum + item.value, 0);

  const filteredPracticeItems = useMemo(() => {
    const query = practiceSearch.trim().toLowerCase();
    return practiceExamItems.filter(({ exam, meta }) => {
      if (practiceFilter === 'completed' && !meta.submitted) return false;
      if (practiceFilter === 'upcoming' && meta.status !== 'Upcoming') return false;
      if (practiceFilter === 'in_progress' && !meta.inProgress) return false;
      if (practiceFilter === 'missed' && meta.status !== 'Missed') return false;
      if (query && !`${exam.name || ''} ${meta.status}`.toLowerCase().includes(query)) return false;
      if (practiceFromDate) {
        const stamp = meta.startDate || (exam.latestAttempt?.submittedAt ? new Date(exam.latestAttempt.submittedAt) : null) || (exam.createdAt ? new Date(exam.createdAt) : null);
        if (!stamp || stamp < startOfDay(practiceFromDate)) return false;
      }
      return true;
    });
  }, [practiceExamItems, practiceFilter, practiceSearch, practiceFromDate]);

  const practiceTotalPages = Math.max(1, Math.ceil(filteredPracticeItems.length / PRACTICE_PAGE_SIZE));
  const pagedPracticeItems = filteredPracticeItems.slice(
    (practicePage - 1) * PRACTICE_PAGE_SIZE,
    practicePage * PRACTICE_PAGE_SIZE
  );

  useEffect(() => {
    setPracticePage(1);
  }, [practiceFilter, practiceSearch, practiceFromDate]);

  useEffect(() => {
    if (practicePage > practiceTotalPages) setPracticePage(practiceTotalPages);
  }, [practicePage, practiceTotalPages]);

  // Check if there's an existing open or pending custom exam
  const hasOpenCustomExam = useMemo(() => {
    const now = new Date();
    return customExamItems.some(exam => {
      // If the latest attempt is terminal, this exam is done
      const latestAttempt = exam.attempts?.[exam.attempts.length - 1];
      if (isTerminalAttemptStatus(latestAttempt?.status)) return false;
      const startDate = exam.startAt ? new Date(exam.startAt) : null;
      const endDate = exam.endAt ? new Date(exam.endAt) : null;
      // If end date has passed, exam is expired
      if (endDate && now > endDate) return false;
      // Check if exam is pending (not started yet) or open
      if (startDate && now < startDate) return true;
      if (startDate && now >= startDate) return true;
      if (!startDate && !endDate) return true;
      return false;
    });
  }, [customExamItems]);

  const startExam = async (examId) => {
    if (!examId) return;
    setStartingExamId(examId);
    try {
      const { data } = await api.post(`/api/exams/${examId}/attempts`, {});
      const attemptId = data?.attempt?.id;
      if (attemptId) navigate(`/student/exams/take/${attemptId}`);
      else toast.error('Could not start exam');
    } catch (e) {
      const conflict = extractActiveConflict(e);
      if (conflict) setActiveConflict(conflict);
      else toast.error(e?.response?.data?.error || 'Could not start exam');
    } finally {
      setStartingExamId(null);
    }
  };

  const startPracticeNow = async (examId) => {
    if (!examId) return;
    setStartingExamId(examId);
    try {
      // Backend auto-reschedules student-created practice exams on attempt creation
      const { data } = await api.post(`/api/exams/${examId}/attempts`, {});
      const attemptId = data?.attempt?.id;
      if (attemptId) navigate(`/student/exams/take/${attemptId}`);
      else toast.error('Could not start exam');
    } catch (e) {
      const conflict = extractActiveConflict(e);
      if (conflict) setActiveConflict(conflict);
      else toast.error(e?.response?.data?.error || 'Could not start exam now');
    } finally {
      setStartingExamId(null);
    }
  };

  const deleteCustomExam = async (examId) => {
    try {
      await api.delete(`/api/exams/${examId}`);
      toast.success('Exam deleted');
      // Refresh exams list
      const obj = {};
      try {
        const { data } = await api.get('/api/exams/public');
        const allExams = data.exams || [];
        const examsByCourseMap = {};
        const studentExams = [];
        allExams.forEach(exam => {
          if (exam.createdById) {
            studentExams.push(exam);
          } else if (exam.courseId && enrolledCourseIds.includes(exam.courseId)) {
            if (!examsByCourseMap[exam.courseId]) {
              examsByCourseMap[exam.courseId] = [];
            }
            examsByCourseMap[exam.courseId].push(exam);
          }
        });
        enrolledCourseIds.forEach(cid => {
          obj[cid] = examsByCourseMap[cid] || [];
        });
        if (studentExams.length > 0) {
          const examIds = studentExams.map(e => e.id);
          try {
            const { data: attemptsData } = await api.get('/api/exams/attempts/me');
            const attempts = attemptsData?.attempts || [];
            const attemptsByExam = {};
            attempts.forEach(a => {
              if (examIds.includes(a.examId)) {
                if (!attemptsByExam[a.examId]) attemptsByExam[a.examId] = [];
                attemptsByExam[a.examId].push(a);
              }
            });
            studentExams.forEach(exam => {
              exam.attempts = attemptsByExam[exam.id] || [];
              exam.hasAttempts = (attemptsByExam[exam.id] || []).length > 0;
              exam.latestAttempt = (attemptsByExam[exam.id] || []).sort((a, b) => 
                new Date(b.startedAt || 0) - new Date(a.startedAt || 0)
              )[0];
            });
          } catch {}
          obj['_my_custom'] = studentExams;
        }
      } catch {}
      setExamsByCourse(obj);
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to delete exam');
    }
  };

  const onGeneratePractice = async (values) => {
    try {
      setPracticeSubmitting(true);
      setPracticeError('');
      const payload = {
        courseId: values.courseId || undefined,
        volumeId: values.volumeId || undefined,
        moduleId: values.moduleId || undefined,
        questionType: values.questionType || undefined,
        difficulty: values.difficulty || undefined,
        questionCount: Number(values.questionCount),
        timeLimitMinutes: values.timeLimitMinutes ? Number(values.timeLimitMinutes) : undefined,
        name: values.name || undefined
      };
      const { data } = await api.post('/api/exams/practice', payload);
      const examId = data?.examId;
      if (!examId) {
        const message = 'Practice exam could not be created. Adjust your selections and try again.';
        setPracticeError(message);
        toast.error(message);
        return;
      }
      const attemptRes = await api.post(`/api/exams/${examId}/attempts`, {});
      const attemptId = attemptRes?.data?.attempt?.id;
      if (attemptId) {
        setPracticeOpen(false);
        setPracticeError('');
        practiceForm.reset();
        navigate(`/student/exams/take/${attemptId}`);
        return;
      }
      const message = 'Practice exam was created but could not be started. Please try again.';
      setPracticeError(message);
      toast.error(message);
    } catch (e) {
      const conflict = extractActiveConflict(e);
      if (conflict) {
        setPracticeOpen(false);
        setActiveConflict(conflict);
      } else {
        const message = e?.response?.data?.error || e?.message || 'Could not generate practice exam';
        setPracticeError(message);
        toast.error(message);
      }
    } finally {
      setPracticeSubmitting(false);
    }
  };

  const openCreateExamDialog = async () => {
    setCustomExamError('');
    setCustomExamOpen(true);
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    const studentName = currentUser?.name || currentUser?.firstName || 'Student';
    const nextExamNum = practiceExamCount + 1;
    const autoName = `${studentName} Practice Exam #${nextExamNum}`;
    const firstCourse = enrolled?.[0]?.courseId;
    const firstCourseLevel = enrolled?.[0]?.level;
    const defaultType = getDefaultQuestionType(firstCourseLevel);
    customExamForm.resetFields();
    customExamForm.setFieldsValue({
      name: autoName,
      courseId: firstCourse,
      questionType: defaultType,
      volumeIds: [],
      difficulties: [],
      questionCount: 20,
      timeLimitMinutes: 60,
      startAt: undefined,
      endAt: undefined
    });
    setSelectedCourseLevel(firstCourseLevel || null);
    setTopics([]);
    if (firstCourse) {
      try {
        const { data } = await api.get(`/api/learning/courses/${firstCourse}/detail`);
        const studentPathwayId = currentUser?.pathwayVolumeId;
        const nextVolumes = (data?.volumes || [])
          .filter(volume => {
            if (!volume.isPathway) return true;
            if (!studentPathwayId) return true;
            return volume.id === studentPathwayId;
          })
          .map((volume) => ({
            id: volume.id,
            name: volume.name,
            isPathway: volume.isPathway || false,
            order: volume.order ?? volume.orderNo ?? null
          }));
        const allowedVolumeIds = new Set(nextVolumes.map(v => v.id));
        const nextTopics = (data?.modules || [])
          .filter(module => !module.volumeId || allowedVolumeIds.has(module.volumeId))
          .flatMap((module) =>
            (module.topics || []).map((topic) => ({
              id: topic.id,
              name: topic.name,
              moduleId: module.id || topic.moduleId,
              moduleName: module.name || null,
              moduleNumber: topic.moduleNumber,
              volumeId: module.volumeId || null
            }))
          );
        setVolumes(nextVolumes);
        setTopics(nextTopics);
      } catch {
        setVolumes([]);
        setTopics([]);
      }
    } else {
      setVolumes([]);
      setTopics([]);
    }
  };

  const primaryAction = (exam, meta) => {
    if (meta.submitted) {
      return (
        <UiButton
          className="premium-result-action"
          onClick={() => navigate(`/student/exams/result/${exam.latestAttempt.id}`)}
        >
          <Trophy className="h-4 w-4" />
          View Results
          <ArrowUpRight className="h-4 w-4" />
        </UiButton>
      );
    }

    if (meta.status === 'Missed') {
      return (
        <UiButton variant="outline" disabled className="premium-missed-action">
          <XCircle className="h-4 w-4" />
          Missed
        </UiButton>
      );
    }

    const isPending = meta.status === 'Upcoming';
    const loading = startingExamId === exam.id;
    return (
      <UiButton
        className="premium-start-action"
        disabled={loading}
        onClick={() => (isPending ? startPracticeNow(exam.id) : startExam(exam.id))}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : meta.inProgress ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        {loading ? 'Starting...' : isPending ? 'Start now' : meta.inProgress ? 'Continue Exam' : 'Take Exam'}
      </UiButton>
    );
  };

  return (
    <div className="premium-practice-page">
      <section className="premium-practice-hero">
        <div className="premium-practice-hero-copy">
          <span className="premium-practice-eyebrow">
            <BookOpenCheck className="h-4 w-4" />
            Exams &amp; Practice
          </span>
          <h1 className="font-academic-heading">Practice Questions</h1>
          <p>Build focused practice exams, review your performance and strengthen the areas that matter most.</p>
          {!hasOpenCustomExam ? (
            <div className="flex flex-wrap items-center gap-3">
              <UiButton className="premium-generate-action" onClick={openCreateExamDialog}>
                <Plus className="h-4 w-4" />
                Generate Practice Exam
              </UiButton>
              <UiButton
                variant="outline"
                className="h-10 rounded-xl border-[#cbd5e1] bg-white text-[#102540] hover:bg-[#f8fafc]"
                onClick={() => {
                  practiceForm.reset();
                  setPracticeError('');
                  setPracticeOpen(true);
                }}
              >
                <Sparkles className="h-4 w-4 text-[#d4a72c]" />
                Quick practice
              </UiButton>
            </div>
          ) : (
            <div className="premium-open-notice">
              <Clock3 className="h-4 w-4" />
              Complete or delete your pending exam to create a new one.
            </div>
          )}
        </div>
        <div className="premium-hero-visual" aria-hidden="true">
          <div className="premium-hero-orbit premium-hero-orbit-one" />
          <div className="premium-hero-orbit premium-hero-orbit-two" />
          <div className="premium-hero-seal">
            <LineChart className="h-9 w-9" />
          </div>
          <div className="premium-hero-float premium-hero-float-top">
            <TrendingUp className="h-4 w-4" />
            Track progress
          </div>
          <div className="premium-hero-float premium-hero-float-bottom">
            <Sparkles className="h-4 w-4" />
            Exam-ready practice
          </div>
        </div>
      </section>

      <section className="premium-practice-stats" aria-label="Practice exam statistics">
        {[
          { label: 'Total Practice Exams', value: practiceStats.total, icon: LayoutGrid, tone: 'navy', detail: 'Across your enrolled course' },
          { label: 'Completed Exams', value: practiceStats.completed, icon: CheckCircle2, tone: 'green', detail: practiceStats.total > 0 ? `${Math.round((practiceStats.completed / practiceStats.total) * 100)}% completion rate` : 'No completed exams yet' },
          { label: 'Upcoming Exams', value: practiceStats.upcoming, icon: CalendarDays, tone: 'gold', detail: practiceStats.upcoming > 0 ? 'Scheduled ahead' : 'Nothing scheduled ahead' },
          { label: 'Average Score', value: practiceStats.averageScore == null ? '—' : `${practiceStats.averageScore}%`, icon: Trophy, tone: 'blue', detail: practiceStats.completed > 0 ? `Across ${practiceStats.completed} completed exam${practiceStats.completed === 1 ? '' : 's'}` : 'No score available yet' }
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <UiCard key={stat.label} className={`premium-stat-card premium-stat-${stat.tone}`}>
              <div className="premium-stat-icon"><Icon className="h-5 w-5" /></div>
              <div className="premium-stat-copy">
                <span>{stat.label}</span>
                <strong>{stat.value}</strong>
                <small>{stat.detail}</small>
              </div>
            </UiCard>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.6fr_1fr]" aria-label="Practice performance analytics">
        <UiCard className="border-border bg-white shadow-milven">
          <div className="p-5">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#102540]">Score trend</p>
                <p className="text-[11px] text-muted-foreground">Your last completed practice exams against the 70% target</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            {scoreTrend.length >= 2 ? (
              <MilvenChart
                type="area"
                height={180}
                ariaLabel="Practice exam score trend"
                series={[
                  { name: 'Score', data: scoreTrend.map(item => item.score) },
                  { name: 'Target', data: scoreTrend.map(() => 70) }
                ]}
                options={{
                  colors: ['#1d4ed8', '#16a34a'],
                  stroke: { width: [2.5, 2], curve: 'straight', dashArray: [0, 5] },
                  fill: {
                    type: ['gradient', 'solid'],
                    gradient: { shadeIntensity: 1, opacityFrom: 0.3, opacityTo: 0.02, stops: [0, 100] },
                    opacity: [0.35, 0]
                  },
                  markers: { size: 3.5, strokeWidth: 2, hover: { size: 6 } },
                  xaxis: {
                    categories: scoreTrend.map(item => item.label),
                    labels: { style: { fontSize: '10px', colors: '#94a3b8' } },
                    axisBorder: { show: false },
                    axisTicks: { show: false }
                  },
                  yaxis: { min: 0, max: 100, labels: { formatter: value => `${Math.round(value)}%`, style: { fontSize: '10px', colors: '#94a3b8' } } },
                  legend: { position: 'bottom', horizontalAlign: 'left', markers: { size: 5 }, itemMargin: { horizontal: 10 } },
                  tooltip: { y: { formatter: value => `${value}%` } }
                }}
              />
            ) : (
              <div className="flex h-[180px] flex-col items-center justify-center gap-2 text-center">
                <TrendingUp className="h-6 w-6 text-[#cbd5e1]" />
                <p className="text-xs text-muted-foreground">Complete at least two practice exams to see your score trend.</p>
              </div>
            )}
          </div>
        </UiCard>

        <UiCard className="border-border bg-white shadow-milven">
          <div className="p-5">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#102540]">Exam status</p>
                <p className="text-[11px] text-muted-foreground">A live breakdown of your practice library</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#f5f3ff] text-[#7c3aed]">
                <LayoutGrid className="h-4 w-4" />
              </span>
            </div>
            {statusTotal > 0 ? (
              <MilvenChart
                type="donut"
                height={180}
                ariaLabel="Practice exam status breakdown"
                series={statusBreakdown.filter(item => item.value > 0).map(item => item.value)}
                options={{
                  labels: statusBreakdown.filter(item => item.value > 0).map(item => item.label),
                  colors: statusBreakdown.filter(item => item.value > 0).map(item => item.color),
                  stroke: { width: 2, colors: ['#ffffff'] },
                  legend: { position: 'bottom', fontSize: '11px', markers: { size: 5 }, itemMargin: { horizontal: 8 } },
                  plotOptions: {
                    pie: {
                      donut: {
                        size: '68%',
                        labels: {
                          show: true,
                          name: { fontSize: '11px', color: '#64748b' },
                          value: { fontSize: '20px', fontWeight: 700, color: '#102540' },
                          total: { show: true, label: 'Practice exams', fontSize: '11px', color: '#64748b' }
                        }
                      }
                    }
                  },
                  tooltip: { y: { formatter: value => `${value} exam${value === 1 ? '' : 's'}` } }
                }}
              />
            ) : (
              <div className="flex h-[180px] flex-col items-center justify-center gap-2 text-center">
                <Trophy className="h-6 w-6 text-[#cbd5e1]" />
                <p className="text-xs text-muted-foreground">Your status breakdown appears once you create a practice exam.</p>
              </div>
            )}
          </div>
        </UiCard>
      </section>

      <section className="premium-practice-library">
        <div className="premium-library-heading">
          <div>
            <span className="premium-practice-eyebrow premium-eyebrow-dark">
              <BookOpenCheck className="h-4 w-4" />
              Practice library
            </span>
            <h2>My Practice Exams</h2>
            <p>Review completed exams, continue active sessions or begin a new focused practice set.</p>
          </div>
          <Badge className="premium-library-count">{filteredPracticeItems.length} exam{filteredPracticeItems.length === 1 ? '' : 's'}</Badge>
        </div>

        <div className="premium-exam-controls">
          <div className="premium-search-field">
            <Search className="h-4 w-4" />
            <UiInput
              value={practiceSearch}
              onChange={(event) => setPracticeSearch(event.target.value)}
              placeholder="Search practice exams..."
              aria-label="Search practice exams"
            />
          </div>
          <div className="premium-date-field">
            <MilvenDatePicker
              value={practiceFromDate}
              onChange={setPracticeFromDate}
              placeholder="From date"
              className="h-[38px] text-[13px]"
              aria-label="Filter practice exams from date"
            />
          </div>
          <ToggleGroup
            type="single"
            value={practiceFilter}
            onValueChange={(value) => value && setPracticeFilter(value)}
            className="premium-filter-group"
            aria-label="Filter practice exams"
          >
            {PRACTICE_FILTERS.map((filter) => (
              <ToggleGroupItem key={filter.value} value={filter.value} className="premium-filter-item">
                {filter.label}
                <span>{practiceFilterCounts[filter.value] ?? 0}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {loading ? (
          <div className="premium-exam-grid">
            {[0, 1, 2].map((item) => (
              <UiCard key={item} className="premium-exam-card premium-exam-skeleton">
                <div className="premium-exam-card-top">
                  <Skeleton className="h-11 w-11 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-10 w-36 rounded-xl" />
              </UiCard>
            ))}
          </div>
        ) : filteredPracticeItems.length === 0 ? (
          <UiCard className="premium-empty-card">
            <div className="premium-empty-icon"><Trophy className="h-7 w-7" /></div>
            <h3>{practiceExamItems.length === 0 ? 'No practice exams yet' : 'No exams match your filters'}</h3>
            <p>
              {practiceExamItems.length === 0
                ? 'Create your first focused practice exam and start building exam confidence.'
                : 'Try a different search term or select another status filter.'}
            </p>
            {practiceExamItems.length === 0 && !hasOpenCustomExam && (
              <UiButton className="premium-generate-action" onClick={openCreateExamDialog}>
                <Plus className="h-4 w-4" />
                Generate Practice Exam
              </UiButton>
            )}
          </UiCard>
        ) : (
          <div className="premium-exam-grid">
            {pagedPracticeItems.map(({ exam, meta }) => {
              const StatusIcon = meta.submitted ? CheckCircle2 : meta.status === 'Missed' ? XCircle : meta.status === 'Upcoming' ? Clock3 : Play;
              const courseName = (enrolled || []).find(course => course.courseId === exam.courseId)?.name || 'Practice examination';
              return (
                <UiCard key={exam.id} className={`premium-exam-card premium-exam-${meta.statusTone}`}>
                  <div className="premium-exam-card-top">
                    <div className="premium-exam-mark">
                      <FileTextOutlined />
                    </div>
                    <div className="premium-exam-title">
                      <h3>{exam.name}</h3>
                      <span>{courseName}</span>
                    </div>
                    <Badge className={`premium-status-badge premium-status-${meta.statusTone}`}>
                      <StatusIcon className="h-3.5 w-3.5" />
                      {meta.status}
                    </Badge>
                  </div>

                  <div className="premium-exam-meta">
                    <div>
                      <CalendarDays className="h-4 w-4" />
                      <span>Starts</span>
                      <strong>{formatPracticeDateTime(meta.startDate)}</strong>
                    </div>
                    <div>
                      <Clock3 className="h-4 w-4" />
                      <span>Ends</span>
                      <strong>{formatPracticeDateTime(meta.endDate)}</strong>
                    </div>
                    <div>
                      <Timer className="h-4 w-4" />
                      <span>Duration</span>
                      <strong>{meta.duration ? `${meta.duration} min` : 'Not set'}</strong>
                    </div>
                  </div>

                  {meta.submitted && (
                    <div className="premium-score-panel">
                      <div className="premium-score-copy">
                        <span>Your score</span>
                        <strong>{meta.score}%</strong>
                      </div>
                      <div
                        className="premium-score-track"
                        role="progressbar"
                        aria-label={`Score ${meta.score}%`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={meta.score}
                      >
                        <span style={{ width: `${Math.min(100, Math.max(0, meta.score))}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="premium-exam-footer">
                    <div className="premium-exam-note">
                      {meta.inProgress ? 'Session in progress' : meta.submitted ? 'Review answers and explanations' : meta.status === 'Missed' ? 'Availability window closed' : 'Ready when you are'}
                    </div>
                    <div className="premium-exam-actions">
                      {meta.canDelete && (
                        <Popconfirm
                          title="Delete this exam?"
                          description="This action cannot be undone."
                          onConfirm={() => deleteCustomExam(exam.id)}
                          okText="Yes"
                          cancelText="No"
                        >
                          <UiButton variant="ghost" size="icon" className="premium-delete-action" aria-label="Delete practice exam">
                            <Trash2 className="h-4 w-4" />
                          </UiButton>
                        </Popconfirm>
                      )}
                      {primaryAction(exam, meta)}
                    </div>
                  </div>
                </UiCard>
              );
            })}
          </div>
        )}

        {practiceTotalPages > 1 && (
          <div className="premium-pagination">
            <UiButton
              variant="outline"
              size="sm"
              disabled={practicePage <= 1}
              onClick={() => setPracticePage(page => Math.max(1, page - 1))}
            >
              Previous
            </UiButton>
            <span>Page {practicePage} of {practiceTotalPages}</span>
            <UiButton
              variant="outline"
              size="sm"
              disabled={practicePage >= practiceTotalPages}
              onClick={() => setPracticePage(page => Math.min(practiceTotalPages, page + 1))}
            >
              Next
            </UiButton>
          </div>
        )}
      </section>
      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="icon-badge-sm icon-badge-blue">
              <FileTextOutlined />
            </div>
            <span>Generate Practice Exam</span>
          </div>
        }
        open={practiceOpen}
        onCancel={() => { setPracticeOpen(false); setPracticeError(''); practiceForm.reset(); }}
        onOk={() => practiceForm.handleSubmit(onGeneratePractice)()}
        okText="Start Exam"
        confirmLoading={practiceSubmitting}
        destroyOnClose
        className="modern-modal"
      >
        <ModalInlineError message={practiceError} />
        <RhfForm {...practiceForm}>
          <form onSubmit={practiceForm.handleSubmit(onGeneratePractice)} className="space-y-4">
            <FormField
              control={practiceForm.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <UiInput placeholder="Optional" {...field} value={field.value || ''} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={practiceForm.control}
              name="courseId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Course</FormLabel>
                  <FormControl>
                    <SearchableSelect
                      options={(enrolled || []).map(c => ({ value: c.courseId, label: c.name }))}
                      value={field.value}
                      onValueChange={field.onChange}
                      placeholder="All enrolled courses"
                      searchPlaceholder="Search courses…"
                      emptyText="No enrolled courses found"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={practiceForm.control}
              name="difficulty"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Difficulty</FormLabel>
                  <FormControl>
                    <SearchableSelect
                      options={[
                        { value: 'EASY', label: 'Easy' },
                        { value: 'MEDIUM', label: 'Medium' },
                        { value: 'HARD', label: 'Hard' }
                      ]}
                      value={field.value}
                      onValueChange={field.onChange}
                      placeholder="Any difficulty"
                      searchPlaceholder="Search difficulty…"
                      emptyText="No difficulty found"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={practiceForm.control}
                name="questionCount"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>No of Questions</FormLabel>
                    <FormControl>
                      <UiInput
                        type="number"
                        min={1}
                        max={200}
                        {...field}
                        onChange={(event) => field.onChange(event.target.value === '' ? '' : Number(event.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={practiceForm.control}
                name="timeLimitMinutes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Time Limit (minutes)</FormLabel>
                    <FormControl>
                      <UiInput
                        type="number"
                        min={5}
                        max={600}
                        {...field}
                        onChange={(event) => field.onChange(event.target.value === '' ? '' : Number(event.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
          </form>
        </RhfForm>
      </Modal>

      <Modal
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="icon-badge-sm icon-badge-orange">
              <PlusOutlined />
            </div>
            <span>Create Practice Exam</span>
          </div>
        }
        open={customExamOpen}
        onCancel={() => {
          setCustomExamOpen(false);
          setCustomExamError('');
          customExamForm.resetFields();
          setVolumes([]);
          setTopics([]);
          setSelectedCourseLevel(null);
        }}
        onOk={() => customExamForm.submit()}
        okText="Create Exam"
        confirmLoading={customExamSubmitting}
        destroyOnClose
        width={560}
        className="modern-modal practice-exam-modal"
        okButtonProps={{ 
          style: {}
        }}
        cancelButtonProps={{ style: { borderRadius: 10 } }}
      >
        <Form
          layout="vertical"
          form={customExamForm}
          onValuesChange={() => { if (customExamError) setCustomExamError(''); }}
          onFinish={async (values) => {
            try {
              // Double-check if there's an open custom exam before submitting
              if (hasOpenCustomExam) {
                const message = 'You already have an open or pending custom exam. Please complete or delete it before creating a new one.';
                setCustomExamError(message);
                toast.warning(message);
                return;
              }
              setCustomExamError('');
              setCustomExamSubmitting(true);
              const selectedVolumeIds = Array.isArray(values.volumeIds) ? values.volumeIds : [];
              const derivedTopicIds = selectedVolumeIds.length > 0
                ? topics
                    .filter(t => selectedVolumeIds.map(String).includes(String(t.volumeId || '')))
                    .map(t => t.id)
                : [];
              const topicIds = derivedTopicIds.length > 0 ? derivedTopicIds : undefined;
              // Student-created exams should always be COURSE type, topicIds are just filters
              // Auto-generate exam name from student name + exam number
              const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
              const studentName = currentUser?.name || currentUser?.firstName || 'Student';
              const examName = `${studentName} Practice Exam #${practiceExamCount + 1}`;
              // Calculate start and end times: default to now if no start time specified
              const startAt = values.startAt ? dayjs(values.startAt) : dayjs();
              const endAt = startAt.add(Number(values.timeLimitMinutes), 'minute');
              const res = await api.post('/api/exams/custom', {
                name: examName,
                timeLimitMinutes: Number(values.timeLimitMinutes),
                questionCount: Number(values.questionCount),
                examType: 'COURSE',
                courseId: values.courseId,
                topicIds: topicIds,
                difficulties: values.difficulties && values.difficulties.length > 0 ? values.difficulties : undefined,
                questionType: values.questionType || 'ANY',
                startAt: startAt.toISOString(),
                endAt: endAt.toISOString()
              });
              const examId = res?.data?.exam?.id;
              if (!examId) throw new Error('Exam not created');
              toast.success('Custom exam created successfully');
              setCustomExamOpen(false);
              setCustomExamError('');
              customExamForm.resetFields();
              setTopics([]);
              await loadExams();
            } catch (e) {
              const conflict = extractActiveConflict(e);
              if (conflict) {
                setCustomExamOpen(false);
                setActiveConflict(conflict);
              } else {
                const message = e?.response?.data?.error || e?.message || 'Failed to create exam';
                setCustomExamError(message);
                toast.error(message);
              }
            } finally {
              setCustomExamSubmitting(false);
            }
          }}
          initialValues={{ 
            questionCount: 20, 
            timeLimitMinutes: 60, 
            difficulties: [],
            questionType: 'MCQ'
          }}
        >
          <ModalInlineError message={customExamError} />
          <Form.Item name="courseId" label="Course" rules={[{ required: true }]}>
            <Select
              placeholder="Select course"
              options={(enrolled || [])
                .slice()
                .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                .map(c => ({ value: c.courseId, label: c.name }))}
              showSearch
              optionFilterProp="label"
              onChange={async (courseId) => {
                customExamForm.setFieldsValue({ volumeIds: [] });
                const course = (enrolled || []).find(c => c.courseId === courseId);
                const level = course?.level;
                const defaultType = getDefaultQuestionType(level);
                setSelectedCourseLevel(level || null);
                customExamForm.setFieldsValue({ questionType: defaultType });
                if (courseId) {
                  try {
                    const { data } = await api.get(`/api/learning/courses/${courseId}/detail`);
                    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
                    const studentPathwayId = currentUser?.pathwayVolumeId;
                    const nextVolumes = (data?.volumes || [])
                      .filter(volume => {
                        if (!volume.isPathway) return true;
                        if (!studentPathwayId) return true;
                        return volume.id === studentPathwayId;
                      })
                      .map((volume) => ({
                        id: volume.id,
                        name: volume.name,
                        isPathway: volume.isPathway || false,
                        order: volume.order ?? volume.orderNo ?? null
                      }));
                    const allowedVolumeIds = new Set(nextVolumes.map(v => v.id));
                    const nextTopics = (data?.modules || [])
                      .filter(module => !module.volumeId || allowedVolumeIds.has(module.volumeId))
                      .flatMap((module) =>
                        (module.topics || []).map((topic) => ({
                          id: topic.id,
                          name: topic.name,
                          moduleId: module.id || topic.moduleId,
                          moduleName: module.name || null,
                          moduleNumber: topic.moduleNumber,
                          volumeId: module.volumeId || null
                        }))
                      );
                    setVolumes(nextVolumes);
                    setTopics(nextTopics);
                  } catch {
                    setVolumes([]);
                    setTopics([]);
                  }
                } else {
                  setVolumes([]);
                  setTopics([]);
                  setSelectedCourseLevel(null);
                }
              }}
            />
          </Form.Item>
          <Form.Item name="volumeIds" label="Volume(s)">
            <Select
              mode="multiple"
              allowClear
              placeholder="Select one or more volumes"
              options={volumes.map((volume) => ({ value: volume.id, label: volume.description ? `${volume.name} - ${volume.description}` : volume.name }))}
              disabled={volumes.length === 0}
            />
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="questionType" label="Question Type" rules={[{ required: true }]}>
                <Select
                  placeholder="Question type"
                  options={questionTypeOptions}
                  disabled={!selectedCourseLevel}
                />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="difficulties" label="Difficulty">
                <Select
                  mode="multiple"
                  allowClear
                  placeholder="Select difficulties (optional)"
                  options={[
                    { label: 'Easy', value: 'EASY' },
                    { label: 'Medium', value: 'MEDIUM' },
                    { label: 'Hard', value: 'HARD' }
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Form.Item name="questionCount" label="Number of Questions" rules={[{ required: true, message: 'Enter question count' }]}>
                <InputNumber min={1} max={200} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="timeLimitMinutes" label="Time Limit (min)" rules={[{ required: true, message: 'Enter time limit' }]}>
                <InputNumber min={5} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item 
            name="startAt" 
            label="Exam Start Time" 
            help="Optional: when you want to start taking this exam. End time will be calculated automatically based on time limit."
          >
            <DatePicker 
              showTime={{ format: 'HH:mm' }}
              format={DAYJS_DATE_TIME_FORMAT}
              style={{ width: '100%' }}
              disabledDate={(current) => current && current < dayjs().startOf('day')}
            />
          </Form.Item>
        </Form>
      </Modal>

      <ActiveExamConflictModal
        open={Boolean(activeConflict)}
        conflict={activeConflict}
        onClose={() => setActiveConflict(null)}
        onCancelled={() => { setActiveConflict(null); loadExams?.(); }}
      />
    </div>
  );
}

