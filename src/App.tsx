/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { ProgressBar } from './components/ProgressBar';
import { ProblemInputSection } from './components/ProblemInputSection';
import { SummaryCard } from './components/SummaryCard';
import { StepInteractiveCard } from './components/StepInteractiveCard';
import { FullSolutionCard } from './components/FullSolutionCard';
import { ReinforcementCard } from './components/ReinforcementCard';
import { LessonStageCard } from './components/LessonStageCard';
import { DocumentUploadModal } from './components/DocumentUploadModal';
import { ScratchpadModal } from './components/ScratchpadModal';
import { SampleProblemsModal } from './components/SampleProblemsModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { MathAnalysisResult, SessionHistoryItem, SampleProblem } from './types/math';
import { safeFetchJson } from './utils/api';
import confetti from 'canvas-confetti';

const STORAGE_KEY_HISTORY = 'toan_tung_buoc_sessions_v1';
const STORAGE_KEY_FONT_SCALE = 'toan_tung_buoc_font_scale_v1';
const MAX_HISTORY_ITEMS = 30;

export default function App() {
  // Core state
  const [grade, setGrade] = useState<number>(9);
  const [problemText, setProblemText] = useState<string>('');
  const [analysis, setAnalysis] = useState<MathAnalysisResult | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [history, setHistory] = useState<SessionHistoryItem[]>([]);
  const [fontScale, setFontScale] = useState<'14pt' | '16pt' | '18pt' | '20pt'>('14pt');
  const [appError, setAppError] = useState<string | null>(null);

  // Modals state
  const [isUploadOpen, setIsUploadOpen] = useState<boolean>(false);
  const [pastedUploadFile, setPastedUploadFile] = useState<File | null>(null);
  const [isScratchpadOpen, setIsScratchpadOpen] = useState<boolean>(false);
  const [isSamplesOpen, setIsSamplesOpen] = useState<boolean>(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState<boolean>(false);

  const analyzeAbortRef = useRef<AbortController | null>(null);

  // Apply font size directly to document root (rem scale) whenever fontScale changes
  useEffect(() => {
    const scaleMap: Record<string, string> = {
      '14pt': '18.66px',
      '16pt': '21.33px',
      '18pt': '24px',
      '20pt': '26.66px',
    };
    const targetSize = scaleMap[fontScale] || '18.66px';
    document.documentElement.style.fontSize = targetSize;
  }, [fontScale]);

  // Load saved preferences & history on mount; abort pending requests on unmount
  useEffect(() => {
    try {
      const savedScale = localStorage.getItem(STORAGE_KEY_FONT_SCALE);
      if (savedScale === '14pt' || savedScale === '16pt' || savedScale === '18pt' || savedScale === '20pt') {
        setFontScale(savedScale);
      } else if (savedScale === 'standard') {
        setFontScale('14pt');
      } else if (savedScale === 'large') {
        setFontScale('16pt');
      } else if (savedScale === 'extra') {
        setFontScale('18pt');
      }
    } catch (e) {
      console.error(e);
    }

    try {
      const saved = localStorage.getItem(STORAGE_KEY_HISTORY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setHistory(parsed.slice(0, MAX_HISTORY_ITEMS));
        }
      }
    } catch (e) {
      console.error('Failed to load session history:', e);
    }

    return () => {
      analyzeAbortRef.current?.abort();
    };
  }, []);

  const handleCycleFontScale = useCallback(() => {
    setFontScale((prev) => {
      const order: Array<'14pt' | '16pt' | '18pt' | '20pt'> = ['14pt', '16pt', '18pt', '20pt'];
      const nextScale = order[(order.indexOf(prev) + 1) % order.length];
      try {
        localStorage.setItem(STORAGE_KEY_FONT_SCALE, nextScale);
      } catch (e) {
        console.error(e);
      }
      return nextScale;
    });
  }, []);

  // Save history helper (functional update prevents stale closures; capped to MAX_HISTORY_ITEMS)
  const saveSession = useCallback(
    (updatedAnalysis: MathAnalysisResult, stepIdx: number, unlocked: boolean) => {
      const historyItem: SessionHistoryItem = {
        id: updatedAnalysis.id,
        title: updatedAnalysis.topicLabel || `Bài toán Lớp ${updatedAnalysis.grade}`,
        grade: updatedAnalysis.grade,
        topic: updatedAnalysis.topic,
        topicLabel: updatedAnalysis.topicLabel,
        problemSnippet: updatedAnalysis.rawInput.slice(0, 100),
        currentStepIndex: stepIdx,
        totalSteps: updatedAnalysis.steps.length,
        isCompleted: unlocked,
        createdAt: updatedAnalysis.createdAt,
        updatedAt: Date.now(),
        analysisData: updatedAnalysis,
      };

      setHistory((prevHistory) => {
        const existingIdx = prevHistory.findIndex((h) => h.id === updatedAnalysis.id);
        let newHistory: SessionHistoryItem[];
        if (existingIdx >= 0) {
          newHistory = [...prevHistory];
          newHistory[existingIdx] = historyItem;
        } else {
          newHistory = [historyItem, ...prevHistory].slice(0, MAX_HISTORY_ITEMS);
        }

        try {
          localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(newHistory));
        } catch (e) {
          console.warn('Storage quota exceeded, trimming oldest history entries:', e);
          try {
            localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(newHistory.slice(0, 10)));
          } catch {
            // Ignore storage errors in restricted contexts
          }
        }
        return newHistory;
      });
    },
    []
  );

  // Start analysis (cancels previous in-flight request to avoid race conditions)
  const handleStartAnalysis = async (customProblem?: string, sampleId?: string, overrideGrade?: number) => {
    const textToAnalyze = (customProblem ?? problemText).trim();
    if (!textToAnalyze) return;

    analyzeAbortRef.current?.abort();
    const controller = new AbortController();
    analyzeAbortRef.current = controller;

    const targetGrade = overrideGrade || grade;
    setAppError(null);
    setIsAnalyzing(true);
    try {
      const data = await safeFetchJson<MathAnalysisResult>('/api/math/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          problemText: textToAnalyze,
          grade: targetGrade,
          sampleId,
        }),
      });

      setAnalysis(data);
      setCurrentStepIndex(0);
      setIsUnlocked(false);

      if (data.isWellPosed) {
        saveSession(data, 0, false);
      }
    } catch (error: any) {
      if (error?.name === 'AbortError') return;
      console.error('Analysis error:', error);
      setAppError(error?.message || 'Không thể phân tích đề bài. Vui lòng thử lại.');
    } finally {
      if (analyzeAbortRef.current === controller) {
        setIsAnalyzing(false);
      }
    }
  };

  // Handle selecting a sample problem
  const handleSelectSample = (sample: SampleProblem) => {
    setGrade(sample.grade);
    setProblemText(sample.problemText);
    handleStartAnalysis(sample.problemText, sample.id, sample.grade);
  };

  // Handle OCR Recognized text from photo / document
  const handleRecognized = (text: string, estimatedGrade?: number) => {
    const effectiveGrade = estimatedGrade && estimatedGrade >= 1 && estimatedGrade <= 12 ? estimatedGrade : grade;
    setProblemText(text);
    if (estimatedGrade && estimatedGrade >= 1 && estimatedGrade <= 12) {
      setGrade(estimatedGrade);
    }
    // AUTO-START ANALYSIS IMMEDIATELY TO DISPLAY 4-CHẶNG LESSON PLAN
    handleStartAnalysis(text, undefined, effectiveGrade);
  };

  // Handle direct image paste from the main textarea -> open upload modal & immediately OCR
  const handlePasteImageFile = (file: File) => {
    setPastedUploadFile(file);
    setIsUploadOpen(true);
  };

  // Check current step answer
  const handleCheckStepAnswer = async (answer: string) => {
    if (!analysis) throw new Error('Không có bài toán nào');
    const currentStep = analysis.steps[currentStepIndex];

    const data = await safeFetchJson<{ isCorrect: boolean; verdict: string; feedback: string }>(
      '/api/math/check-step',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          problemText: analysis.formattedProblem,
          grade: analysis.grade,
          step: currentStep,
          studentAnswer: answer,
        }),
      }
    );

    if (data.isCorrect) {
      const updatedSteps = [...analysis.steps];
      updatedSteps[currentStepIndex] = {
        ...updatedSteps[currentStepIndex],
        status: 'completed',
        studentAnswer: answer,
        feedback: data.feedback,
        isCorrect: true,
      };

      const updatedAnalysis = { ...analysis, steps: updatedSteps };
      setAnalysis(updatedAnalysis);
      saveSession(updatedAnalysis, currentStepIndex, isUnlocked);
    }

    return {
      isCorrect: data.isCorrect,
      verdict: data.verdict,
      feedback: data.feedback,
    };
  };

  // Move to next step
  const handleNextStep = () => {
    if (!analysis) return;

    if (currentStepIndex + 1 < analysis.steps.length) {
      const nextIdx = currentStepIndex + 1;
      const updatedSteps = [...analysis.steps];
      updatedSteps[nextIdx] = { ...updatedSteps[nextIdx], status: 'active' };
      const updatedAnalysis = { ...analysis, steps: updatedSteps };
      setAnalysis(updatedAnalysis);
      setCurrentStepIndex(nextIdx);
      saveSession(updatedAnalysis, nextIdx, false);
    } else {
      // Completed all steps!
      setIsUnlocked(true);
      saveSession(analysis, currentStepIndex, true);
      confetti({
        particleCount: 120,
        spread: 90,
        origin: { y: 0.6 },
      });

      setTimeout(() => {
        document.getElementById('full-solution-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 300);
    }
  };

  // Force unlock solution
  const handleForceUnlock = () => {
    setIsUnlocked(true);
    if (analysis) {
      saveSession(analysis, currentStepIndex, true);
    }
    setTimeout(() => {
      document.getElementById('full-solution-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 200);
  };

  // Resume a session from history
  const handleSelectHistorySession = (session: SessionHistoryItem) => {
    setAppError(null);
    if (session.analysisData) {
      setGrade(session.grade);
      setProblemText(session.analysisData.rawInput);
      setAnalysis(session.analysisData);
      setCurrentStepIndex(session.currentStepIndex);
      setIsUnlocked(session.isCompleted);
    } else {
      setGrade(session.grade);
      setProblemText(session.problemSnippet);
      handleStartAnalysis(session.problemSnippet);
    }
  };

  // Clear all history (called after UI confirmation)
  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(STORAGE_KEY_HISTORY);
    } catch (e) {
      console.error(e);
    }
  };

  // Delete a single session from history
  const handleDeleteHistorySession = (sessionId: string) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== sessionId);
      try {
        localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  // Reset to input fresh problem
  const handleNewProblem = () => {
    analyzeAbortRef.current?.abort();
    setIsAnalyzing(false);
    setAppError(null);
    setAnalysis(null);
    setCurrentStepIndex(0);
    setIsUnlocked(false);
  };

  // Determine current stage for the progress bar
  const currentStage =
    !analysis
      ? 'read'
      : isUnlocked
      ? 'solution'
      : 'steps';

  const completedStepsCount = analysis
    ? analysis.steps.filter((s) => s.status === 'completed').length
    : 0;
  const totalStepsCount = analysis ? analysis.steps.length : 0;

  return (
    <div className={`min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-blue-200 selection:text-blue-900 font-scale-${fontScale}`}>
      {/* Navigation Header */}
      <Navbar
        onOpenScratchpad={() => setIsScratchpadOpen(true)}
        onOpenSamples={() => setIsSamplesOpen(true)}
        onOpenHistory={() => setIsHistoryOpen(true)}
        historyCount={history.length}
        onNewProblem={handleNewProblem}
        isStudying={!!analysis}
        fontScale={fontScale}
        onCycleFontScale={handleCycleFontScale}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* In-App Dismissible Error Banner (Replaces window.alert) */}
        {appError && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl text-xs sm:text-sm flex items-start justify-between gap-3 shadow-xs">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{appError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAppError(null)}
              className="p-1 rounded-lg hover:bg-rose-100 text-rose-600 transition-colors cursor-pointer shrink-0"
              title="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Progress Bar (Visible during study session) */}
        {analysis && (
          <ProgressBar
            currentStage={currentStage}
            currentStepIndex={currentStepIndex}
            totalSteps={totalStepsCount}
            isUnlocked={isUnlocked}
          />
        )}

        {/* View Mode 1: Initial Problem Input & Selection */}
        {!analysis ? (
          <ProblemInputSection
            grade={grade}
            onGradeChange={setGrade}
            problemText={problemText}
            onProblemTextChange={setProblemText}
            onStartAnalysis={() => handleStartAnalysis()}
            isLoading={isAnalyzing}
            onOpenUpload={() => setIsUploadOpen(true)}
            onPasteImageFile={handlePasteImageFile}
            onOpenSamples={() => setIsSamplesOpen(true)}
            onSelectSample={handleSelectSample}
          />
        ) : !analysis.isWellPosed ? (
          /* View Mode 2: Problem has validation / missing info issues */
          <div className="space-y-6">
            <ProblemInputSection
              grade={grade}
              onGradeChange={setGrade}
              problemText={problemText}
              onProblemTextChange={setProblemText}
              onStartAnalysis={() => handleStartAnalysis()}
              isLoading={isAnalyzing}
              onOpenUpload={() => setIsUploadOpen(true)}
              onPasteImageFile={handlePasteImageFile}
              onOpenSamples={() => setIsSamplesOpen(true)}
              onSelectSample={handleSelectSample}
              validationIssue={analysis.validationIssue}
              clarificationSuggestions={analysis.clarificationSuggestions}
            />
          </div>
        ) : (
          /* View Mode 3: Active Socratic Learning Session */
          <div className="space-y-6">
            {/* 4-Stage Pedagogical Lesson Plan (Chặng 1: Khởi động, Chặng 2: Kiến thức mới...) */}
            <LessonStageCard
              lessonPlan={analysis.lessonPlan}
              topicLabel={analysis.topicLabel}
              grade={analysis.grade}
            />

            {/* Summary & Original Problem */}
            <SummaryCard
              formattedProblem={analysis.formattedProblem}
              summary={analysis.summary}
              topicLabel={analysis.topicLabel}
              grade={analysis.grade}
            />

            {/* Active Pedagogical Step (One question at a time) */}
            {analysis.steps[currentStepIndex] && (
              <StepInteractiveCard
                key={`${analysis.id}-${currentStepIndex}`}
                step={analysis.steps[currentStepIndex]}
                stepIndex={currentStepIndex}
                totalSteps={totalStepsCount}
                onCheckAnswer={handleCheckStepAnswer}
                onNextStep={handleNextStep}
                onEditProblem={handleNewProblem}
                onOpenScratchpad={() => setIsScratchpadOpen(true)}
                grade={analysis.grade}
                problemText={analysis.formattedProblem}
              />
            )}

            {/* Full Solution (Locked or Unlocked) */}
            <FullSolutionCard
              fullSolution={analysis.fullSolution}
              isUnlocked={isUnlocked}
              onForceUnlock={handleForceUnlock}
              completedStepsCount={completedStepsCount}
              totalStepsCount={totalStepsCount}
            />

            {/* Reinforcement Card (Always accessible to deepen understanding) */}
            {analysis.reinforcement && (
              <ReinforcementCard
                reinforcement={analysis.reinforcement}
                onPracticeSimilar={(simProblem) => {
                  setProblemText(simProblem);
                  handleStartAnalysis(simProblem);
                }}
              />
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-1">
          <p className="font-bold text-slate-700">
            GỢI MỞ TỪNG BƯỚC – GIÁO VIÊN AI SƯ PHẠM K-12
          </p>
          <p className="text-[11px] text-slate-400">
            Ứng dụng hỗ trợ học sinh tự tư duy và làm chủ kiến thức theo chương trình GDPT Việt Nam.
          </p>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <DocumentUploadModal
        isOpen={isUploadOpen}
        onClose={() => {
          setIsUploadOpen(false);
          setPastedUploadFile(null);
        }}
        onRecognized={handleRecognized}
        currentGrade={grade}
        initialFile={pastedUploadFile}
        onInitialFileConsumed={() => setPastedUploadFile(null)}
      />

      <ScratchpadModal
        isOpen={isScratchpadOpen}
        onClose={() => setIsScratchpadOpen(false)}
      />

      <SampleProblemsModal
        isOpen={isSamplesOpen}
        onClose={() => setIsSamplesOpen(false)}
        onSelectProblem={handleSelectSample}
        currentGrade={grade}
      />

      <HistoryDrawer
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        sessions={history}
        onSelectSession={handleSelectHistorySession}
        onClearHistory={handleClearHistory}
        onDeleteSession={handleDeleteHistorySession}
      />
    </div>
  );
}
