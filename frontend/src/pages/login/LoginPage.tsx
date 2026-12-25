import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ROUTE_PATHS } from '@/app/router/routes';
import { ArrowRight, Code2, GitBranch, Users, Database } from 'lucide-react';

export function LoginPage(): ReactNode {
  useEffect(() => {
    document.title = 'Sign in | SchemaFlow';
  }, []);

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Left Column: Clean architectural preview (Eraser-inspired, no artificial glow blobs) */}
      <div className="hidden lg:flex flex-col justify-between w-[52%] p-12 bg-surface border-r border-border relative overflow-hidden">
        {/* Subtle technical dot grid */}
        <div
          className="absolute inset-0 pointer-events-none opacity-45"
          style={{
            backgroundImage: 'radial-gradient(hsl(var(--border)) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link to={ROUTE_PATHS.DEMO} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
            <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Database size={16} />
            </div>
            <span className="text-lg font-semibold tracking-tight text-foreground">SchemaFlow</span>
          </Link>
          <Link
            to={ROUTE_PATHS.DEMO}
            className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
          >
            Try live sandbox <ArrowRight size={13} />
          </Link>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-border bg-card text-xs font-medium text-muted-foreground">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Code-first ER diagrams &amp; schema collaboration
          </div>

          <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight text-foreground leading-[1.15]">
            Design relational schemas as fast as you write code.
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Write DBML with forgiving parsing, inspect interactive ER diagrams, export production SQL &amp; Prisma, and share projects with teammates or your company domain.
          </p>

          {/* Compact crisp schema preview card */}
          <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-border bg-surface text-[11px] font-mono text-muted-foreground">
              <span>zomato_schema.dbml</span>
              <span>Live Sync</span>
            </div>
            <div className="grid grid-cols-2 divide-x divide-border text-xs">
              <pre className="p-3.5 font-mono text-[11px] leading-relaxed text-foreground/90 overflow-hidden">
{`Table orders {
  id uuid [pk]
  user_id uuid [not null]
  status order_status
}
Ref: orders.user_id ?> users.id`}
              </pre>
              <div className="p-3.5 space-y-2 bg-canvas/60">
                <div className="rounded-md border border-border bg-card overflow-hidden">
                  <div className="px-2.5 py-1 text-[11px] font-semibold bg-[#dc2626] text-white">orders</div>
                  <div className="px-2.5 py-1 text-[11px] flex justify-between border-b border-border/60">
                    <span className="font-medium">id</span>
                    <span className="text-muted-foreground font-mono">UUID</span>
                  </div>
                  <div className="px-2.5 py-1 text-[11px] flex justify-between">
                    <span className="font-medium">user_id</span>
                    <span className="text-muted-foreground font-mono">UUID!</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2">
            <div className="p-3 rounded-lg border border-border bg-card">
              <Code2 size={15} className="text-selected mb-1.5" />
              <div className="text-xs font-medium text-foreground">Forgiving DBML</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">Handles `?&gt;`, Enums, Records</div>
            </div>
            <div className="p-3 rounded-lg border border-border bg-card">
              <GitBranch size={15} className="text-selected mb-1.5" />
              <div className="text-xs font-medium text-foreground">Version Diffs</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">Publish &amp; preview history</div>
            </div>
            <div className="p-3 rounded-lg border border-border bg-card">
              <Users size={15} className="text-selected mb-1.5" />
              <div className="text-xs font-medium text-foreground">Domain Access</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">Email &amp; company teams</div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-muted-foreground">
          © {new Date().getFullYear()} SchemaFlow
        </div>
      </div>

      {/* Right Column: Login Card */}
      <div className="flex flex-col justify-center items-center w-full lg:w-[48%] p-8 sm:p-12 relative bg-background">
        <div className="absolute top-6 left-6 lg:hidden flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
            <Database size={14} />
          </div>
          <span className="text-base font-semibold tracking-tight">SchemaFlow</span>
        </div>

        <div className="w-full max-w-sm space-y-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">Sign in to SchemaFlow</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Save schemas, manage versions, and collaborate with your team.
            </p>
          </div>

          <button
            onClick={() => {
              window.location.href = `${import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1'}/auth/google`;
            }}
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

          <div className="pt-2 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
            <span>Just exploring?</span>
            <Link to={ROUTE_PATHS.DEMO} className="font-medium text-selected hover:underline underline-offset-4">
              Open Zomato Demo Canvas →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
