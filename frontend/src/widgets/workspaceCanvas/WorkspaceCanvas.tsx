// @ts-nocheck
import { Link, useNavigate } from 'react-router-dom';
import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { diagramQueryOptions } from '@/features/diagram/api/queries';
import { updateDiagram } from '@/features/diagram/api/mutations';
import { fetchVersionById, versionQueryOptions } from '@/features/diagram/api/queries';
import { diagramKeys } from '@/features/diagram/api/keys';
import { queryClient } from '@/shared/api/queryClient';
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
  useCanvasAutosave,
} from '@/features/canvas';
import { useAuth } from '@/app/providers/AuthProvider';
import { useProjectMembers, ManageMembersModal } from '@/features/project';
import { PublishDiagramModal, type PublishSummary } from '@/features/diagram';
import { projectQueryOptions } from '@/features/project/api/queries';
import { projectKeys } from '@/features/project/api/keys';
import { apiClient } from '@/shared/api/apiClient';
import { Toast } from '@/shared/stores/toast.store';
import { useCanvasContextMenuStore } from '@/features/canvas/stores/canvasContextMenu.store';
import { useCanvasSelectionStore } from '@/features/canvas/stores/canvasSelection.store';
import { useCanvasInteractionStore } from '@/features/canvas/stores/canvasInteraction.store';
import { TABLE_COLORS, CANVAS } from '@/features/canvas/constants/canvas.constants';
import type { TableNodeData, NoteNodeData, RelationshipEdgeData } from '@/features/canvas/types/CanvasNode';
import type { RelationshipType } from '@/features/canvas/types/Canvas';
import type { Point } from '@/shared/types/Geometry';
import { EditorPanel, useEditorSync, useEditorStore } from '@/features/editor';
import { DEFAULT_DSL } from '@/features/editor/stores/editor.store';
import { syncNodesToFeatureStores } from '@/features/canvas/services';
import { useTableStore } from '@/features/table/stores/table.store';
import { useColumnStore } from '@/features/column/stores/column.store';
import { useNoteStore } from '@/features/note/stores/note.store';
import { useRelationshipStore } from '@/features/relationship/stores/relationship.store';
import { ImportSchemaModal } from '@/features/editor/components/ImportSchemaModal';
import { ExportSchemaModal } from '@/features/export';
import { Save, Upload, Share2, Download, Image as ImageIcon, Sparkles, Compass } from 'lucide-react';
import { downloadImage } from '@/features/canvas/services/exportImage.service';
import { FeaturesModal } from '@/features/onboarding/FeaturesModal';
import { useProductTour } from '@/features/onboarding/useProductTour';
// import { PropertiesPanel } from '@/widgets/workspace/PropertiesPanel';

// ─── Inner component (uses useReactFlow — must be inside ReactFlowProvider) ───

interface WorkspaceCanvasInnerProps {
  diagramId: string;
}

function WorkspaceCanvasInner({ diagramId }: WorkspaceCanvasInnerProps): ReactNode {
  const { zoomIn, zoomOut, fitView, screenToFlowPosition, setCenter } = useReactFlow();
  const { x: menuX, y: menuY } = useCanvasContextMenuStore();
  const selectMultipleTables = useCanvasSelectionStore((s) => s.selectMultipleTables);
  const deselectAll = useCanvasSelectionStore((s) => s.deselectAll);
  const setTool = useCanvasInteractionStore((s) => s.setTool);
  const isOpen = useEditorStore((s) => s.isOpen);
  const width = useEditorStore((s) => s.width);
  const toggleSidebar = useEditorStore((s) => s.toggleSidebar);
  const setSidebarWidth = useEditorStore((s) => s.setSidebarWidth);
  const setDslText = useEditorStore((s) => s.setDslText);

  // Fetch diagram data
  const navigate = useNavigate();
  const hasRedirectedForAccessRef = useRef(false);
  const { data: diagram, isLoading: isDiagramLoading, error: diagramError } = useQuery(diagramQueryOptions(diagramId));
  const { data: project, isLoading: isProjectLoading, error: projectError } = useQuery(projectQueryOptions(diagram?.projectId || ''));
  const { user } = useAuth();
  const { members, isLoading: isMembersLoading, error: membersError } = useProjectMembers(diagram?.projectId || '');

  const isAccessOrNotFoundError = (err: unknown): boolean => {
    const status = (err as { status?: number } | null)?.status;
    return status === 403 || status === 404;
  };

  const redirectToDashboardOnNoAccess = useCallback(
    (message = 'You no longer have access to this project.') => {
      if (hasRedirectedForAccessRef.current) return;
      hasRedirectedForAccessRef.current = true;
      setIsDirty(false);
      Toast.error(message);
      void queryClient.invalidateQueries({ queryKey: projectKeys.lists() });
      queryClient.removeQueries({ queryKey: diagramKeys.detail(diagramId) });
      navigate('/dashboard', { replace: true });
    },
    [diagramId, navigate],
  );

  const handleServerMutationError = useCallback(
    async (err: unknown, fallbackMessage: string) => {
      if (!isAccessOrNotFoundError(err)) {
        Toast.error(fallbackMessage);
        return;
      }
      try {
        const res = await apiClient.get(`/diagrams/${diagramId}`);
        if (res?.data) {
          Toast.warning('Your edit permissions were removed. Switched to view-only.');
          setIsDirty(false);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: diagramKeys.detail(diagramId) }),
            queryClient.invalidateQueries({ queryKey: projectKeys.lists() }),
            ...(diagram?.projectId
              ? [
                  queryClient.invalidateQueries({ queryKey: projectKeys.detail(diagram.projectId) }),
                  queryClient.invalidateQueries({ queryKey: projectKeys.members(diagram.projectId) }),
                ]
              : []),
          ]);
          return;
        }
      } catch (checkErr) {
        if (isAccessOrNotFoundError(checkErr)) {
          redirectToDashboardOnNoAccess();
          return;
        }
      }
      redirectToDashboardOnNoAccess();
    },
    [diagramId, diagram?.projectId, redirectToDashboardOnNoAccess],
  );

  useEffect(() => {
    const loadError = diagramError || projectError || membersError;
    if (!loadError) return;
    if (isAccessOrNotFoundError(loadError)) {
      redirectToDashboardOnNoAccess();
    }
  }, [diagramError, projectError, membersError, redirectToDashboardOnNoAccess]);
  
  const myMember = members?.find((m: any) => m.user?.id === user?.id);
  const isOwner = project?.ownerId === user?.id;
  const userRole = isOwner ? 'OWNER' : myMember?.role || project?.myRole || 'VIEWER';
  
  
  useEffect(() => {
    if (diagram) {
      document.title = `${diagram.name} | SchemaFlow`;
    } else {
      document.title = 'Workspace | SchemaFlow';
    }
  }, [diagram?.name]);

  const isDataLoading = isDiagramLoading || (!!diagram?.projectId && (isProjectLoading || isMembersLoading));
  
  // Default to false while loading to allow initialization, then re-evaluate
  const isReadOnly = isDataLoading ? false : userRole === 'VIEWER';

  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isFeaturesOpen, setIsFeaturesOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as unknown as HTMLElement)) {
        setIsMenuOpen(false);
      }
    }
    
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
    };
  }, [isMenuOpen]);

  // Start empty — useEditorSync populates from DSL on mount
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [hasInitialized, setHasInitialized] = useState(false);

  const { startTour } = useProductTour({
    autoStart: true,
    ready: !isDataLoading && hasInitialized,
  });

  useEffect(() => {
    const handleStartTour = () => startTour();
    window.addEventListener('workspace:start-tour', handleStartTour);
    return () => window.removeEventListener('workspace:start-tour', handleStartTour);
  }, [startTour]);
  const [showOnlyChanges, setShowOnlyChanges] = useState(false);
  const [isDownloadingImage, setIsDownloadingImage] = useState(false);
  const [previewVersion, setPreviewVersion] = useState<any>(null);
  const [previewBaselineDsl, setPreviewBaselineDsl] = useState<string | null>(null);
  const [isVersionLoading, setIsVersionLoading] = useState(false);
  const [draftBackup, setDraftBackup] = useState<string | null>(null);
  const [draftDirtyBackup, setDraftDirtyBackup] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const handleDownloadImage = async () => {
    if (isDownloadingImage) return;
    setIsDownloadingImage(true);
    
    // Yield to main thread so the UI can render the spinner before blocking processing
    await new Promise(resolve => setTimeout(resolve, 50));
    
    try {
      await downloadImage(nodes, `${project?.name || 'project'}-${diagram?.name || 'schema'}`);
    } finally {
      setIsDownloadingImage(false);
      setIsMenuOpen(false);
    }
  };

  // Compute display nodes and edges based on showOnlyChanges filter
  const displayNodes = useMemo(() => {
    if (!showOnlyChanges) return nodes;
    return nodes.map((n) => {
      if (n.type === 'table') {
        const data = n.data as unknown as TableNodeData;
        const hasModifiedColumns = data.columns.some(
          c => c.reviewState === 'created' || c.reviewState === 'modified' || c.reviewState === 'deleted'
        );
        if ((data.reviewState === 'unchanged' || data.reviewState === 'published') && !hasModifiedColumns) {
          return { ...n, hidden: true };
        }
      }
      if (n.type === 'note') {
        const data = n.data as unknown as NoteNodeData;
        if (data.reviewState === 'unchanged' || data.reviewState === 'published') {
          return { ...n, hidden: true };
        }
      }
      return n;
    });
  }, [nodes, showOnlyChanges]);

  const displayEdges = useMemo(() => {
    if (!showOnlyChanges) return edges;
    const visibleNodeIds = new Set(displayNodes.filter(n => !n.hidden).map(n => n.id));
    return edges.map((e) => {
      return {
        ...e,
        hidden: !visibleNodeIds.has(e.source) || !visibleNodeIds.has(e.target)
      };
    });
  }, [edges, displayNodes, showOnlyChanges]);

  // Initialize DSL from DB when loaded
  useEffect(() => {
    if (diagram && !hasInitialized) {
      if (diagram.dslText) {
        setDslText(diagram.dslText);
      } else {
        // If it's a completely new diagram, reset the global store to DEFAULT_DSL
        // so we don't accidentally inherit the DSL text from the last viewed diagram!
        setDslText(DEFAULT_DSL);
        setIsDirty(true);
      }
      setHasInitialized(true);
    }
  }, [diagram, hasInitialized, setDslText]);

  const effectivePublishedDslText = previewVersion ? previewBaselineDsl : (diagram?.publishedDslText ?? null);

  const { dslText, onDslChange, syncCanvasToEditor } = useEditorSync({
    nodes,
    edges,
    publishedDslText: effectivePublishedDslText,
    previewVersionId: previewVersion?.id ?? null,
    nodesData: diagram?.nodesData,
    onNodesChange: (newNodes) => {
      setNodes(newNodes);
    },
    onEdgesChange: (newEdges) => {
      setEdges(newEdges);
    },
    onSync: (newNodes, newEdges) => {
      syncNodesToFeatureStores(newNodes, newEdges);
    },
    enabled: hasInitialized, // Always enable sync after init to load nodes!
    onDirty: () => setIsDirty(true),
  });

  const handlePreviewVersion = useCallback(async (version: any) => {
    if (!previewVersion) {
      setDraftBackup(dslText);
      setDraftDirtyBackup(isDirty);
    }
    try {
      setIsVersionLoading(true);
      const fullVersion = await queryClient.fetchQuery(versionQueryOptions(diagramId, version.id));
      const publishedVersionsAsc = (diagram?.versions || [])
        .filter((v: any) => v.status === 'PUBLISHED')
        .sort((a: any, b: any) => a.versionNumber - b.versionNumber);
      const currentIdx = publishedVersionsAsc.findIndex((v: any) => v.id === version.id);
      const prevVersion = currentIdx > 0 ? publishedVersionsAsc[currentIdx - 1] : null;

      let baselineDsl: string | null = null;
      if (prevVersion) {
        const prevFull = await queryClient.fetchQuery(versionQueryOptions(diagramId, prevVersion.id));
        baselineDsl = prevFull?.dslText?.trim() ? prevFull.dslText : null;
      }

      setPreviewBaselineDsl(baselineDsl);
      setDslText(fullVersion.dslText || '');
      setPreviewVersion({ ...version, ...fullVersion });

      setTimeout(() => {
        setIsVersionLoading(false);
      }, 150);
    } catch (e) {
      setIsVersionLoading(false);
      await handleServerMutationError(e, 'Failed to load version details');
    }
  }, [diagram?.versions, diagramId, dslText, isDirty, previewVersion, setDslText, handleServerMutationError]);

  const handleExitPreview = useCallback(() => {
    setIsVersionLoading(true);
    setTimeout(() => {
      if (draftBackup !== null) {
        setDslText(draftBackup);
      }
      setPreviewBaselineDsl(null);
      setPreviewVersion(null);
      setDraftBackup(null);
      setIsDirty(draftDirtyBackup);
      setTimeout(() => {
        setIsVersionLoading(false);
      }, 150);
    }, 50);
  }, [draftBackup, draftDirtyBackup, setDslText]);

  const handleRestoreVersion = useCallback(async () => {
    if (!previewVersion || !diagram) return;
    try {
      const restoredDsl = previewVersion.dslText || '';
      await updateDiagram(
        diagramId,
        undefined,
        diagram.projectId,
        restoredDsl
      );
      setDslText(restoredDsl);
      setPreviewBaselineDsl(null);
      setDraftBackup(null);
      setPreviewVersion(null);
      setIsDirty(false);
      Toast.success(`Restored to v${previewVersion.versionNumber}.0`);
    } catch (e) {
      await handleServerMutationError(e, 'Failed to restore version');
    }
  }, [diagramId, diagram, previewVersion, setDslText, handleServerMutationError]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      setNodes((ns) => {
        const updated = applyNodeChanges(changes, ns);
        
        let shouldSync = false;
        for (const change of changes) {
          if (change.type === 'position' && change.dragging === false) {
            if (!isReadOnly) setIsDirty(true);
            shouldSync = true; // Drag ended
          } else if (
            change.type === 'add' ||
            change.type === 'remove' ||
            change.type === 'dimensions'
          ) {
            shouldSync = true;
          }
        }
        
        if (shouldSync && !isReadOnly) {
          syncNodesToFeatureStores(updated, edges, 'geometry');
        }
        return updated;
      });
    },
    [edges, isReadOnly],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      setEdges((es) => {
        const updated = applyEdgeChanges(changes, es);
        if (!isReadOnly) {
          syncNodesToFeatureStores(nodes, updated, 'geometry');
        }
        return updated;
      });
    },
    [nodes, isReadOnly],
  );

  const saveDiagramSnapshot = useCallback(async () => {
    if (!diagram || isReadOnly || previewVersion) return;
    const nodesData: Record<string, { x: number; y: number }> = {};
    nodes.forEach((n) => {
      if (n.type === 'table' || n.type === 'note' || n.type === 'enum') {
        const data = n.data as any;
        if (data.reviewState === 'deleted') return;
        const key = n.type === 'table' ? data.name : n.type === 'note' ? data.noteId : data.enumId;
        if (key) {
          nodesData[key] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
        }
      }
    });
    try {
      await updateDiagram(diagramId, undefined, diagram.projectId, dslText, nodesData);
    } catch (err) {
      await handleServerMutationError(err, 'Failed to save diagram changes');
      throw err;
    }
    setIsDirty(false);
  }, [diagram, diagramId, dslText, handleServerMutationError, isReadOnly, nodes, previewVersion]);

  const { status: autosaveStatus, lastSavedAt, flush } = useCanvasAutosave({
    isDirty: isDirty && !isReadOnly && !previewVersion,
    onSave: saveDiagramSnapshot,
  });

  const publishedVersionsList = useMemo(
    () => (diagram?.versions || []).filter((v: any) => v.status === 'PUBLISHED'),
    [diagram?.versions],
  );
  const nextVersionNumber = useMemo(
    () => publishedVersionsList.reduce((max: number, v: any) => Math.max(max, v.versionNumber ?? 0), 0) + 1,
    [publishedVersionsList],
  );
  const isFirstPublish = publishedVersionsList.length === 0 || !diagram?.publishedDslText;
  const hasChangesToPublish = useMemo(() => {
    if (!diagram) return false;
    if (!diagram.publishedDslText) return dslText.trim().length > 0;
    return dslText !== diagram.publishedDslText;
  }, [diagram, dslText]);

  const publishSummary: PublishSummary = useMemo(() => {
    let tablesAdded = 0;
    let tablesModified = 0;
    let tablesDeleted = 0;
    let columnsAdded = 0;
    let columnsModified = 0;
    let columnsDeleted = 0;

    for (const n of nodes) {
      if (n.type !== 'table') continue;
      const data = n.data as unknown as TableNodeData;
      if (data.reviewState === 'created') tablesAdded++;
      else if (data.reviewState === 'modified') tablesModified++;
      else if (data.reviewState === 'deleted') tablesDeleted++;

      for (const col of data.columns) {
        if (col.reviewState === 'created') columnsAdded++;
        else if (col.reviewState === 'modified') columnsModified++;
        else if (col.reviewState === 'deleted') columnsDeleted++;
      }
    }
    return { tablesAdded, tablesModified, tablesDeleted, columnsAdded, columnsModified, columnsDeleted };
  }, [nodes]);

  const handleConfirmPublish = useCallback(async (versionNote?: string) => {
    if (!diagram) return;
    setIsPublishing(true);
    try {
      if (isDirty) {
        await saveDiagramSnapshot();
      }
      const { publishDiagram } = await import('@/features/diagram/api/mutations');
      await publishDiagram(diagramId, diagram.projectId, versionNote);
      setIsPublishModalOpen(false);
      Toast.success(`Published v${nextVersionNumber}.0 successfully`);
      queryClient.invalidateQueries({ queryKey: diagramKeys.byProject(diagram.projectId) });
      queryClient.invalidateQueries({ queryKey: diagramKeys.detail(diagramId) });
    } catch (error: any) {
      await handleServerMutationError(error, 'Failed to publish diagram');
    } finally {
      setIsPublishing(false);
    }
  }, [diagram, diagramId, handleServerMutationError, isDirty, nextVersionNumber, saveDiagramSnapshot]);

  // Keyboard shortcuts: E sidebar, V pointer/select, H hand/pan, Escape deselect, Ctrl+S save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        flush();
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
      if (e.key === 'e' || e.key === 'E') {
        toggleSidebar();
      } else if (e.key === 'v' || e.key === 'V') {
        setTool('pointer');
      } else if (e.key === 'h' || e.key === 'H') {
        setTool('hand');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleSidebar, flush, deselectAll, setTool]);


  const handleConnect = useCallback<OnConnect>(
    (connection) => {
      const newEdge = {
        ...connection,
        id: crypto.randomUUID() as string,
        type: 'relationship',
        data: {
          relationshipId: crypto.randomUUID() as string,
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
      setIsDirty(true);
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
          name: 'new_table',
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
      setIsDirty(true);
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
        title: title,
        color: TABLE_COLORS[colorIndex] ?? TABLE_COLORS[0],
        content: '',
        reviewState: 'created',
        width: CANVAS.NOTE_DEFAULT_WIDTH,
        height: CANVAS.NOTE_DEFAULT_HEIGHT,
      } as const;

      useNoteStore.getState().addNote({
        id,
        versionId: 'local',
        ...noteData
      });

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
      setIsDirty(true);
    },
    [nodes, edges, syncCanvasToEditor],
  );

  const handleAddTableFromToolbar = useCallback(() => {
    const center = screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    handleAddTable(center);
  }, [screenToFlowPosition, handleAddTable]);

  const handleAddNoteFromToolbar = useCallback(() => {
    const center = screenToFlowPosition({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
    });
    handleAddNote(center);
  }, [screenToFlowPosition, handleAddNote]);

  const _handleAddTableFromContextMenu = useCallback(() => {
    const position = screenToFlowPosition({ x: menuX, y: menuY });
    handleAddTable(position);
  }, [screenToFlowPosition, menuX, menuY, handleAddTable]);

  const _handleAddNoteFromContextMenu = useCallback(() => {
    const position = screenToFlowPosition({ x: menuX, y: menuY });
    handleAddNote(position);
  }, [screenToFlowPosition, menuX, menuY, handleAddNote]);

  const _handleDeleteTarget = useCallback(
    (id: string) => {
      const newNodes = nodes.filter((n) => {
        const data = n.data as unknown as TableNodeData | NoteNodeData;
        if ('tableId' in data) return data.tableId !== id;
        if ('noteId' in data) return data.noteId !== id;
        return true;
      });
      const newEdges = edges.filter((e) => {
        const data = e.data as unknown as RelationshipEdgeData;
        return data.relationshipId !== id;
      });
      setNodes(newNodes);
      setEdges(newEdges);
      syncCanvasToEditor(newNodes, newEdges);
      // Also remove from feature stores
      useTableStore.getState().removeTable(id);
      useColumnStore.getState().removeTableColumns(id);
      useNoteStore.getState().removeNote(id);
      useRelationshipStore.getState().removeRelationship(id);
      setIsDirty(true);
    },
    [nodes, edges, syncCanvasToEditor],
  );

  const _handleRenameTable = useCallback(
    (tableId: string, newName: string) => {
      useTableStore.getState().updateTable(tableId, { name: newName });
      setNodes((ns) => {
        const newNodes = ns.map((n) => {
          if (n.id === tableId) {
            const data = n.data as unknown as TableNodeData;
            return { ...n, data: { ...data, name: newName } };
          }
          return n;
        });
        return newNodes;
      });
      setIsDirty(true);
    },
    [],
  );

  const handleChangeTableColor = useCallback(
    (tableId: string, color: string) => {
      setNodes((ns) => {
        const newNodes = ns.map((n) => {
          if (n.id === tableId) {
            const data = n.data as unknown as TableNodeData;
            return { ...n, data: { ...data, color } };
          }
          return n;
        });
        syncCanvasToEditor(newNodes, edges);
        return newNodes;
      });
      setIsDirty(true);
    },
    [edges, syncCanvasToEditor],
  );

  const handleChangeNoteColor = useCallback(
    (noteId: string, color: string) => {
      setNodes((ns) => {
        const newNodes = ns.map((n) => {
          if (n.id === noteId && n.type === 'note') {
            const data = n.data as unknown as NoteNodeData;
            return { ...n, data: { ...data, color } };
          }
          return n;
        });
        syncCanvasToEditor(newNodes, edges);
        return newNodes;
      });
      setIsDirty(true);
    },
    [edges, syncCanvasToEditor],
  );

  useEffect(() => {
    const handleColorChange = (e: CustomEvent<{ tableId: string; color: string }>) => {
      handleChangeTableColor(e.detail.tableId, e.detail.color);
    };
    const handleNoteColorChange = (e: CustomEvent<{ noteId: string; color: string }>) => {
      handleChangeNoteColor(e.detail.noteId, e.detail.color);
    };
    window.addEventListener('canvas:change-table-color', handleColorChange as EventListener);
    window.addEventListener('canvas:change-note-color', handleNoteColorChange as EventListener);
    return () => {
      window.removeEventListener('canvas:change-table-color', handleColorChange as EventListener);
      window.removeEventListener('canvas:change-note-color', handleNoteColorChange as EventListener);
    };
  }, [handleChangeTableColor, handleChangeNoteColor]);

  useEffect(() => {
    const handleScrollToTable = (e: CustomEvent<string>) => {
      const tableName = e.detail;
      const node = nodes.find(n => n.type === 'table' && (n.data as unknown as TableNodeData).name === tableName);
      if (node) {
        const x = node.position.x + (node.width ?? 240) / 2;
        const y = node.position.y + (node.height ?? 200) / 2;
        setCenter(x, y, { zoom: 1, duration: 800 });
        selectMultipleTables([(node.data as unknown as TableNodeData).tableId]);
        setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === node.id })));
      }
    };
    
    const handleScrollToNote = (e: CustomEvent<string>) => {
      const title = e.detail;
      const node = nodes.find(n => n.type === 'note' && (n.data as unknown as NoteNodeData).title === title);
      if (node) {
        const x = node.position.x + (node.width ?? 250) / 2;
        const y = node.position.y + (node.height ?? 200) / 2;
        setCenter(x, y, { zoom: 1, duration: 800 });
      }
    };

    window.addEventListener('canvas:scroll-to-table', handleScrollToTable as EventListener);
    window.addEventListener('canvas:scroll-to-note', handleScrollToNote as EventListener);
    return () => {
      window.removeEventListener('canvas:scroll-to-table', handleScrollToTable as EventListener);
      window.removeEventListener('canvas:scroll-to-note', handleScrollToNote as EventListener);
    };
  }, [nodes, setCenter, selectMultipleTables]);

  const _handleChangeRelationshipType = useCallback(
    (relId: string, relationshipType: RelationshipType) => {
      useRelationshipStore.getState().updateRelationship(relId, { relationshipType });
      setEdges((es) => {
        const newEdges = es.map((e) => {
          const data = e.data as unknown as RelationshipEdgeData;
          if (data.relationshipId === relId) {
            return { ...e, data: { ...data, relationshipType } };
          }
          return e;
        });
        return newEdges;
      });
      setIsDirty(true);
    },
    [],
  );

  const _handleSelectAll = useCallback(() => {
    const tableIds = nodes
      .filter((n) => n.type === 'table')
      .map((n) => (n.data as unknown as TableNodeData).tableId);
    selectMultipleTables(tableIds);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.type === 'table' })));
  }, [nodes, selectMultipleTables]);

  const handleFitView = useCallback(() => {
    fitView({ duration: 300 });
  }, [fitView]);

  const handleAutoLayout = useCallback(async (direction: string) => {
    const { getLayoutedElements } = await import('@/features/canvas/services/layout.service');
    const { nodes: layoutedNodes, edges: layoutedEdges } = await getLayoutedElements(nodes, edges, direction as any);
    setNodes(layoutedNodes);
    setEdges(layoutedEdges);
    syncCanvasToEditor(layoutedNodes, layoutedEdges);
    syncNodesToFeatureStores(layoutedNodes, layoutedEdges, 'geometry');
    setIsDirty(true);
    setTimeout(() => {
      fitView({ duration: 800, padding: 0.2 });
    }, 50);
  }, [nodes, edges, fitView, syncCanvasToEditor]);

  // Synchronize changes from Note store back to Editor DSL
  // (e.g. when user edits note content)
  useEffect(() => {
    if (isReadOnly) return;
    const handleNoteChange = () => {
      setIsDirty(true);
      // We sync using the current nodes and edges
      setNodes((currentNodes) => {
        setEdges((currentEdges) => {
          syncCanvasToEditor(currentNodes, currentEdges);
          return currentEdges;
        });
        return currentNodes;
      });
    };
    window.addEventListener('canvas:note-changed', handleNoteChange as EventListener);
    return () => window.removeEventListener('canvas:note-changed', handleNoteChange as EventListener);
  }, [isReadOnly, syncCanvasToEditor]);

  const _tableCount = nodes.filter((n) => n.type === 'table').length;

  if (diagramError || projectError) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 w-full h-full text-muted-foreground">
        <p className="text-sm">Unable to load this diagram.</p>
        <button
          onClick={() => navigate('/dashboard', { replace: true })}
          className="px-4 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  if (isDataLoading || !hasInitialized) {
    return <div className="flex items-center justify-center w-full h-full text-muted-foreground">Loading diagram...</div>;
  }

  const isPreviewMode = !!previewVersion;
  const isCanvasReadOnly = isReadOnly || isPreviewMode;

  return (
    <div className="flex w-full h-full overflow-hidden">
      {isOpen && (
        <EditorPanel
          value={dslText}
          onChange={onDslChange}
          width={width}
          onWidthChange={setSidebarWidth}
          onSave={flush}
          isReadOnly={isCanvasReadOnly}
          versions={diagram?.versions || []}
          onPreviewVersion={handlePreviewVersion}
        />
      )}

      {/* Center: Canvas */}
      <div data-tour="canvas-area" className="relative flex-1 overflow-hidden">
        {isVersionLoading && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <div className="flex flex-col items-center gap-3">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-medium text-foreground">Loading version...</p>
            </div>
          </div>
        )}

        {isPreviewMode && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-primary/10 border border-primary text-primary px-6 py-3 rounded-full shadow-lg flex items-center gap-6 backdrop-blur-md">
            <span className="font-semibold text-sm">
              👀 Previewing v{previewVersion.versionNumber}.0
              {previewVersion.publishedAt && ` - Published ${new Date(previewVersion.publishedAt).toLocaleDateString()}`}
            </span>
            <div className="flex items-center gap-2 border-l border-primary/20 pl-6">
              {!isReadOnly && (
                <button 
                  onClick={handleRestoreVersion}
                  className="bg-primary text-primary-foreground px-4 py-1.5 rounded-full text-xs font-bold hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Restore Version
                </button>
              )}
              <button 
                onClick={handleExitPreview}
                className="bg-background text-foreground border border-border px-4 py-1.5 rounded-full text-xs font-bold hover:bg-surface-hover transition-colors shadow-sm"
              >
                Exit Preview
              </button>
            </div>
          </div>
        )}

        <CanvasCore
          nodes={displayNodes}
          edges={displayEdges}
          nodesDraggable={!isCanvasReadOnly}
          nodesConnectable={!isCanvasReadOnly}
          isReadOnly={isCanvasReadOnly}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          {...(isCanvasReadOnly ? {} : {
            onConnect: handleConnect,
          })}
        />

        {!isCanvasReadOnly && (
          <CanvasContextMenu
            onAddTable={_handleAddTableFromContextMenu}
            onAddNote={_handleAddNoteFromContextMenu}
            onDeleteTarget={_handleDeleteTarget}
            onSelectAll={_handleSelectAll}
            onFitView={handleFitView}
            onRenameTable={_handleRenameTable}
            onChangeTableColor={handleChangeTableColor}
            onChangeNoteColor={handleChangeNoteColor}
            onChangeRelationshipType={_handleChangeRelationshipType}
          />
        )}

        {/* Top Floating Controls */}
        <div 
          className="absolute top-3 inset-x-3 flex items-start pointer-events-none gap-4"
          style={{ zIndex: 10 }}
        >
          {/* Left Column: Spacer to push center exactly into the middle */}
          <div className="flex-1 min-w-0" />

          {/* Center Column: Toolbar (Fixed Width) */}
          <div className={`shrink-0 pointer-events-auto flex justify-center ${isPreviewMode ? 'opacity-0 pointer-events-none' : ''}`}>
            <CanvasToolbar
              {...(!isCanvasReadOnly && {
                onAddTable: handleAddTableFromToolbar,
                onAddNote: handleAddNoteFromToolbar,
                onPublish: () => setIsPublishModalOpen(true),
                onAutoLayout: handleAutoLayout,
              })}
              onZoomIn={zoomIn}
              onZoomOut={zoomOut}
              onFitView={handleFitView}
              isSidebarOpen={isOpen}
              onToggleSidebar={toggleSidebar}
              showOnlyChanges={showOnlyChanges}
              onToggleShowChanges={() => setShowOnlyChanges(prev => !prev)}
            />
          </div>

          {/* Right Column: Actions & Metadata (Shrinks to prevent overlap) */}
          <div className="flex-1 min-w-0 flex justify-end items-start gap-2 pointer-events-auto">
            {/* Metadata */}
            {diagram && (
              <div className="flex flex-col justify-center items-end gap-0.5 bg-card/80 backdrop-blur border border-border px-3 h-10 rounded-lg shadow-sm pointer-events-none min-w-0">
                <div className="flex items-center gap-2 max-w-full">
                  <span className="text-xs text-foreground font-medium truncate" title={diagram.name}>
                    {diagram.name}
                  </span>
                  <span className="shrink-0 w-[76px] text-center whitespace-nowrap px-1 py-0.5 bg-primary/10 text-primary text-[10px] font-semibold rounded uppercase tracking-wide">
                    {diagram.versionTag}
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground whitespace-nowrap max-w-full">
                  {diagram.updatedByName && (
                    <span className="truncate" title={`By ${diagram.updatedByName}`}>
                      By {diagram.updatedByName}
                    </span>
                  )}
                  <span className="shrink-0">•</span>
                  <span className="shrink-0">{new Date(diagram.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            )}

            {/* Action Menu Dropdown */}
            <div className="relative shrink-0" ref={menuRef} data-tour="workspace-menu">
                <button 
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className="flex items-center justify-center gap-1.5 px-3 h-10 bg-card/95 backdrop-blur border border-border rounded-lg shadow-sm hover:bg-surface-hover text-foreground text-xs font-semibold"
                >
                  Menu
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>
                
                {isMenuOpen && (
                  <div className="absolute right-0 top-full mt-1 w-48 bg-card border border-border rounded-lg shadow-xl py-1 text-xs text-foreground z-50">
                    {!isCanvasReadOnly && (
                      <button onClick={() => { flush(); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                        <Save size={14} className="text-muted-foreground" />
                        Save Changes
                      </button>
                    )}
                    {!isCanvasReadOnly && (
                      <button onClick={() => { setIsImportOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                        <Upload size={14} className="text-muted-foreground" />
                        Import Schema
                      </button>
                    )}
                    {!isCanvasReadOnly && (
                      <button onClick={() => { setIsExportOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                        <Download size={14} className="text-muted-foreground" />
                        Export Schema
                      </button>
                    )}
                    <button onClick={handleDownloadImage} disabled={isDownloadingImage} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium disabled:opacity-50">
                      {isDownloadingImage ? (
                        <svg className="animate-spin text-muted-foreground" xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                      ) : (
                        <ImageIcon size={14} className="text-muted-foreground" />
                      )}
                      Download Image (PNG)
                    </button>
                    {isOwner && (
                      <button onClick={() => { setIsShareOpen(true); setIsMenuOpen(false); }} className="flex items-center gap-2 w-full text-left px-3 py-2 hover:bg-surface-hover font-medium">
                        <Share2 size={14} className="text-muted-foreground" />
                        Share Project
                      </button>
                    )}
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

        {/* Bottom Floating Status Bar */}
        <CanvasStatusBar
          nodeCount={nodes.filter(n => n.type === 'table' && (n.data as unknown as TableNodeData).reviewState !== 'deleted').length}
          autosaveStatus={autosaveStatus}
          lastSavedAt={lastSavedAt}
        />
      </div>

      {/* Right: Properties panel */}
      {/* <PropertiesPanel /> */}

      {isShareOpen && project && (
        <ManageMembersModal
          isOpen={isShareOpen}
          onClose={() => setIsShareOpen(false)}
          projectId={project.id}
          projectName={project.name}
          isOwner={isOwner}
        />
      )}

      {isImportOpen && (
        <ImportSchemaModal
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          diagramId={diagramId}
          onAccessError={(err) => handleServerMutationError(err, 'Import failed.')}
          onSuccess={(res) => {
            queryClient.invalidateQueries({ queryKey: diagramKeys.detail(diagramId) });
            const dsl = res?.data?.dslText;
            if (dsl) {
              onDslChange(dsl);
            }
          }}
        />
      )}

      {isExportOpen && (
        <ExportSchemaModal
          isOpen={isExportOpen}
          onClose={() => setIsExportOpen(false)}
          dslText={dslText}
          diagramName={diagram?.name || 'diagram'}
        />
      )}

      <FeaturesModal
        open={isFeaturesOpen}
        onClose={() => setIsFeaturesOpen(false)}
        onStartTour={startTour}
      />

      <PublishDiagramModal
        open={isPublishModalOpen}
        onClose={() => setIsPublishModalOpen(false)}
        onConfirm={handleConfirmPublish}
        isLoading={isPublishing}
        nextVersionNumber={nextVersionNumber}
        isFirstPublish={isFirstPublish}
        hasChanges={hasChangesToPublish}
        summary={publishSummary}
      />
    </div>
  );
}

// ─── Public widget ─────────────────────────────────────────────────────────────

interface WorkspaceCanvasProps {
  diagramId: string;
}

export function WorkspaceCanvas({ diagramId }: WorkspaceCanvasProps): ReactNode {
  return (
    <ReactFlowProvider>
      <WorkspaceCanvasInner key={diagramId} diagramId={diagramId} />
    </ReactFlowProvider>
  );
}
