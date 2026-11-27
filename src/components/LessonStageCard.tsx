import React, { useState } from 'react';
import { Clock, MessageSquareQuote, Sparkles, BookOpen, Layers } from 'lucide-react';
import { LessonStagePlan } from '../types/math';

interface LessonStageCardProps {
  lessonPlan?: LessonStagePlan;
  topicLabel: string;
  grade: number;
}

export const LessonStageCard: React.FC<LessonStageCardProps> = ({
  lessonPlan,
  topicLabel,
  grade,
}) => {
  const [activeStage, setActiveStage] = useState<1 | 2 | 3 | 4>(1);

  // Fallback defaults matching the user's exact specification & screenshot
  const plan: LessonStagePlan = lessonPlan || {
    warmup: {
      duration: '5 - 7 phút',
      title: 'Chặng 1: Khởi động - Tình huống mâu thuẫn thực tế',
      teacherActivity: `Chiếu hình ảnh hoặc nêu tình huống thực tế đời sống liên quan đến ${topicLabel || 'bài học'}. Đặt câu hỏi kích thích tư duy.`,
      studentActivity: 'Quan sát, phát hiện vấn đề cần giải quyết, nảy sinh nhu cầu học tập kiến thức mới.',
      teacherDialogue: `"Các em hãy quan sát tình huống thực tế này. Làm thế nào để giải quyết vấn đề nhanh và chính xác nhất? Chúng ta cùng nhau khám phá quy luật toán học hôm nay nhé!"`,
    },
    knowledgeFormation: {
      duration: '12 - 15 phút',
      title: 'Chặng 2: Hình thành kiến thức mới - Khám phá quy luật',
      teacherActivity: 'Dẫn dắt học sinh khám phá mối liên hệ toán học, chuẩn hóa định lý và các công thức trọng tâm theo chuẩn GDPT 2018.',
      studentActivity: 'Phát biểu dự đoán, trao đổi nhóm, ghi chép định lý và công thức cốt lõi vào vở.',
      keyConcepts: [
        'Nhận diện mối quan hệ toán học nền tảng của bài toán.',
        'Quy tắc biến đổi tương đương và điều kiện xác định (ĐKXĐ).',
      ],
      teacherDialogue: `"Từ các quan sát vừa rồi, em hãy rút ra kết luận chung. Khi thay đổi đại lượng này, các đại lượng còn lại biến đổi ra sao?"`,
    },
    practice: {
      duration: '15 - 20 phút',
      title: 'Chặng 3: Luyện tập - Từng bước tư duy gợi mở (Socratic)',
      teacherActivity: 'Chia bài toán thành các chặng tư duy nhỏ, đặt câu hỏi gợi mở từ dễ đến khó và hỗ trợ khi học sinh gặp vướng mắc.',
      studentActivity: 'Tự suy luận trả lời từng bước, đối chiếu kết quả, phát hiện và sửa chữa sai sót.',
    },
    application: {
      duration: '5 - 8 phút',
      title: 'Chặng 4: Vận dụng & Mở rộng - Kết nối thực tiễn',
      teacherActivity: 'Gợi ý ứng dụng thực tiễn trong đời sống, giao nhiệm vụ tìm tòi mở rộng ngoài giờ học.',
      studentActivity: 'Liên hệ bài toán với các hiện tượng thực tế, giải quyết tình huống thực tiễn được giao.',
      realWorldApplication: 'Vận dụng công thức và định lý vừa học để giải quyết các bài toán thực tế trong đời sống và kỹ thuật.',
    },
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden transition-all">
      {/* Stage Selection Tabs */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          <Layers className="w-4 h-4 text-indigo-600" />
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            Tiến Trình Dạy Học (CV 5512 - GDPT 2018)
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {[
            { id: 1 as const, label: '1. Khởi động' },
            { id: 2 as const, label: '2. Kiến thức mới' },
            { id: 3 as const, label: '3. Luyện tập' },
            { id: 4 as const, label: '4. Vận dụng' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveStage(tab.id)}
              className={`px-3 py-1 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                activeStage === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-white hover:bg-slate-200/70 text-slate-600 border border-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-4">
        {/* Stage 1: Warmup (Exact view from the user's screenshot) */}
        {activeStage === 1 && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Stage Title and Duration Badge */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm shrink-0">
                  1
                </div>
                <h3 className="text-base sm:text-lg font-bold text-indigo-950">
                  {plan.warmup.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>{plan.warmup.duration}</span>
              </div>
            </div>

            {/* Two Column Activities: Teacher & Student */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Teacher Activity */}
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <span className="text-base">👨‍🏫</span>
                  <span>Hoạt động của Giáo viên:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">
                  {plan.warmup.teacherActivity}
                </p>
              </div>

              {/* Student Activity */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <span className="text-base">👦🎓</span>
                  <span>Hoạt động của Học sinh:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">
                  {plan.warmup.studentActivity}
                </p>
              </div>
            </div>

            {/* Teacher Dialogue Card */}
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/90 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <MessageSquareQuote className="w-4 h-4 text-amber-600" />
                <span>Lời thoại gợi ý của Giáo viên đứng lớp:</span>
              </div>
              <div className="border-l-3 border-amber-400 pl-3.5 py-0.5">
                <p className="text-xs sm:text-sm italic text-amber-950 font-medium leading-relaxed">
                  {plan.warmup.teacherDialogue}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Stage 2: Knowledge Formation */}
        {activeStage === 2 && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm shrink-0">
                  2
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {plan.knowledgeFormation.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>{plan.knowledgeFormation.duration}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <span>👨‍🏫</span>
                  <span>Hoạt động của Giáo viên:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.knowledgeFormation.teacherActivity}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <span>👦🎓</span>
                  <span>Hoạt động của Học sinh:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.knowledgeFormation.studentActivity}
                </p>
              </div>
            </div>

            {plan.knowledgeFormation.teacherDialogue && (
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/90 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                  <MessageSquareQuote className="w-4 h-4 text-amber-600" />
                  <span>Lời thoại gợi mở của Giáo viên:</span>
                </div>
                <div className="border-l-3 border-amber-400 pl-3.5 py-0.5">
                  <p className="text-xs sm:text-sm italic text-amber-950 font-medium leading-relaxed">
                    {plan.knowledgeFormation.teacherDialogue}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Stage 3: Practice */}
        {activeStage === 3 && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm shrink-0">
                  3
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {plan.practice.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>{plan.practice.duration}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <span>👨‍🏫</span>
                  <span>Hoạt động của Giáo viên:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.practice.teacherActivity}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <span>👦🎓</span>
                  <span>Hoạt động của Học sinh:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.practice.studentActivity}
                </p>
              </div>
            </div>

            <div className="p-3 bg-indigo-50/80 border border-indigo-200 rounded-xl text-xs text-indigo-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Các câu hỏi gợi mở tương tác và trắc nghiệm tư duy được sắp xếp theo từng bước ngay bên dưới.
              </span>
            </div>
          </div>
        )}

        {/* Stage 4: Application */}
        {activeStage === 4 && (
          <div className="space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 flex-wrap gap-2">
              <div className="flex items-center gap-3">
                <div className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-sm shrink-0">
                  4
                </div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {plan.application.title}
                </h3>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>{plan.application.duration}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/80 space-y-2">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-sm">
                  <span>👨‍🏫</span>
                  <span>Hoạt động của Giáo viên:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.application.teacherActivity}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                  <span>👦🎓</span>
                  <span>Hoạt động của Học sinh:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.application.studentActivity}
                </p>
              </div>
            </div>

            {plan.application.realWorldApplication && (
              <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200/90 space-y-1.5">
                <div className="flex items-center gap-2 text-purple-900 font-bold text-sm">
                  <BookOpen className="w-4 h-4 text-purple-600" />
                  <span>Ứng dụng thực tế đời sống:</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {plan.application.realWorldApplication}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
