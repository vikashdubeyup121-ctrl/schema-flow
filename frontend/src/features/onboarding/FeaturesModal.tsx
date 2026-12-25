import type { ReactNode } from 'react';
import { Modal, Button } from '@/shared/components';
import {
  Code2,
  GitBranch,
  Upload,
  Download,
  Image as ImageIcon,
  Share2,
  LayoutGrid,
  Compass,
  StickyNote,
} from 'lucide-react';

interface FeaturesModalProps {
  open: boolean;
  onClose: () => void;
  onStartTour?: () => void;
}

const FEATURE_ITEMS = [
  {
    icon: Code2,
    title: 'Forgiving DBML Editor',
    description: 'Live 2-way sync with CodeMirror. Supports optional refs (?>, <?, -?), Enums, Records, TableGroups, indexes, checks, and inline notes without breaking on partial edits.',
  },
  {
    icon: LayoutGrid,
    title: 'Auto-Layout (Dagre & ELK)',
    description: 'Organize complex schemas left-to-right or top-to-bottom in one click, with smooth drag-and-drop and relationship highlighting on hover.',
  },
  {
    icon: Upload,
    title: 'Import Existing Databases',
    description: 'Paste PostgreSQL DDL, Prisma schemas, or Mongoose models (or upload files) to generate visual ER diagrams automatically.',
  },
  {
    icon: Download,
    title: 'Production Code Export',
    description: 'Export your diagram cleanly to Prisma schema, PostgreSQL SQL, MongoDB Mongoose, or formatted SchemaFlow DBML.',
  },
  {
    icon: ImageIcon,
    title: 'High-Resolution PNG Export',
    description: 'Download crisp, share-ready snapshots of your diagram for documentation, PRs, and architecture reviews.',
  },
  {
    icon: GitBranch,
    title: 'Version History & Live Diff Highlights',
    description: 'Publish snapshots, preview or restore older versions, filter with "Show only changes", and spot draft changes instantly — newly added tables and columns get a green outline/bar (amber for modified, red for deleted) until published.',
  },
  {
    icon: Share2,
    title: 'Email & Company Domain Sharing',
    description: 'Invite teammates by email even before they sign up, or grant automatic Viewer/Editor access to everyone on your company domain.',
  },
  {
    icon: StickyNote,
    title: 'Sticky Notes, Enums & Sample Records',
    description: 'Add Markdown sticky notes, hover enum-typed columns to view allowed values, inspect sample Records on tables, and read column notes on hover.',
  },
];

export function FeaturesModal({ open, onClose, onStartTour }: FeaturesModalProps): ReactNode {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="What SchemaFlow Offers"
      footer={
        <div className="flex items-center justify-between w-full">
          {onStartTour ? (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Compass size={14} />}
              onClick={() => {
                onClose();
                onStartTour();
              }}
            >
              Take Interactive Tour
            </Button>
          ) : (
            <span />
          )}
          <Button size="sm" onClick={onClose}>
            Got it
          </Button>
        </div>
      }
    >
      <div className="max-h-[65vh] overflow-y-auto pr-1 space-y-3">
        <p className="text-xs text-muted-foreground">
          Everything you need to design, document, export, and collaborate on relational schemas.
        </p>

        <div className="grid grid-cols-1 gap-2.5">
          {FEATURE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3 p-3 rounded-lg border border-border bg-surface/60"
              >
                <div className="w-8 h-8 rounded-md bg-selected/12 text-selected flex items-center justify-center shrink-0 mt-0.5">
                  <Icon size={16} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-semibold text-foreground">{item.title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
