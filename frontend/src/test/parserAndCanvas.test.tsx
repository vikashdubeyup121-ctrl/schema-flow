import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { parseDsl } from '@/features/editor/services/dslParser.service';
import { dslAstToCanvasNodes } from '@/features/editor/services/dslToCanvas.service';
import { ZOMATO_DEMO_DSL } from '@/features/editor/constants/zomatoSchema';
import { syncNodesToFeatureStores } from '@/features/canvas/services/storeSync.service';
import { ColumnRow } from '@/features/column/components/ColumnRow/ColumnRow';
import { Table } from '@/features/table/components/Table/Table';
import { CanvasToolbar } from '@/features/canvas/components/CanvasToolbar/CanvasToolbar';
import { useCanvasInteractionStore } from '@/features/canvas/stores/canvasInteraction.store';
import { useCanvasSelectionStore } from '@/features/canvas/stores/canvasSelection.store';
import { computeAreaSelection } from '@/features/canvas/services/selection.service';

describe('Forgiving DBML Parser, Canvas Mapping, Enums & Records', () => {
  beforeEach(() => {
    syncNodesToFeatureStores([], [], 'full');
  });

  it('parses ZOMATO_DEMO_DSL with 8 tables, 9 optional/standard refs, 2 enums, records, and 0 diagnostics', () => {
    const ast = parseDsl(ZOMATO_DEMO_DSL);
    expect(ast.tables).toHaveLength(8);
    expect(ast.refs).toHaveLength(9);
    expect(ast.enums?.map((e) => e.name)).toEqual(['order_status', 'payment_status']);
    expect(ast.records).toHaveLength(1);
    expect(ast.notes).toHaveLength(1);
    expect(ast.diagnostics).toEqual([]);
  });

  it('maps optional refs, enums, and records onto ReactFlow nodes and edges', () => {
    const dsl = `
Enum order_status {
  placed [note: 'New']
  delivered
}
Table orders [headercolor: #dc2626] {
  id uuid [pk]
  user_id uuid [not null]
  status order_status [not null]
}
Table users {
  id uuid [pk]
}
Ref: orders.user_id ?> users.id
Records orders(id, status) {
  'o1', 'placed'
  'o2', 'delivered'
}
`;
    const ast = parseDsl(dsl);
    const { nodes, edges } = dslAstToCanvasNodes(ast, [], []);

    const enumNode = nodes.find((n) => n.type === 'enum');
    expect(enumNode).toBeDefined();
    expect((enumNode?.data as any).values).toHaveLength(2);

    const ordersNode = nodes.find((n) => n.type === 'table' && (n.data as any).name === 'orders');
    expect((ordersNode?.data as any).color).toBe('#dc2626');
    expect((ordersNode?.data as any).records[0].rows).toHaveLength(2);

    const statusCol = (ordersNode?.data as any).columns.find((c: any) => c.name === 'status');
    expect(statusCol.enumValues).toHaveLength(2);

    expect(edges[0]?.data).toMatchObject({
      relationshipType: 'MANY_TO_ONE',
      leftOptional: true,
      rightOptional: false,
    });
  });

  it('shows enum values on hover over an enum-typed ColumnRow', () => {
    const ast = parseDsl(`
Enum order_status {
  placed
  delivered
}
Table orders {
  id uuid [pk]
  status order_status [not null]
}
`);
    const { nodes, edges } = dslAstToCanvasNodes(ast, [], []);
    syncNodesToFeatureStores(nodes, edges, 'full');

    render(
      <ReactFlowProvider>
        <ColumnRow columnId="col-table-orders-status" />
      </ReactFlowProvider>,
    );

    const row = screen.getByText('status').closest('div')!;
    fireEvent.mouseEnter(row);

    expect(screen.getByText('Enum: order_status')).toBeInTheDocument();
    expect(screen.getByText('placed')).toBeInTheDocument();
    expect(screen.getByText('delivered')).toBeInTheDocument();
  });

  it('shows Records footer on Table, previews on hover, and expands inline on click', () => {
    const ast = parseDsl(ZOMATO_DEMO_DSL);
    const { nodes, edges } = dslAstToCanvasNodes(ast, [], []);
    syncNodesToFeatureStores(nodes, edges, 'full');

    render(
      <ReactFlowProvider>
        <Table tableId="table-restaurants" />
      </ReactFlowProvider>,
    );

    const recordsButton = screen.getByRole('button', { name: /Records \(2\)/i });
    expect(recordsButton).toBeInTheDocument();

    // Hover preview
    fireEvent.mouseEnter(recordsButton.parentElement!);
    expect(screen.getByText('Sample Records (2)')).toBeInTheDocument();
    expect(screen.getByText('Biryani Blues')).toBeInTheDocument();
    fireEvent.mouseLeave(recordsButton.parentElement!);

    // Click to expand inline
    fireEvent.click(recordsButton);
    expect(screen.getByText('Truffles')).toBeInTheDocument();
    expect(screen.getByText('Hide')).toBeInTheDocument();
  });

  it('toggles between Pointer/Select and Hand/Pan tools in CanvasToolbar', () => {
    useCanvasInteractionStore.getState().setTool('pointer');

    render(
      <CanvasToolbar
        onZoomIn={() => {}}
        onZoomOut={() => {}}
        onFitView={() => {}}
        isSidebarOpen={true}
        onToggleSidebar={() => {}}
      />,
    );

    const handBtn = screen.getByRole('button', { name: 'Hand / Pan (H)' });
    const pointerBtn = screen.getByRole('button', { name: 'Pointer / Select (V)' });

    expect(useCanvasInteractionStore.getState().activeTool).toBe('pointer');
    fireEvent.click(handBtn);
    expect(useCanvasInteractionStore.getState().activeTool).toBe('hand');
    fireEvent.click(pointerBtn);
    expect(useCanvasInteractionStore.getState().activeTool).toBe('pointer');
  });

  it('syncs single, multi, and cleared selections atomically and preserves selection on DSL re-sync', () => {
    const store = useCanvasSelectionStore.getState();
    store.deselectAll();

    // Single table selection sync
    store.setSelection({ tableIds: ['table-users'] });
    expect(useCanvasSelectionStore.getState().selectedTableIds.has('table-users')).toBe(true);
    expect(useCanvasSelectionStore.getState().selectedNoteIds.size).toBe(0);

    // Mixed table + note + relationship selection sync
    store.setSelection({
      tableIds: ['table-users', 'table-orders'],
      noteIds: ['note-1'],
      relationshipIds: ['rel-1'],
    });
    expect(useCanvasSelectionStore.getState().selectedTableIds.size).toBe(2);
    expect(useCanvasSelectionStore.getState().selectedNoteIds.has('note-1')).toBe(true);
    expect(useCanvasSelectionStore.getState().selectedRelationshipIds.has('rel-1')).toBe(true);

    // Partial intersection selection geometry
    const area = computeAreaSelection(
      [
        { id: 't1', x: 100, y: 100, width: 240, height: 200 },
        { id: 't2', x: 500, y: 500, width: 240, height: 200 },
      ],
      { x: 50, y: 50, width: 80, height: 80 },
    );
    expect(Array.from(area.selectedIds)).toEqual(['t1']);

    // Preserve node.selected across dslAstToCanvasNodes sync
    const ast = parseDsl(`
Table users {
  id uuid [pk]
}
`);
    const first = dslAstToCanvasNodes(ast, [], []);
    first.nodes[0] = { ...first.nodes[0]!, selected: true };
    const second = dslAstToCanvasNodes(ast, first.nodes, first.edges);
    expect(second.nodes[0]?.selected).toBe(true);
  });
});
