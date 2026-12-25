import { type ReactNode, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/app/providers/AuthProvider';
import { useThemeStore } from '@/shared/stores/theme.store';
import { Button } from '@/shared/components/Button';
import { Avatar } from '@/shared/components/Avatar';
import { diagramQueryOptions } from '@/features/diagram/api/queries';
import { projectQueryOptions } from '@/features/project/api/queries';
import {
  Plus as AddIcon,
  Sun as SunIcon,
  Moon as MoonIcon,
  LogOut as LogOutIcon,
  Sparkles,
  Compass,
} from 'lucide-react';
import { useProjectMutations } from '@/features/project';
import { CreateProjectModal } from '@/features/project/components/CreateProjectModal';
import { FeaturesModal } from '@/features/onboarding/FeaturesModal';

interface AppHeaderProps {
  diagramId?: string;
  onStartTour?: () => void;
}

export function AppHeader({ diagramId, onStartTour }: AppHeaderProps): ReactNode {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { resolvedTheme, setTheme } = useThemeStore();
  const [createOpen, setCreateOpen] = useState(false);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const { create } = useProjectMutations();

  const { data: diagram } = useQuery({
    ...diagramQueryOptions(diagramId ?? ''),
    enabled: !!diagramId,
  });
  const { data: project } = useQuery({
    ...projectQueryOptions(diagram?.projectId ?? ''),
    enabled: !!diagram?.projectId,
  });

  const handleCreateProject = (name: string) => {
    create.mutate(name, {
      onSuccess: () => {
        setCreateOpen(false);
        navigate('/dashboard');
      },
    });
  };

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="w-full px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button onClick={() => navigate('/dashboard')} className="flex items-center gap-2 shrink-0 hover:opacity-80 transition-opacity">
              <LayersLogo />
              <span className="text-base font-semibold tracking-tight text-foreground">SchemaFlow</span>
            </button>

            {diagram && (
              <div className="flex items-center gap-2 min-w-0 text-sm">
                <span className="text-muted-foreground/60 shrink-0">/</span>
                <span className="font-medium text-foreground truncate" title={diagram.name}>
                  {diagram.name}
                </span>
                {project?.name && (
                  <span className="text-xs text-muted-foreground truncate shrink-0" title={project.name}>
                    ({project.name})
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              data-tour="features-btn"
              variant="secondary"
              size="sm"
              leftIcon={<Sparkles size={13} />}
              onClick={() => setFeaturesOpen(true)}
            >
              Features
            </Button>

            {onStartTour && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Compass size={13} />}
                onClick={onStartTour}
              >
                Tour
              </Button>
            )}

            <Button
              size="sm"
              leftIcon={<AddIcon size={14} />}
              onClick={() => setCreateOpen(true)}
            >
              New Project
            </Button>

            <div className="flex items-center gap-1.5 pl-1 border-l border-border">
              <button
                onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                aria-label="Toggle theme"
                title="Toggle theme"
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
              >
                {resolvedTheme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
              </button>
              <button
                onClick={() => navigate('/profile', { state: { from: `${location.pathname}${location.search}` } })}
                title="View Profile"
                className="hover:opacity-80 transition-opacity"
              >
                <Avatar src={user?.avatarUrl ?? null} name={user?.name ?? ''} size="sm" />
              </button>
              <button
                onClick={() => { void logout(); }}
                aria-label="Log out"
                title="Log out"
                className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
              >
                <LogOutIcon size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreateProject}
        isLoading={create.isPending}
      />

      <FeaturesModal
        open={featuresOpen}
        onClose={() => setFeaturesOpen(false)}
        {...(onStartTour ? { onStartTour } : {})}
      />
    </>
  );
}

function LayersLogo(): ReactNode {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-foreground">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}
