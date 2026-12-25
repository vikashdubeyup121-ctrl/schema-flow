import type { ReactNode } from 'react';
import { Modal, Button } from '@/shared/components';
import { ENV } from '@/config/env';
import { STORAGE_KEYS } from '@/shared/constants/Storage';
import { Lock } from 'lucide-react';

interface LoginPromptModalProps {
  open: boolean;
  onClose: () => void;
  actionLabel?: string;
  pendingDsl?: string;
}

export function LoginPromptModal({
  open,
  onClose,
  actionLabel = 'save your diagram',
  pendingDsl,
}: LoginPromptModalProps): ReactNode {
  const handleGoogleSignIn = () => {
    if (pendingDsl) {
      try {
        localStorage.setItem(STORAGE_KEYS.PENDING_DEMO_DSL, pendingDsl);
      } catch {
        // Ignore storage errors
      }
    }
    window.location.href = `${ENV.API_BASE_URL}/auth/google`;
  };

  return (
    <Modal open={open} onClose={onClose} title="Sign in to continue" size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-lg bg-surface border border-border">
          <div className="w-8 h-8 rounded-md bg-selected/12 text-selected flex items-center justify-center shrink-0">
            <Lock size={15} />
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Sign in with your Google account to <span className="font-medium text-foreground">{actionLabel}</span>, enable version history, and share projects with your team.
          </p>
        </div>

        <button
          onClick={handleGoogleSignIn}
          className="flex w-full justify-center items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground hover:bg-surface-hover transition-colors shadow-xs"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Keep exploring demo
          </Button>
        </div>
      </div>
    </Modal>
  );
}
