import { memo, useCallback, useEffect, useRef, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react';
import {
  ReactFlow,
  Background,
  MiniMap,
  BackgroundVariant,
  useReactFlow,
  type OnConnect,
  type OnNodesChange,
  type OnEdgesChange,
  type Node,
  type Edge,
  type OnSelectionChangeParams,
} from '@/lib/reactflow';
import { computeZoomAroundPoint } from '../../services/viewport.service';
import { TableNode } from '../TableNode';
import { NoteNode } from '../NoteNode';
import { EnumNode } from '../EnumNode';
import { RelationshipEdge } from '../RelationshipEdge';
import { useCanvasHover } from '../../hooks/useCanvasHover';
import { useCanvasContextMenu } from '../../hooks/useCanvasContextMenu';
import { useCanvasViewportStore } from '../../stores/canvasViewport.store';
import { useCanvasSelectionStore } from '../../stores/canvasSelection.store';
import { useCanvasInteractionStore } from '../../stores/canvasInteraction.store';
import { CANVAS } from '../../constants/canvas.constants';
import type { TableNodeData, NoteNodeData, RelationshipEdgeData } from '../../types/CanvasNode';

// Node and edge types defined outside component to prevent recreation on render
const nodeTypes = {
  table: TableNode,
  note: NoteNode,
  enum: EnumNode,
} as const;

const edgeTypes = {
  relationship: RelationshipEdge,
} as const;

type AnyMouseEvent = ReactMouseEvent | globalThis.MouseEvent;

interface CanvasCoreProps {
  nodes: Node[];
  edges: Edge[];
  onNodesChange?: OnNodesChange | undefined;
  onEdgesChange?: OnEdgesChange | undefined;
  onConnect?: OnConnect | undefined;
  nodesDraggable?: boolean;
  nodesConnectable?: boolean;
  elementsSelectable?: boolean;
  isReadOnly?: boolean;
}

export const CanvasCore = memo(function CanvasCore({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  nodesDraggable = true,
  nodesConnectable = true,
  elementsSelectable = true,
  isReadOnly = false,
}: CanvasCoreProps): ReactNode {
  const setViewport = useCanvasViewportStore((s) => s.setViewport);
  const deselectAll = useCanvasSelectionStore((s) => s.deselectAll);
  const selectTable = useCanvasSelectionStore((s) => s.selectTable);
  const selectNote = useCanvasSelectionStore((s) => s.selectNote);
  const selectRelationship = useCanvasSelectionStore((s) => s.selectRelationship);
  const selectMultipleTables = useCanvasSelectionStore((s) => s.selectMultipleTables);
  const activeTool = useCanvasInteractionStore((s) => s.activeTool);
  const { onTableHover, onTableLeave } = useCanvasHover(edges);
  const { openMenu } = useCanvasContextMenu();
  const { getViewport, setViewport: setFlowViewport } = useReactFlow();
  const containerRef = useRef<HTMLDivElement>(null);

  // Smooth zoom for both mouse scroll wheels (Ctrl/Cmd + Wheel) and trackpad pinch,
  // avoiding xyflow's macOS factor=10 multiplier that jumps mouse wheels straight to min/max zoom.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('.nowheel')) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const normalizedDelta =
        event.deltaMode === 1
          ? event.deltaY * 16
          : event.deltaMode === 2
            ? event.deltaY * 100
            : event.deltaY;

      if (!normalizedDelta) return;

      const isPinch = event.ctrlKey && !event.metaKey && Math.abs(normalizedDelta) < 15 && event.deltaX === 0;
      const clampedDelta = Math.max(-120, Math.min(120, normalizedDelta));
      const scaleMultiplier = isPinch
        ? Math.pow(2, -clampedDelta * 0.01)
        : Math.exp(-clampedDelta * 0.0014);

      const current = getViewport();
      const rect = el.getBoundingClientRect();
      const pivot = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const nextViewport = computeZoomAroundPoint(current, current.zoom * scaleMultiplier, pivot);

      void setFlowViewport(nextViewport, { duration: 0 });
      setViewport(nextViewport);
    };

    el.addEventListener('wheel', handleWheel, { capture: true, passive: false });
    return () => el.removeEventListener('wheel', handleWheel, { capture: true });
  }, [getViewport, setFlowViewport, setViewport]);

  const handlePaneClick = useCallback(() => {
    deselectAll();
  }, [deselectAll]);

  const handleNodeClick = useCallback(
    (e: AnyMouseEvent, node: Node) => {
      const multi = (e as ReactMouseEvent).metaKey || (e as ReactMouseEvent).ctrlKey;
      if (node.type === 'table') {
        const data = node.data as unknown as TableNodeData;
        selectTable(data.tableId, multi);
      } else if (node.type === 'note') {
        const data = node.data as unknown as NoteNodeData;
        selectNote(data.noteId, multi);
      }
    },
    [selectTable, selectNote],
  );

  const handleEdgeClick = useCallback(
    (e: AnyMouseEvent, edge: Edge) => {
      const multi = (e as ReactMouseEvent).metaKey || (e as ReactMouseEvent).ctrlKey;
      const data = edge.data as unknown as RelationshipEdgeData;
      selectRelationship(data.relationshipId, multi);
    },
    [selectRelationship],
  );

  // Sync rubber-band (drag) multi-selection to Zustand
  const handleSelectionChange = useCallback(
    ({ nodes: selectedNodes }: OnSelectionChangeParams) => {
      const tableIds = selectedNodes
        .filter((n) => n.type === 'table')
        .map((n) => (n.data as unknown as TableNodeData).tableId);
      if (tableIds.length > 1) {
        selectMultipleTables(tableIds);
      }
    },
    [selectMultipleTables],
  );

  const handlePaneContextMenu = useCallback(
    (e: AnyMouseEvent) => {
      if (isReadOnly) {
        e.preventDefault();
        import('@/shared/stores/toast.store').then(m => m.Toast.warning('You only have view permissions for this diagram.'));
        return;
      }
      openMenu(e, 'canvas');
    },
    [openMenu, isReadOnly],
  );

  const handleNodeContextMenu = useCallback(
    (e: AnyMouseEvent, node: Node) => {
      if (isReadOnly) {
        e.preventDefault();
        import('@/shared/stores/toast.store').then(m => m.Toast.warning('You only have view permissions for this diagram.'));
        return;
      }
      const data = node.data as unknown as TableNodeData;
      const targetType = node.type === 'note' ? 'note' : 'table';
      const targetId = node.type === 'note'
        ? (node.data as unknown as NoteNodeData).noteId
        : data.tableId;
      openMenu(e, targetType, targetId);
    },
    [openMenu, isReadOnly],
  );

  const handleNodeDoubleClick = useCallback(
    (e: AnyMouseEvent, _node: Node) => {
      if (isReadOnly) {
        e.preventDefault();
        import('@/shared/stores/toast.store').then(m => m.Toast.warning('You only have view permissions for this diagram.'));
      }
    },
    [isReadOnly]
  );

  const handleNodeMouseEnter = useCallback(
    (_e: AnyMouseEvent, node: Node) => {
      if (node.type === 'table') {
        const data = node.data as unknown as TableNodeData;
        onTableHover(data.tableId);
      }
    },
    [onTableHover],
  );

  const handleNodeMouseLeave = useCallback(() => {
    onTableLeave();
  }, [onTableLeave]);

  const minimapNodeColor = useCallback((node: Node): string => {
    if (node.type === 'table') {
      const data = node.data as unknown as TableNodeData;
      return data.color;
    }
    if (node.type === 'enum') {
      return '#6d28d9';
    }
    return 'hsl(var(--muted))';
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full">
      <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      {...(onNodesChange && { onNodesChange })}
      {...(onEdgesChange && { onEdgesChange })}
      {...(onConnect && { onConnect })}
      onPaneClick={handlePaneClick}
      onNodeClick={handleNodeClick}
      onNodeDoubleClick={handleNodeDoubleClick}
      onEdgeClick={handleEdgeClick}
      onSelectionChange={handleSelectionChange}
      onPaneContextMenu={handlePaneContextMenu}
      onNodeContextMenu={handleNodeContextMenu}
      onNodeMouseEnter={handleNodeMouseEnter}
      onNodeMouseLeave={handleNodeMouseLeave}
      onMove={(_e, viewport) => setViewport(viewport)}
      minZoom={CANVAS.MIN_ZOOM}
      maxZoom={CANVAS.MAX_ZOOM}
      defaultViewport={{ x: 0, y: 0, zoom: CANVAS.DEFAULT_ZOOM }}
      panOnScroll
      panOnDrag={activeTool === 'hand' || activeTool === 'pointer' ? true : [1, 2]}
      selectionOnDrag={false}
      selectionKeyCode="Shift"
      selectNodesOnDrag={false}
      panActivationKeyCode="Space"
      nodesDraggable={nodesDraggable}
      nodesConnectable={nodesConnectable}
      elementsSelectable={elementsSelectable}
      snapToGrid={false}
      proOptions={{ hideAttribution: true }}
      className="bg-canvas"
    >
      <Background
        variant={BackgroundVariant.Dots}
        gap={CANVAS.GRID_SIZE}
        size={1}
        color="hsl(var(--border))"
      />

      <MiniMap
        nodeColor={minimapNodeColor}
        maskColor="hsl(var(--background) / 0.7)"
        style={{ background: 'hsl(var(--surface))', border: '1px solid hsl(var(--border))' }}
        position="bottom-right"
        pannable
        zoomable
      />
    </ReactFlow>
    </div>
  );
});
