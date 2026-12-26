import React, { useEffect } from 'react';
import {
  Home,
  Sparkles,
  Maximize2,
  Type,
  Printer,
  LayoutGrid,
  FolderOpen,
  Settings,
  Cpu,
  BookOpen,
  Eraser,
  CheckCircle2,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useStudioStore } from './store/useStudioStore';
import type { StudioModule } from './types/studio';
import { ToastContainer } from './components/ShellComponents';
import { HomeView } from './modules/home/HomeView';
import { ProjectsView } from './modules/projects/ProjectsView';
import { UpscaleView } from './modules/upscaling/UpscaleView';
import { EditorView } from './modules/editor/EditorView';
import { PrintView } from './modules/print/PrintView';
import { NestingView } from './modules/nesting/NestingView';
import { GenerationView } from './modules/generation/GenerationView';
import { ProvidersView } from './modules/providers/ProvidersView';
import { DeviceSetupView } from './modules/device-setup/DeviceSetupView';
import { ResourceLibraryView } from './modules/resource-library/ResourceLibraryView';
import { BackgroundRemovalView } from './modules/background-removal/BackgroundRemovalView';

const NAV_ITEMS: Array<{
  id: StudioModule;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'home', label: 'الرئيسية', icon: Home },
  { id: 'generation', label: 'توليد الصور', icon: Sparkles },
  { id: 'upscaling', label: 'تكبير وتحسين', icon: Maximize2 },
  { id: 'editor', label: 'النصوص والتصميم', icon: Type },
  { id: 'print', label: 'تجهيز الطباعة', icon: Printer },
  { id: 'nesting', label: 'صف وترتيب', icon: LayoutGrid },
  { id: 'background-removal', label: 'تفريغ الخلفية', icon: Eraser },
  { id: 'resource-library', label: 'مكتبة الخدمات', icon: BookOpen },
  { id: 'projects', label: 'مشاريعي', icon: FolderOpen },
];

export const App: React.FC = () => {
  const init = useStudioStore((s) => s.init);
  const activeModule = useStudioStore((s) => s.activeModule);
  const setModule = useStudioStore((s) => s.setModule);
  const activeProject = useStudioStore((s) => s.activeProject);
  const saveStatus = useStudioStore((s) => s.saveStatus);
  const loading = useStudioStore((s) => s.loading);

  useEffect(() => {
    void init();
  }, [init]);

  const renderContent = () => {
    switch (activeModule) {
      case 'home':
        return <HomeView />;
      case 'generation':
        return <GenerationView />;
      case 'upscaling':
        return <UpscaleView />;
      case 'editor':
        return <EditorView />;
      case 'print':
        return <PrintView />;
      case 'nesting':
        return <NestingView />;
      case 'background-removal':
        return <BackgroundRemovalView />;
      case 'projects':
        return <ProjectsView />;
      case 'resource-library':
        return <ResourceLibraryView />;
      case 'providers':
        return <ProvidersView />;
      case 'device-setup':
        return <DeviceSetupView />;
    }
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#f4f6f8] text-slate-900">
      {/* Sticky RTL Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="max-w-[1440px] mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setModule('home')}
              className="flex items-center gap-2 shrink-0 text-right"
            >
              <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center font-extrabold text-sm shadow-xs">
                AP
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="text-sm font-extrabold text-slate-900">AI Print Studio</div>
                <div className="text-[10px] text-slate-500">الإصدار 1.0</div>
              </div>
            </button>

            <nav className="hidden lg:flex items-center gap-1 mr-2" aria-label="التنقل الرئيسي">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setModule(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeProject && (
              <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-700 max-w-[200px]">
                {saveStatus === 'saving' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700 shrink-0" />
                ) : saveStatus === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span className="truncate font-semibold">{activeProject.name}</span>
              </div>
            )}
            <button
              onClick={() => setModule('device-setup')}
              title="فحص الجهاز والذكاء المحلي"
              aria-label="فحص الجهاز والذكاء المحلي"
              className={`p-2 rounded-xl border transition ${
                activeModule === 'device-setup'
                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Cpu className="w-4 h-4" />
            </button>
            <button
              onClick={() => setModule('providers')}
              title="الإعدادات والمزودون"
              aria-label="الإعدادات والمزودون"
              className={`p-2 rounded-xl border transition ${
                activeModule === 'providers'
                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Compact horizontal nav on mobile/tablet */}
        <div className="lg:hidden border-t border-slate-100 px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setModule(item.id)}
                className={`shrink-0 inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                  active ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-500 gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-teal-700" />
            <span>جارٍ تحميل المشاريع المحلية…</span>
          </div>
        ) : (
          renderContent()
        )}
      </main>

      <ToastContainer />
    </div>
  );
};
export default App;
