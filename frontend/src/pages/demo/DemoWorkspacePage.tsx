import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/app/providers/AuthProvider';
import { STORAGE_KEYS } from '@/shared/constants/Storage';
import { createProject } from '@/features/project/api/mutations';
import { createDiagram, updateDiagram } from '@/features/diagram/api/mutations';
import { Toast } from '@/shared/stores/toast.store';
import {
  ReactFlowProvider,
  useReactFlow,
  addEdge,
  applyNodeChanges,
  applyEdgeChanges,
  type Node,
  type Edge,
  type OnConnect,
  type NodeChange,
  type EdgeChange,
} from '@/lib/reactflow';
import {
  CanvasCore,
  CanvasToolbar,
  CanvasContextMenu,
  CanvasStatusBar,
} from '@/features/canvas';
import { useCanvasContextMenuStore } from '@/features/canvas/stores/canvasContextMenu.store';
import { useCanvasSelectionStore } from '@/features/canvas/stores/canvasSelection.store';
import { useCanvasInteractionStore } from '@/features/canvas/stores/canvasInteraction.store';
import { TABLE_COLORS, CANVAS } from '@/features/canvas/constants/canvas.constants';
import type { TableNodeData, NoteNodeData, RelationshipEdgeData } from '@/features/canvas/types/CanvasNode';
import type { RelationshipType } from '@/features/canvas/types/Canvas';
import type { Point } from '@/shared/types/Geometry';
import { EditorPanel, useEditorSync, useEditorStore } from '@/features/editor';
import { ZOMATO_DEMO_DSL } from '@/features/editor/constants/zomatoSchema';
import { syncNodesToFeatureStores } from '@/features/canvas/services';
import { useTableStore } from '@/features/table/stores/table.store';
import { useColumnStore } from '@/features/column/stores/column.store';
import { useNoteStore } from '@/features/note/stores/note.store';
import { useRelationshipStore } from '@/features/relationship/stores/relationship.store';
import { ExportSchemaModal } from '@/features/export';
import { downloadImage } from '@/features/canvas/services/exportImage.service';
import { useThemeStore } from '@/shared/stores/theme.store';
import { FeaturesModal } from '@/features/onboarding/FeaturesModal';
import { LoginPromptModal } from '@/features/onboarding/LoginPromptModal';
import { useProductTour } from '@/features/onboarding/useProductTour';
import { ROUTE_PATHS } from '@/app/router/routes';
import { Button } from '@/shared/components/Button';
import {
  Save,
  Upload,
  Share2,
  Download,
  Image as ImageIcon,
  Sun,
  Moon,
  Sparkles,
  Compass,
  Database,
  LogIn,
} from 'lucide-react';

function DemoWorkspaceInner(): ReactNode {
  const { zoomIn, zoomOut, fitView, screenToFlowPosition, setCenter } = useReactFlow();
  const { x: menuX, y: menuY } = useCanvasContextMenuStore();
  const selectMultipleTables = useCanvasSelectionStore((s) => s.selectMultipleTables);
  const deselectAll = useCanvasSelectionStore((s) => s.deselectAll);
  const setTool = useCanvasInteractionStore((s) => s.setTool);
  const isOpen = useEditorStore((s) => s.isOpen);
  const width = useEditorStore((s) => s.width);
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar);
  const setSidebarWidth = useEditorStore((s) => s.setSidebarWidth);
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useThemeStore();
  const [isSavingToProject, setIsSavingToProject] = useState(false);

  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [hasInitialized] = useState(() => {
    useEditorStore.getState().setDslText(ZOMATO_DEMO_DSL);
    return true;
  });
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isFeaturesOpen, setIsFeaturesOpen] = useState(false);
  const [loginPrompt, setLoginPrompt] = useState<{ open: boolean; actionLabel: string }>({
    open: false,
    actionLabel: 'save your diagram',
  });
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDownloadingImage, setIsDownloadingImage] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = 'Zomato Schema Demo | SchemaFlow';
  }, []);

  const { dslText, onDslChange, syncCanvasToEditor } = useEditorSync({
    nodes,
    edges,
    onNodesChange: setNodes,
    onEdgesChange: setEdges,
    onSync: (newNodes, newEdges) => {
      syncNodesToFeatureStores(newNodes, newEdges);
    },
    enabled: hasInitialized,
  });

  // Auto-fit once nodes appear on initial load
  const hasFittedRef = useRef(false);
  useEffect(() => {
    if (hasInitialized && nodes.length > 0 && !hasFittedRef.current) {
      hasFittedRef.current = true;
      const timer = window.setTimeout(() => {
        fitView({ duration: 400, padding: 0.16 });
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [hasInitialized, nodes.length, fitView]);

  const { startTour } = useProductTour({
    autoStart: true,
    ready: hasInitialized && nodes.length > 0,
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as unknown as HTMLElement)) {
        setIsMenuOpen(false);
      }
    }
    if (isMenuOpen) document.addEventListener('mousedown', handleClickOutside, true);
    return () => document.removeEventListener('mousedown', handleClickOutside, true);
  }, [isMenuOpen]);

  const promptLogin = useCallback(async (actionLabel: string) => {
    setIsMenuOpen(false);
    if (isAuthenticated) {
      if (isSavingToProject) return;
      setIsSavingToProject(true);
      try {
        const project = await createProject('Zomato Food Delivery');
        const diagram = await createDiagram('Food Delivery Schema', project.id);
        await updateDiagram(diagram.id, undefined, project.id, dslText);
        localStorage.removeItem(STORAGE_KEYS.PENDING_DEMO_DSL);
        Toast.success('Saved demo schema to a new project!');
        navigate(`/workspace/${diagram.id}`);
      } catch {
        Toast.error('Failed to save demo schema to your workspace.');
      } finally {
        setIsSavingToProject(false);
      }
      return;
    }
    setLoginPrompt({ open: true, actionLabel });
  }, [isAuthenticated, isSavingToProject, dslText, navigate]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        promptLogin('save your diagram');
        return;
      }
      if (e.key === 'Escape') {
        deselectAll();
        setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)));
        setEdges((es) => es.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)));
        return;
      }
      const target = e.target as HTMLElement;
      const isEditing =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable ||
        target.closest('.cm-editor') !== null;
      if (isEditing) return;
      if (e.key === 'e' || e.key === 'E') toggleSidebar();
      else if (e.key === 'v' || e.key === 'V') setTool('pointer');
      else if (e.key === 'h' || e.key === 'H') setTool('hand');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar, promptLogin, deselectAll, setTool]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      setNodes((ns) => {
        const updated = applyNodeChanges(changes, ns);
        const shouldSync = changes.some(
          (c) =>
            (c.type === 'position' && c.dragging === false) ||
            c.type === 'add' ||
            c.type === 'remove' ||
            c.type === 'dimensions',
        );
        if (shouldSync) {
          syncNodesToFeatureStores(updated, edges, 'geometry');
        }
        return updated;
      });
    },
    [edges],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      setEdges((es) => {
        const updated = applyEdgeChanges(changes, es);
        syncNodesToFeatureStores(nodes, updated, 'geometry');
        return updated;
      });
    },
    [nodes],
  );

  const handleConnect = useCallback<OnConnect>(
    (connection) => {
      const newEdge = {
        ...connection,
        id: crypto.randomUUID(),
        type: 'relationship',
        data: {
          relationshipId: crypto.randomUUID(),
          relationshipType: 'ONE_TO_MANY',
          sourceColumnId: connection.sourceHandle ?? '',
          targetColumnId: connection.targetHandle ?? '',
          reviewState: 'created',
        } satisfies RelationshipEdgeData,
      };
      const newEdges = addEdge(newEdge as Edge, edges);
      setEdges(newEdges);
      syncCanvasToEditor(nodes, newEdges);
      syncNodesToFeatureStores(nodes, newEdges, 'geometry');
    },
    [edges, nodes, syncCanvasToEditor],
  );

  const handleAddTable = useCallback(
    (position: Point) => {
      const id = crypto.randomUUID();
      const colorIndex = Math.floor(Math.random() * TABLE_COLORS.length);
      const newNode: Node = {
        id,
        type: 'table',
        position,
        data: {
          tableId: id,
          name: `new_table_${nodes.filter((n) => n.type === 'table').length + 1}`,
          color: TABLE_COLORS[colorIndex] ?? TABLE_COLORS[0],
          collapsed: false,
          reviewState: 'created',
          columns: [],
        } satisfies TableNodeData,
        style: { width: CANVAS.TABLE_DEFAULT_WIDTH },
      };
      const newNodes = [...nodes, newNode];
      setNodes(newNodes);
      syncCanvasToEditor(newNodes, edges);
      syncNodesToFeatureStores(newNodes, edges, 'geometry');
    },
    [nodes, edges, syncCanvasToEditor],
  );

  const handleAddNote = useCallback(
    (position: Point) => {
      const count = useNoteStore.getState().getAllNotes().length + 1;
      const title = `Note_${count}`;
      const id = `note-${title}`;
      const colorIndex = Math.floor(Math.random() * TABLE_COLORS.length);
      const noteData = {
        noteId: id,
        title,
        color: TABLE_COLORS[colorIndex] ?? TABLE_COLORS[0],
        content: '',
        reviewState: 'created',
        width: CANVAS.NOTE_DEFAULT_WIDTH,
        height: CANVAS.NOTE_DEFAULT_HEIGHT,
      } as const;
      useNoteStore.getState().addNote({ id, position, ...noteData });
      const newNode: Node = {
        id,
        type: 'note',
        position,
        data: noteData,
        style: { width: CANVAS.NOTE_DEFAULT_WIDTH },
      };
      const newNodes = [...nodes, newNode];
      setNodes(newNodes);
      syncCanvasToEditor(newNodes, edges);
      syncNodesToFeatureStores(newNodes, edges, 'geometry');
    },
    [nodes, edges, syncCanvasToEditor],
  );

  const handleDeleteTarget = useCallback(
    (id: string) => {
      const newNodes = nodes.filter((n) => {
        const data = n.data as unknown as TableNodeData | NoteNodeData;
        if ('tableId' in data) return data.tableId !== id;
        if ('noteId' in data) return data.noteId !== id;
        return true;
      });
      const newEdges = edges.filter((e) => (e.data as unknown as RelationshipEdgeData).relationshipId !== id);
      setNodes(newNodes);
      setEdges(newEdges);
      syncCanvasToEditor(newNodes, newEdges);
      useTableStore.getState().removeTable(id);
      useColumnStore.getState().removeTableColumns(id);
      useNoteStore.getState().removeNote(id);
      useRelationshipStore.getState().removeRelationship(id);
    },
    [nodes, edges, syncCanvasToEditor],
  );

  const handleRenameTable = useCallback((tableId: string, newName: string) => {
    useTableStore.getState().updateTable(tableId, { name: newName });
    setNodes((ns) =>
      ns.map((n) =>
        n.id === tableId
          ? { ...n, data: { ...(n.data as TableNodeData), name: newName } }
          : n,
      ),
    );
  }, []);

  const handleChangeTableColor = useCallback(
    (tableId: string, color: string) => {
      setNodes((ns) => {
        const newNodes = ns.map((n) =>
          n.id === tableId ? { ...n, data: { ...(n.data as TableNodeData), color } } : n,
        );
        syncCanvasToEditor(newNodes, edges);
        return newNodes;
      });
    },
    [edges, syncCanvasToEditor],
  );

  const handleChangeNoteColor = useCallback(
    (noteId: string, color: string) => {
      setNodes((ns) => {
        const newNodes = ns.map((n) =>
          n.id === noteId && n.type === 'note'
            ? { ...n, data: { ...(n.data as NoteNodeData), color } }
            : n,
        );
        syncCanvasToEditor(newNodes, edges);
        return newNodes;
      });
    },
    [edges, syncCanvasToEditor],
  );

  useEffect(() => {
    const handleScrollToTable = (e: CustomEvent<string>) => {
      const node = nodes.find((n) => n.type === 'table' && (n.data as unknown as TableNodeData).name === e.detail);
      if (node) {
        setCenter(node.position.x + 120, node.position.y + 100, { zoom: 1, duration: 600 });
        selectMultipleTables([(node.data as unknown as TableNodeData).tableId]);
      }
    };
    const handleScrollToNote = (e: CustomEvent<string>) => {
      const node = nodes.find((n) => n.type === 'note' && (n.data as unknown as NoteNodeData).title === e.detail);
      if (node) setCenter(node.position.x + 125, node.position.y + 100, { zoom: 1, duration: 600 });
    };
    window.addEventListener('canvas:scroll-to-table', handleScrollToTable as EventListener);
    window.addEventListener('canvas:scroll-to-note', handleScrollToNote as EventListener);
    return () => {
      window.removeEventListener('canvas:scroll-to-table', handleScrollToTable as EventListener);
      window.removeEventListener('canvas:scroll-to-note', handleScrollToNote as EventListener);
    };
  }, [nodes, setCenter, selectMultipleTables]);

  const handleAutoLayout = useCallback(
    async (direction: string) => {
      const { getLayoutedElements } = await import('@/features/canvas/services/layout.service');
      const { nodes: layoutedNodes, edges: layoutedEdges } = await getLayoutedElements(
        nodes,
        edges,
        direction,
      );
      setNodes(layoutedNodes);
      setEdges(layoutedEdges);
      syncCanvasToEditor(layoutedNodes, layoutedEdges);
      syncNodesToFeatureStores(layoutedNodes, layoutedEdges, 'geometry');
      setTimeout(() => fitView({ duration: 600, padding: 0.16 }), 50);
    },
    [nodes, edges, fitView, syncCanvasToEditor],
  );

  const handleDownloadImage = async () => {
    if (isDownloadingImage) return;
    setIsDownloadingImage(true);
    await new Promise((resolve) => setTimeout(resolve, 50));
    try {
      await downloadImage(nodes, 'zomato-food-delivery-schema');
    } finally {
      setIsDownloadingImage(false);
      setIsMenuOpen(false);
    }
  };

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-background text-foreground">
      {/* Top Bar */}
      <header className="shrink-0 h-14 border-b border-border bg-background px-5 flex items-center justify-between gap-4 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
              <Database size={14} />
            </div>
            <span className="text-base font-semibold tracking-tight text-foreground">SchemaFlow</span>
          </div>
        </div>

        {/* Highlighted Features Strip */}
        <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="px-2 py-1 rounded-md bg-surface border border-border">Forgiving DBML</span>
          <span className="px-2 py-1 rounded-md bg-surface border border-border">Auto Layout</span>
          <span className="px-2 py-1 rounded-md bg-surface border border-border">SQL &amp; Prisma Export</span>
          <span className="px-2 py-1 rounded-md bg-surface border border-border">Domain &amp; Email Sharing</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            data-tour="features-btn"
            variant="secondary"
            size="sm"
            leftIcon={<Sparkles size={13} />}
            onClick={() => setIsFeaturesOpen(true)}
          >
            Features
          </Button>

          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Compass size={13} />}
            onClick={startTour}
          >
            Take Tour
          </Button>

          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme"
            title="Toggle theme"
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors border border-transparent hover:border-border"
          >
            {resolvedTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          <Button
            data-tour="save-or-signin"
            size="sm"
            isLoading={isSavingToProject}
            leftIcon={<Save size={13} />}
            onClick={() => promptLogin('save your Zomato schema')}
          >
            {isAuthenticated ? 'Save to My Projects' : 'Save & Sign in'}
          </Button>

          {isAuthenticated ? (
            <Link
              to={ROUTE_PATHS.DASHBOARD}
              className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-surface-hover transition-colors"
            >
              Dashboard
            </Link>
          ) : (
            <Link
              to={ROUTE_PATHS.LOGIN}
              className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-surface-hover transition-colors"
            >
              <LogIn size={13} />
              Login
            </Link>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {isOpen && (
          <EditorPanel
            value={dslText}
            onChange={onDslChange}
            width={width}
            onWidthChange={setSidebarWidth}
            onSave={() => promptLogin('save your changes')}
          />
        )}

        <div data-tour="canvas-area" className="relative flex-1 overflow-hidden">
          <CanvasCore
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
          />

          <CanvasContextMenu
            onAddTable={() => handleAddTable(screenToFlowPosition({ x: menuX, y: menuY }))}
            onAddNote={() => handleAddNote(screenToFlowPosition({ x: menuX, y: menuY }))}
            onDeleteTarget={handleDeleteTarget}
            onSelectAll={() =>
              selectMultipleTables(
                nodes.filter((n) => n.type === 'table').map((n) => (n.data as unknown as TableNodeData).tableId),
              )
            }
            onFitView={() => fitView({ duration: 300 })}
            onRenameTable={handleRenameTable}
            onChangeTableColor={handleChangeTableColor}
            onChangeNoteColor={handleChangeNoteColor}
            onChangeRelationshipType={(relId, relationshipType: RelationshipType) => {
              useRelationshipStore.getState().updateRelationship(relId, { relationshipType });
              setEdges((es) =>
                es.map((e) =>
                  (e.data as unknown as RelationshipEdgeData).relationshipId === relId
                    ? { ...e, data: { ...(e.data as RelationshipEdgeData), relationshipType } }
                    : e,
                ),
              );
            }}
          />

          {/* Top Floating Controls */}
          <div className="absolute top-3 inset-x-3 flex items-start pointer-events-none gap-4" style={{ zIndex: 10 }}>
            <div className="flex-1 min-w-0" />

            <div className="shrink-0 pointer-events-auto flex justify-center">
              <CanvasToolbar
                onAddTable={() => handleAddTable(screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 }))}
                onAddNote={() => handleAddNote(screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 }))}
                onPublish={() => promptLogin('publish a versioned snapshot')}
                onAutoLayout={handleAutoLayout}
                onZoomIn={zoomIn}
                onZoomOut={zoomOut}
                onFitView={() => fitView({ duration: 300 })}
                isSidebarOpen={isOpen}
                onToggleSidebar={toggleSidebar}
              />
            </div>

            <div className="flex-1 min-w-0 flex justify-end items-start gap-2 pointer-events-auto">
              <div className="relative shrink-0" ref={menuRef} data-tour="workspace-menu">
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className="flex items-center justify-center gap-1.5 px-3 h-10 bg-card/95 backdrop-blur border border-border rounded-lg shadow-sm hover:bg-surface-hover text-foreground text-xs font-semibold"
                >
                  Menu
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>

                {isMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-52 bg-card border border-border rounded-lg shadow-xl py-1 text-xs text-foreground z-50">
                    <button onClick={() => promptLogin('save your diagram')} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Save size={14} className="text-muted-foreground" />
                      Save Changes
                    </button>
                    <button onClick={() => promptLogin('import an existing database')} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Upload size={14} className="text-muted-foreground" />
                      Import Schema
                    </button>
                    <button onClick={() => { setIsExportOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Download size={14} className="text-muted-foreground" />
                      Export SQL / Prisma
                    </button>
                    <button onClick={handleDownloadImage} disabled={isDownloadingImage} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium disabled:opacity-50">
                      <ImageIcon size={14} className="text-muted-foreground" />
                      Download Image (PNG)
                    </button>
                    <button onClick={() => promptLogin('share this project with your team')} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Share2 size={14} className="text-muted-foreground" />
                      Share Project
                    </button>
                    <div className="my-1 border-t border-border" />
                    <button onClick={() => { setIsFeaturesOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Sparkles size={14} className="text-selected" />
                      All Features
                    </button>
                    <button onClick={() => { setIsMenuOpen(false); startTour(); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                      <Compass size={14} className="text-selected" />
                      Guided Tour
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <CanvasStatusBar
            nodeCount={nodes.filter((n) => n.type === 'table').length}
            autosaveStatus="idle"
            lastSavedAt={null}
          />
        </div>
      </div>

      {isExportOpen && (
        <ExportSchemaModal
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          dslText={dslText}
          diagramName="zomato_food_delivery"
        />
      )}

      <FeaturesModal
        open={isFeaturesOpen}
        onClose={() => setIsFeaturesOpen(false)}
        onStartTour={startTour}
      />

      <LoginPromptModal
        open={loginPrompt.open}
        onClose={() => setLoginPrompt((p) => ({ ...p, open: false }))}
        actionLabel={loginPrompt.actionLabel}
        pendingDsl={dslText}
      />
    </div>
  );
}

export function DemoWorkspacePage(): ReactNode {
  return (
    <ReactFlowProvider>
      <DemoWorkspaceInner />
    </ReactFlowProvider>
  );
}
