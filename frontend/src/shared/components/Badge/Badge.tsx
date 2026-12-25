import type { ReactNode } from 'react';

type BadgeVariant = 'default' | 'secondary' | 'success' | 'danger' | 'warning';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-selected/10 text-selected border-selected/25',
  secondary: 'bg-secondary text-secondary-foreground border-border',
  success: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
  danger: 'bg-danger/12 text-danger border-danger/25',
  warning: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25',
};

export function Badge({ children, variant = 'default', className = '' }: BadgeProps): ReactNode {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-md border ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
