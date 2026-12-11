import { useState } from 'react';
import { Film, FileText, Home } from 'lucide-react';
import { HomePage } from './pages/HomePage';
import { LrcGeneratorPage } from './pages/LrcGeneratorPage';
import { Dashboard } from './pages/Dashboard';
import { UploadPage } from './pages/UploadPage';
import { EditorPage } from './pages/EditorPage';
import { RenderPage } from './pages/RenderPage';
import { ToastContainer } from './components/ToastContainer';
import { useToast } from './hooks/useToast';
import type { Project, LyricStyle } from './types';
import { DEFAULT_STYLE } from './types';

type AppPage = 'home' | 'lrc-generator' | 'dashboard' | 'upload' | 'editor' | 'render';

interface AppState {
  page: AppPage;
  projectId: string | null;
  project: Project | null;
  exportStyle: LyricStyle;
}

export default function App() {
  const { toasts, show: showToast, dismiss } = useToast();
  const [state, setState] = useState<AppState>({
    page: 'home',
    projectId: null,
    project: null,
    exportStyle: DEFAULT_STYLE,
  });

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

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-base)' }}>
      {/* Top nav bar */}
      <nav style={{
        height: 56, display: 'flex', alignItems: 'center', paddingInline: 24, gap: 16,
        borderBottom: '1px solid var(--border)',
        background: 'rgba(13,13,18,0.9)',
        backdropFilter: 'blur(12px)',
        position: 'sticky', top: 0, zIndex: 100,
      }}>
        <button
          onClick={() => goTo('home')}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', gap: 10,
          }}
        >
          <div style={{
            width: 32, height: 32, borderRadius: 8,
            background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Film size={17} color="white" />
          </div>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', fontFamily: "'Space Grotesk', sans-serif" }}>
            <span className="gradient-text">Phynex</span> Studio
          </span>
        </button>

        {/* Quick mode switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 8 }}>
          <button
            className={`nav-link ${page === 'home' ? 'active' : ''}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => goTo('home')}
          >
            <Home size={14} /> Home
          </button>
          <button
            className={`nav-link ${page === 'lrc-generator' ? 'active' : ''}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => goTo('lrc-generator')}
          >
            <FileText size={14} /> TXT → LRC
          </button>
          <button
            className={`nav-link ${isStudioSection ? 'active' : ''}`}
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => goTo('dashboard')}
          >
            <Film size={14} /> LRC + Audio
          </button>
        </div>

        <div style={{ flex: 1 }} />

        {/* Breadcrumb for LRC + Audio Studio */}
        {isStudioSection && (
          <div style={{ display: 'flex', gap: 8, fontSize: 13, color: 'var(--text-muted)', alignItems: 'center' }}>
            <span
              style={{ cursor: 'pointer', color: page === 'dashboard' ? 'var(--text-primary)' : 'var(--text-muted)' }}
              onClick={() => goTo('dashboard')}
            >
              Dashboard
            </span>
            {page !== 'dashboard' && (
              <>
                <span>›</span>
                <span
                  style={{ cursor: 'pointer', color: page === 'upload' ? 'var(--text-primary)' : 'var(--text-muted)' }}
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
                  style={{ cursor: 'pointer', color: page === 'editor' ? 'var(--text-primary)' : 'var(--text-muted)' }}
                  onClick={() => projectId && goTo('editor', projectId)}
                >
                  Editor
                </span>
              </>
            )}
            {page === 'render' && (
              <>
                <span>›</span>
                <span style={{ color: 'var(--text-primary)' }}>Export</span>
              </>
            )}
          </div>
        )}
      </nav>

      {/* Page content */}
      <main>
        {page === 'home' && (
          <HomePage
            onSelectTxtToLrc={() => goTo('lrc-generator')}
            onSelectLrcAudio={() => goTo('dashboard')}
          />
        )}
        {page === 'lrc-generator' && (
          <LrcGeneratorPage
            onBackHome={() => goTo('home')}
            onOpenInStudio={handleUploadDone}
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
