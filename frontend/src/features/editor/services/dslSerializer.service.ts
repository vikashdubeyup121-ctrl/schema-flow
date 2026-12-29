import type { Node, Edge } from '@/lib/reactflow';
import type { TableNodeData, RelationshipEdgeData, NoteNodeData } from '@/features/canvas/types/CanvasNode';
import { useNoteStore } from '@/features/note/stores/note.store';

function serializeTable(data: TableNodeData): string {
  const lines: string[] = [`Table ${data.name} {`];

  if (data.color) {
    lines.push(`  // @color: ${data.color}`);
  }

  for (const col of data.columns) {
    if (col.reviewState === 'deleted') continue;
    const constraints: string[] = [];

    if (col.primaryKey) constraints.push('pk');
    else if (!col.nullable) constraints.push('not null');
    if (col.unique) constraints.push('unique');
    if (col.defaultValue) constraints.push(`default: \`${col.defaultValue}\``);
    if (col.note) constraints.push(`note: "${col.note}"`);
    if (col.foreignKey) constraints.push('// fk');

    const constraintStr = constraints.length > 0 ? ` [${constraints.join(', ')}]` : '';
    lines.push(`  ${col.name} ${col.dataType.toLowerCase()}${constraintStr}`);
  }

  lines.push('}');
  return lines.join('\n');
}

function serializeNote(data: NoteNodeData): string {
  const storeNote = useNoteStore.getState().notes[data.noteId];
  const content = storeNote?.content || data.content || '';
  const title = (data as any).title || 'Note';
  const color = (data as any).color;

  const lines: string[] = [`Note "${title}" {`];
  if (color) {
    lines.push(`  // @color: ${color}`);
  }
  
  if (content) {
    lines.push(`  '${content}'`);
  } else {
    lines.push(`  ''`);
  }
  
  lines.push('}');
  return lines.join('\n');
}

function relationshipTypeToRefSymbol(
  type: string,
  leftOptional?: boolean,
  rightOptional?: boolean,
): string {
  const core =
    type === 'ONE_TO_MANY'
      ? '<'
      : type === 'MANY_TO_ONE'
        ? '>'
        : type === 'MANY_TO_MANY'
          ? '<>'
          : '-';
  return `${leftOptional ? '?' : ''}${core}${rightOptional ? '?' : ''}`;
}

export function serializeToDsl(nodes: Node[], edges: Edge[]): string {
  const parts: string[] = [];

  const tableNodes = nodes.filter(
    (n) => n.type === 'table' && (n.data as unknown as TableNodeData).reviewState !== 'deleted',
  );
  for (const node of tableNodes) {
    const data = node.data as unknown as TableNodeData;
    parts.push(serializeTable(data));
  }

  const noteNodes = nodes.filter(
    (n) => n.type === 'note' && (n.data as unknown as NoteNodeData).reviewState !== 'deleted',
  );
  for (const node of noteNodes) {
    const data = node.data as unknown as NoteNodeData;
    parts.push(serializeNote(data));
  }

  const refLines: string[] = [];
  for (const edge of edges) {
    const data = edge.data as unknown as RelationshipEdgeData;
    if (!data || data.reviewState === 'deleted') continue;

    // Find source and target column names from the handle IDs
    // sourceHandle format: "col-<id>-source", targetHandle format: "col-<id>-target"
    const sourceColId = edge.sourceHandle?.replace('col-', '').replace('-source', '') ?? '';
    const targetColId = edge.targetHandle?.replace('col-', '').replace('-target', '') ?? '';

    // Find the source table and column
    const sourceNode = nodes.find((n) => n.id === edge.source);
    const targetNode = nodes.find((n) => n.id === edge.target);
    if (!sourceNode || !targetNode) continue;

    const sourceData = sourceNode.data as unknown as TableNodeData;
    const targetData = targetNode.data as unknown as TableNodeData;

    const sourceCol = sourceData.columns.find((c) => c.id === sourceColId);
    const targetCol = targetData.columns.find((c) => c.id === targetColId);

    const sourceColName = sourceCol?.name ?? sourceColId;
    const targetColName = targetCol?.name ?? targetColId;

    const symbol = relationshipTypeToRefSymbol(
      data.relationshipType,
      data.leftOptional,
      data.rightOptional,
    );
    refLines.push(`Ref: ${sourceData.name}.${sourceColName} ${symbol} ${targetData.name}.${targetColName}`);
  }

  if (refLines.length > 0) {
    parts.push(refLines.join('\n'));
  }

  return parts.join('\n\n');
}
