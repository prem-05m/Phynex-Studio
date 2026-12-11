import { CheckCircle, XCircle, Info, X } from 'lucide-react';
import type { ToastMessage } from '../hooks/useToast';

interface ToastContainerProps {
  toasts: ToastMessage[];
  dismiss: (id: string) => void;
}

const ICONS = {
  success: <CheckCircle size={16} />,
  error: <XCircle size={16} />,
  info: <Info size={16} />,
};

export function ToastContainer({ toasts, dismiss }: ToastContainerProps) {
  return (
    <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 9999, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type} fade-in`}>
          {ICONS[t.type]}
          <span style={{ flex: 1 }}>{t.message}</span>
          <button onClick={() => dismiss(t.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0, marginLeft: 8 }}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
