import { useEffect, useState } from 'react';
import { Film, FileText, Home, Sparkles, Sliders, WifiOff } from 'lucide-react';
import { HomePage } from './pages/HomePage';
import { LrcGeneratorPage } from './pages/LrcGeneratorPage';
import { AudioEditorPage } from './pages/AudioEditorPage';
import { Dashboard } from './pages/Dashboard';
import { UploadPage } from './pages/UploadPage';
import { EditorPage } from './pages/EditorPage';
import { RenderPage } from './pages/RenderPage';
import { ToastContainer } from './components/ToastContainer';
import { useToast } from './hooks/useToast';
import type { Project, LyricStyle } from './types';
import { DEFAULT_STYLE } from './types';

type AppPage =
  | 'home'
  | 'lrc-generator'
  | 'audio-editor'
  | 'dashboard'
  | 'upload'
  | 'editor'
  | 'render';

interface AppState {
  page: AppPage;
  projectId: string | null;
  project: Project | null;
  exportStyle: LyricStyle;
}

export default function App() {
  const { toasts, show: showToast, dismiss } = useToast();
  const [scrolled, setScrolled] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [state, setState] = useState<AppState>({
    page: 'home',
    projectId: null,
    project: null,
    exportStyle: DEFAULT_STYLE,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  function goTo(page: AppPage, projectId?: string, project?: Project) {
    setState((s) => ({
      ...s,
      page,
      projectId: projectId !== undefined ? projectId : s.projectId,
      project: project !== undefined ? project : s.project,
    }));
  }

  function handleNewProject(projectId: string) {
    goTo('upload', projectId);
  }

  function handleOpenProject(projectId: string) {
    goTo('editor', projectId);
  }

  function handleUploadDone(project: Project) {
    goTo('editor', project.project_id, project);
  }

  function handleExport(style: LyricStyle) {
    setState((s) => ({ ...s, page: 'render', exportStyle: style }));
  }

  function handleNewProjectFromRender() {
    setState({ page: 'dashboard', projectId: null, project: null, exportStyle: DEFAULT_STYLE });
  }

  const { page, projectId, project, exportStyle } = state;
  const isStudioSection =
    page === 'dashboard' || page === 'upload' || page === 'editor' || page === 'render';

  const statusBadgeText =
    page === 'lrc-generator'
      ? 'LRC Generator'
      : page === 'audio-editor'
        ? 'Audio Suite'
        : 'Liquid Studio';

  return (
    <div style={{ minHeight: '100vh' }}>
      {/* Dynamic Floating Full-Curved Liquid Glass Navbar */}
      <div className={`floating-nav-wrap ${scrolled ? 'scrolled' : ''}`}>
        <nav className="floating-nav-pill" aria-label="Main navigation">
          {/* Brand */}
          <button
            onClick={() => goTo('home')}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '2px 4px',
            }}
          >
            <div style={{
              width: 34,
              height: 34,
              borderRadius: '9999px',
              background: 'linear-gradient(135deg, #8b5cf6, #06b6d4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4), 0 4px 14px rgba(6, 182, 212, 0.3)',
            }}>
              <Film size={16} color="white" />
            </div>
            <span style={{
              fontSize: 16,
              fontWeight: 700,
              color: 'var(--text-primary)',
              fontFamily: "'Space Grotesk', sans-serif",
              letterSpacing: '-0.01em',
            }}>
              <span className="gradient-text">Phynex</span> Studio
            </span>
          </button>

          {/* Curved Capsule Mode Switcher */}
          <div className="floating-nav-track">
            <button
              className={`floating-nav-tab ${page === 'home' ? 'active' : ''}`}
              onClick={() => goTo('home')}
            >
              <Home size={14} /> Home
            </button>
            <button
              className={`floating-nav-tab ${page === 'lrc-generator' ? 'active' : ''}`}
              onClick={() => goTo('lrc-generator')}
            >
              <FileText size={14} /> LRC Generator
            </button>
            <button
              className={`floating-nav-tab ${isStudioSection ? 'active' : ''}`}
              onClick={() => goTo('dashboard')}
            >
              <Film size={14} /> LRC Video
            </button>
            <button
              className={`floating-nav-tab ${page === 'audio-editor' ? 'active' : ''}`}
              onClick={() => goTo('audio-editor')}
            >
              <Sliders size={14} /> Audio Editor
            </button>
          </div>

          <div style={{ flex: 1 }} />

          {/* Dynamic Right Status / Breadcrumb Pill */}
          {isStudioSection ? (
            <div style={{
              display: 'flex',
              gap: 8,
              fontSize: 12,
              color: 'var(--text-muted)',
              alignItems: 'center',
              padding: '6px 14px',
              borderRadius: 9999,
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}>
              <span
                style={{ cursor: 'pointer', color: page === 'dashboard' ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: page === 'dashboard' ? 600 : 400 }}
                onClick={() => goTo('dashboard')}
              >
                Dashboard
              </span>
              {page !== 'dashboard' && (
                <>
                  <span>›</span>
                  <span
                    style={{ cursor: 'pointer', color: page === 'upload' ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: page === 'upload' ? 600 : 400 }}
                    onClick={() => projectId && goTo('upload', projectId)}
                  >
                    Upload
                  </span>
                </>
              )}
              {(page === 'editor' || page === 'render') && (
                <>
                  <span>›</span>
                  <span
                    style={{ cursor: 'pointer', color: page === 'editor' ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: page === 'editor' ? 600 : 400 }}
                    onClick={() => projectId && goTo('editor', projectId)}
                  >
                    Editor
                  </span>
                </>
              )}
              {page === 'render' && (
                <>
                  <span>›</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Export</span>
                </>
              )}
            </div>
          ) : !isOnline ? (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: 9999,
              fontSize: 12,
              fontWeight: 500,
              color: '#fcd34d',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
            }}>
              <WifiOff size={13} color="#fcd34d" />
              <span>Offline · Local Tools Ready</span>
            </div>
          ) : (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 14px',
              borderRadius: 9999,
              fontSize: 12,
              fontWeight: 500,
              color: page === 'audio-editor' ? '#6ee7b7' : page === 'lrc-generator' ? '#a5f3fc' : 'var(--text-secondary)',
              background: page === 'audio-editor'
                ? 'rgba(16, 185, 129, 0.12)'
                : page === 'lrc-generator'
                  ? 'rgba(6, 182, 212, 0.12)'
                  : 'rgba(255, 255, 255, 0.04)',
              border: `1px solid ${
                page === 'audio-editor'
                  ? 'rgba(52, 211, 153, 0.3)'
                  : page === 'lrc-generator'
                    ? 'rgba(34, 211, 238, 0.28)'
                    : 'rgba(255, 255, 255, 0.08)'
              }`,
            }}>
              <Sparkles size={13} color={page === 'audio-editor' ? '#6ee7b7' : page === 'lrc-generator' ? '#22d3ee' : '#c4b5fd'} />
              <span>{statusBadgeText}</span>
            </div>
          )}
        </nav>
      </div>

      {/* Page content */}
      <main style={{ paddingTop: 12 }}>
        {page === 'home' && (
          <HomePage
            onSelectLrcGenerator={() => goTo('lrc-generator')}
            onSelectLrcVideo={() => goTo('dashboard')}
            onSelectAudioEditor={() => goTo('audio-editor')}
          />
        )}
        {page === 'lrc-generator' && (
          <LrcGeneratorPage
            onBackHome={() => goTo('home')}
            onOpenInStudio={handleUploadDone}
            showToast={showToast}
          />
        )}
        {page === 'audio-editor' && (
          <AudioEditorPage
            onBackHome={() => goTo('home')}
            showToast={showToast}
          />
        )}
        {page === 'dashboard' && (
          <Dashboard onOpenProject={handleOpenProject} onNewProject={handleNewProject} />
        )}
        {page === 'upload' && projectId && (
          <UploadPage
            projectId={projectId}
            project={project}
            onBack={() => goTo('dashboard')}
            onNext={handleUploadDone}
            showToast={showToast}
          />
        )}
        {page === 'editor' && projectId && (
          <EditorPage
            projectId={projectId}
            onBack={() => goTo('dashboard')}
            onExport={handleExport}
            showToast={showToast}
          />
        )}
        {page === 'render' && projectId && (
          <RenderPage
            projectId={projectId}
            style={exportStyle}
            onBack={() => goTo('editor', projectId)}
            onNewProject={handleNewProjectFromRender}
            showToast={showToast}
          />
        )}
      </main>

      <ToastContainer toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
