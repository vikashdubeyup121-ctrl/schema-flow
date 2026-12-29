import type { Node, Edge } from '@/lib/reactflow';
import type { ReviewState } from '@/features/canvas/types/Canvas';
import type {
  TableNodeData,
  CanvasColumn,
  RelationshipEdgeData,
  ColumnDataType,
  EnumNodeData,
  NoteNodeData,
  TableRecordPreview,
} from '@/features/canvas/types/CanvasNode';
import { TABLE_COLORS } from '@/features/canvas/constants/canvas.constants';
import type { DslAst, DslTable, DslColumn, DslRef, DslEnum } from '../types/DslAst';
import { useNoteStore } from '@/features/note/stores/note.store';

const COLUMN_LAYOUT_STEP_X = 320;
const LAYOUT_ROWS = 3;
const ROW_SPACING = 80;
const HEADER_HEIGHT = 48;
const COLUMN_HEIGHT = 28;
const FOOTER_HEIGHT = 16;

function toColumnDataType(raw: string): ColumnDataType {
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) return 'VARCHAR';
  return trimmed;
}

function isColumnModified(
  col: DslColumn,
  pubCol: DslColumn,
  isFk: boolean,
  wasFk: boolean,
): boolean {
  const colNullable = !col.primaryKey && !col.notNull;
  const pubNullable = !pubCol.primaryKey && !pubCol.notNull;
  return (
    col.dataType.trim().toUpperCase() !== pubCol.dataType.trim().toUpperCase() ||
    Boolean(col.primaryKey) !== Boolean(pubCol.primaryKey) ||
    colNullable !== pubNullable ||
    Boolean(col.unique) !== Boolean(pubCol.unique) ||
    Boolean(col.increment) !== Boolean(pubCol.increment) ||
    (col.defaultValue ?? null) !== (pubCol.defaultValue ?? null) ||
    (col.note ?? null) !== (pubCol.note ?? null) ||
    isFk !== wasFk
  );
}

function isRefModified(ref: DslRef, pubRef: DslRef): boolean {
  return (
    ref.type !== pubRef.type ||
    Boolean(ref.leftOptional) !== Boolean(pubRef.leftOptional) ||
    Boolean(ref.rightOptional) !== Boolean(pubRef.rightOptional) ||
    (ref.onDelete ?? null) !== (pubRef.onDelete ?? null) ||
    (ref.onUpdate ?? null) !== (pubRef.onUpdate ?? null)
  );
}

function buildFkColumnSet(refs: DslRef[]): Set<string> {
  const fkColumns = new Set<string>();
  for (const r of refs) {
    if (r.type === '>' || r.type === '-') fkColumns.add(`${r.fromTable}.${r.fromColumn}`);
    if (r.type === '<') fkColumns.add(`${r.toTable}.${r.toColumn}`);
  }
  return fkColumns;
}

function buildTableNode(
  dslTable: DslTable,
  existingNode: Node | undefined,
  computedPosition: { x: number; y: number },
  publishedAst?: DslAst,
  fkColumns?: Set<string>,
  publishedFkColumns?: Set<string>,
  enumsByName?: Map<string, DslEnum>,
  recordsByTable?: Map<string, TableRecordPreview[]>,
  forceDeleted = false
): Node {
  const id = existingNode?.id ?? `table-${dslTable.name}`;
  const position = existingNode?.position ?? computedPosition;
  const existingData = existingNode?.data as unknown as TableNodeData | undefined;

  const publishedTable = publishedAst?.tables?.find(t => t.name === dslTable.name);

  const columns: CanvasColumn[] = dslTable.columns.map((col, colIndex) => {
    const existingCol = existingData?.columns.find((c) => c.name === col.name);
    const isFk = col.refTarget !== null || (fkColumns?.has(`${dslTable.name}.${col.name}`) ?? false);
    const wasFk =
      publishedTable !== undefined &&
      (publishedTable.columns.find((c) => c.name === col.name)?.refTarget !== null ||
        (publishedFkColumns?.has(`${dslTable.name}.${col.name}`) ?? false));

    let reviewState: ReviewState = forceDeleted ? 'deleted' : 'created';
    if (!forceDeleted && publishedAst) {
      const pubCol = publishedTable?.columns?.find((c) => c.name === col.name);
      if (!pubCol) {
        reviewState = 'created';
      } else if (isColumnModified(col, pubCol, isFk, wasFk)) {
        reviewState = 'modified';
      } else {
        reviewState = 'unchanged';
      }
    }

    const matchedEnum = enumsByName?.get(col.dataType.trim().toLowerCase());

    return {
      id: existingCol?.id ?? `col-${id}-${col.name}`,
      name: col.name,
      dataType: toColumnDataType(col.dataType),
      nullable: !col.primaryKey && !col.notNull,
      primaryKey: col.primaryKey,
      foreignKey: isFk,
      unique: col.unique,
      defaultValue: col.defaultValue,
      note: col.note ?? null,
      ...(matchedEnum ? { enumName: matchedEnum.name, enumValues: matchedEnum.values } : {}),
      reviewState,
      position: colIndex,
    };
  });

  // Append columns that existed in publishedTable but were removed in the current DSL
  if (!forceDeleted && publishedTable) {
    const currentColNames = new Set(dslTable.columns.map((c) => c.name));
    let deletedOffset = 0;
    for (const pubCol of publishedTable.columns) {
      if (currentColNames.has(pubCol.name)) continue;
      const existingCol = existingData?.columns.find((c) => c.name === pubCol.name);
      const wasFk =
        pubCol.refTarget !== null ||
        (publishedFkColumns?.has(`${dslTable.name}.${pubCol.name}`) ?? false);
      const matchedEnum = enumsByName?.get(pubCol.dataType.trim().toLowerCase());

      columns.push({
        id: existingCol?.id ?? `col-${id}-${pubCol.name}`,
        name: pubCol.name,
        dataType: toColumnDataType(pubCol.dataType),
        nullable: !pubCol.primaryKey && !pubCol.notNull,
        primaryKey: pubCol.primaryKey,
        foreignKey: wasFk,
        unique: pubCol.unique,
        defaultValue: pubCol.defaultValue,
        note: pubCol.note ?? null,
        ...(matchedEnum ? { enumName: matchedEnum.name, enumValues: matchedEnum.values } : {}),
        reviewState: 'deleted',
        position: dslTable.columns.length + deletedOffset++,
      });
    }
  }

  const colorIndex = Math.abs(dslTable.name.charCodeAt(0)) % TABLE_COLORS.length;
  
  let tableReviewState: ReviewState = forceDeleted ? 'deleted' : 'created';
  if (!forceDeleted && publishedAst) {
    if (!publishedTable) {
      tableReviewState = 'created';
    } else {
      const hasColumnChanges = columns.some(
        (c) => c.reviewState === 'created' || c.reviewState === 'modified' || c.reviewState === 'deleted',
      );
      const isTableMetaChanged =
        (dslTable.note ?? null) !== (publishedTable.note ?? null) ||
        (dslTable.color ?? null) !== (publishedTable.color ?? null) ||
        JSON.stringify(dslTable.indexes ?? []) !== JSON.stringify(publishedTable.indexes ?? []) ||
        JSON.stringify(dslTable.checks ?? []) !== JSON.stringify(publishedTable.checks ?? []);
      tableReviewState = hasColumnChanges || isTableMetaChanged ? 'modified' : 'unchanged';
    }
  }

  const tableRecords = recordsByTable?.get(dslTable.name);

  const data: TableNodeData = {
    tableId: id,
    name: dslTable.name,
    color: dslTable.color ?? existingData?.color ?? (TABLE_COLORS[colorIndex] ?? TABLE_COLORS[0]),
    collapsed: existingData?.collapsed ?? false,
    reviewState: tableReviewState,
    columns,
    ...(tableRecords?.length ? { records: tableRecords } : {}),
    ...(dslTable.note ? { note: dslTable.note } : {}),
  };

  return {
    id,
    type: 'table',
    position,
    data,
    style: { width: 240 },
    ...(existingNode?.selected ? { selected: true } : {}),
  };
}

export function dslAstToCanvasNodes(
  ast: DslAst,
  existingNodes: Node[],
  _existingEdges: Edge[],
  publishedAst?: DslAst,
  nodesData?: Record<string, { x: number; y: number }>
): { nodes: Node[]; edges: Edge[] } {
  const tablesWithRels = ast.tables.filter(t => ast.refs.some(r => r.fromTable === t.name || r.toTable === t.name));
  const tablesWithoutRels = ast.tables.filter(t => !ast.refs.some(r => r.fromTable === t.name || r.toTable === t.name));

  const rowMaxHeights = Array(LAYOUT_ROWS).fill(0);
  let isolatedRowMaxHeight = 0;
  
  // First pass: find maximum height for each row of connected tables
  tablesWithRels.forEach((table, index) => {
    const rowIndex = index % LAYOUT_ROWS;
    const tableHeight = HEADER_HEIGHT + table.columns.length * COLUMN_HEIGHT + FOOTER_HEIGHT;
    if (tableHeight > rowMaxHeights[rowIndex]) {
      rowMaxHeights[rowIndex] = tableHeight;
    }
  });

  // First pass: find maximum height for isolated tables
  tablesWithoutRels.forEach((table) => {
    const tableHeight = HEADER_HEIGHT + table.columns.length * COLUMN_HEIGHT + FOOTER_HEIGHT;
    if (tableHeight > isolatedRowMaxHeight) {
      isolatedRowMaxHeight = tableHeight;
    }
  });

  // Calculate starting Y coordinate for each connected row
  const rowY = Array(LAYOUT_ROWS).fill(80);
  for (let i = 1; i < LAYOUT_ROWS; i++) {
    rowY[i] = rowY[i - 1] + rowMaxHeights[i - 1] + ROW_SPACING;
  }

  // Calculate starting Y coordinate for isolated tables row
  const lastConnectedRowIndex = LAYOUT_ROWS - 1;
  const isolatedRowY = tablesWithRels.length > 0 
    ? rowY[lastConnectedRowIndex] + rowMaxHeights[lastConnectedRowIndex] + (ROW_SPACING * 2) 
    : 80;

  const fkColumns = buildFkColumnSet(ast.refs);
  const publishedFkColumns = publishedAst ? buildFkColumnSet(publishedAst.refs) : undefined;

  const enumsByName = new Map<string, DslEnum>();
  for (const e of ast.enums ?? []) {
    enumsByName.set(e.name.toLowerCase(), e);
  }

  const recordsByTable = new Map<string, TableRecordPreview[]>();
  for (const rec of ast.records ?? []) {
    const list = recordsByTable.get(rec.table) ?? [];
    list.push({
      columns: rec.columns,
      rows: rec.rows,
      ...(rec.isExample ? { isExample: true } : {}),
    });
    recordsByTable.set(rec.table, list);
  }

  const connectedNodes: Node[] = tablesWithRels.map((table, index) => {
    const existing = existingNodes.find(
      (n) => n.type === 'table' && (n.data as unknown as TableNodeData).name === table.name,
    );
    const rowIndex = index % LAYOUT_ROWS;
    const colIndex = Math.floor(index / LAYOUT_ROWS);
    
    let computedPosition = {
      x: colIndex * COLUMN_LAYOUT_STEP_X + 80,
      y: rowY[rowIndex],
    };
    const savedPos = nodesData?.[table.name];
    if (savedPos) {
      computedPosition = { x: savedPos.x, y: savedPos.y };
    }

    return buildTableNode(table, existing, computedPosition, publishedAst, fkColumns, publishedFkColumns, enumsByName, recordsByTable);
  });

  const isolatedNodes: Node[] = tablesWithoutRels.map((table, index) => {
    const existing = existingNodes.find(
      (n) => n.type === 'table' && (n.data as unknown as TableNodeData).name === table.name,
    );
    let computedPosition = {
      x: index * COLUMN_LAYOUT_STEP_X + 80,
      y: isolatedRowY,
    };
    const savedPos = nodesData?.[table.name];
    if (savedPos) {
      computedPosition = { x: savedPos.x, y: savedPos.y };
    }
    
    return buildTableNode(table, existing, computedPosition, publishedAst, fkColumns, publishedFkColumns, enumsByName, recordsByTable);
  });

  // Render tables that were deleted since the published baseline as red deleted ghost nodes
  const currentTableNames = new Set(ast.tables.map((t) => t.name));
  const deletedTableNodes: Node[] = (publishedAst?.tables ?? [])
    .filter((pt) => !currentTableNames.has(pt.name))
    .map((pubTable, index) => {
      const existing = existingNodes.find(
        (n) => n.type === 'table' && (n.data as unknown as TableNodeData).name === pubTable.name,
      );
      let computedPosition = {
        x: (tablesWithoutRels.length + index) * COLUMN_LAYOUT_STEP_X + 80,
        y: isolatedRowY,
      };
      const savedPos = nodesData?.[pubTable.name];
      if (savedPos) {
        computedPosition = { x: savedPos.x, y: savedPos.y };
      }
      return buildTableNode(pubTable, existing, computedPosition, publishedAst, fkColumns, publishedFkColumns, enumsByName, recordsByTable, true);
    });

  const nodes = [...connectedNodes, ...isolatedNodes, ...deletedTableNodes];

  // Preserve non-table nodes (notes)
  const noteNodes: Node[] = ast.notes?.map((noteDsl, index) => {
    const existing = existingNodes.find(
      (n) => n.type === 'note' && (n.data as unknown as NoteNodeData).title === noteDsl.title
    );
    const id = existing?.id ?? `note-${noteDsl.title}`;
    
    let computedPosition = { x: index * 300, y: -250 };
    if (nodesData?.[id]) {
      computedPosition = { x: nodesData[id].x, y: nodesData[id].y };
    }

    let noteReviewState: ReviewState = 'created';
    if (publishedAst) {
      const pubNote = publishedAst.notes?.find((n) => n.title === noteDsl.title);
      if (!pubNote) {
        noteReviewState = 'created';
      } else if (pubNote.content !== noteDsl.content || (pubNote.color ?? null) !== (noteDsl.color ?? null)) {
        noteReviewState = 'modified';
      } else {
        noteReviewState = 'unchanged';
      }
    }

    // Add or update to Note store
    const store = useNoteStore.getState();
    const existingStoreNote = store.notes[id];
    
    if (!existingStoreNote) {
      store.addNote({
        id,
        title: noteDsl.title,
        color: noteDsl.color,
        content: noteDsl.content,
        reviewState: noteReviewState,
        position: existing?.position ?? computedPosition,
        width: 250,
        height: 200,
      });
    } else {
      const updates: { content?: string; color?: string | undefined; reviewState?: ReviewState } = {};
      if (existingStoreNote.content !== noteDsl.content) updates.content = noteDsl.content;
      if (existingStoreNote.color !== noteDsl.color) updates.color = noteDsl.color;
      if (existingStoreNote.reviewState !== noteReviewState) updates.reviewState = noteReviewState;
      
      if (Object.keys(updates).length > 0) {
        store.updateNote(id, updates);
      }
    }

    return {
      id,
      type: 'note',
      position: existing?.position ?? computedPosition,
      data: {
        noteId: id,
        title: noteDsl.title,
        color: noteDsl.color,
        content: noteDsl.content,
        reviewState: noteReviewState,
        width: 250,
        height: 200,
      },
      ...(existing?.selected ? { selected: true } : {}),
    };
  }) || [];

  const enumNodes: Node[] = (ast.enums ?? []).map((enumDsl, index) => {
    const id = `enum-${enumDsl.name}`;
    const existing = existingNodes.find(
      (n) => n.type === 'enum' && (n.data as unknown as EnumNodeData).name === enumDsl.name,
    );
    let computedPosition = { x: index * 260 + 80, y: -240 };
    if (nodesData?.[id]) {
      computedPosition = { x: nodesData[id].x, y: nodesData[id].y };
    }
    const data: EnumNodeData = {
      enumId: id,
      name: enumDsl.name,
      values: enumDsl.values,
    };
    return {
      id,
      type: 'enum',
      position: existing?.position ?? computedPosition,
      data,
      style: { width: 210 },
      ...(existing?.selected ? { selected: true } : {}),
    };
  });

  const allNodes = [...nodes, ...noteNodes, ...enumNodes];

  const edges: Edge[] = [];
  const currentRefKeys = new Set<string>();

  const pushRefEdge = (ref: DslRef, reviewState: ReviewState) => {
    const sourceNode = nodes.find((n) => (n.data as unknown as TableNodeData).name === ref.fromTable);
    const targetNode = nodes.find((n) => (n.data as unknown as TableNodeData).name === ref.toTable);
    if (!sourceNode || !targetNode) return;

    const sourceData = sourceNode.data as unknown as TableNodeData;
    const targetData = targetNode.data as unknown as TableNodeData;

    const sourceCol = sourceData.columns.find((c) => c.name === ref.fromColumn);
    const targetCol = targetData.columns.find((c) => c.name === ref.toColumn);
    if (!sourceCol || !targetCol) return;

    const relType =
      ref.type === '>' ? 'MANY_TO_ONE' :
      ref.type === '<' ? 'ONE_TO_MANY' :
      ref.type === '<>' ? 'MANY_TO_MANY' : 'ONE_TO_ONE';

    const edgeId = `rel-${sourceNode.id}-${targetNode.id}-${sourceCol.id}-${targetCol.id}`;

    const edgeData: RelationshipEdgeData = {
      relationshipId: edgeId,
      relationshipType: relType,
      sourceColumnId: sourceCol.id,
      targetColumnId: targetCol.id,
      leftOptional: ref.leftOptional ?? false,
      rightOptional: ref.rightOptional ?? false,
      ...(ref.onDelete ? { onDelete: ref.onDelete } : {}),
      ...(ref.onUpdate ? { onUpdate: ref.onUpdate } : {}),
      reviewState,
    };

    edges.push({
      id: edgeId,
      type: 'relationship',
      source: sourceNode.id,
      target: targetNode.id,
      sourceHandle: `col-${sourceCol.id}-source`,
      targetHandle: `col-${targetCol.id}-target`,
      data: edgeData,
    });
  };

  for (const ref of ast.refs) {
    currentRefKeys.add(`${ref.fromTable}.${ref.fromColumn}->${ref.toTable}.${ref.toColumn}`);
    let reviewState: ReviewState = 'created';
    if (publishedAst) {
      const pubRef = publishedAst.refs?.find(
        (r) =>
          r.fromTable === ref.fromTable &&
          r.fromColumn === ref.fromColumn &&
          r.toTable === ref.toTable &&
          r.toColumn === ref.toColumn,
      );
      if (!pubRef) {
        reviewState = 'created';
      } else if (isRefModified(ref, pubRef)) {
        reviewState = 'modified';
      } else {
        reviewState = 'unchanged';
      }
    }
    pushRefEdge(ref, reviewState);
  }

  if (publishedAst) {
    for (const pubRef of publishedAst.refs ?? []) {
      const key = `${pubRef.fromTable}.${pubRef.fromColumn}->${pubRef.toTable}.${pubRef.toColumn}`;
      if (!currentRefKeys.has(key)) {
        pushRefEdge(pubRef, 'deleted');
      }
    }
  }

  return { nodes: allNodes, edges };
}
