import type { ReviewState, RelationshipType } from './Canvas';

export type ColumnDataType =
  | 'INT'
  | 'INTEGER'
  | 'BIGINT'
  | 'SMALLINT'
  | 'DECIMAL'
  | 'FLOAT'
  | 'DOUBLE'
  | 'VARCHAR'
  | 'TEXT'
  | 'CHAR'
  | 'BOOLEAN'
  | 'DATE'
  | 'TIMESTAMP'
  | 'TIMESTAMPTZ'
  | 'UUID'
  | 'JSON'
  | 'JSONB'
  | 'BYTEA'
  | 'SERIAL'
  | 'BIGSERIAL'
  | (string & {});

export interface TableRecordPreview {
  columns: string[];
  rows: string[][];
  isExample?: boolean;
}

export interface EnumValueItem {
  name: string;
  note?: string | null;
}

export interface CanvasColumn {
  id: string;
  name: string;
  dataType: ColumnDataType;
  nullable: boolean;
  primaryKey: boolean;
  foreignKey: boolean;
  unique: boolean;
  defaultValue: string | null;
  note: string | null;
  enumName?: string | null;
  enumValues?: EnumValueItem[];
  reviewState: ReviewState;
  position: number;
}

export interface TableNodeData extends Record<string, unknown> {
  tableId: string;
  name: string;
  color: string;
  collapsed: boolean;
  reviewState: ReviewState;
  columns: CanvasColumn[];
  records?: TableRecordPreview[];
  note?: string | null;
}

export interface EnumNodeData extends Record<string, unknown> {
  enumId: string;
  name: string;
  values: EnumValueItem[];
}

export interface NoteNodeData extends Record<string, unknown> {
  noteId: string;
  title: string;
  color?: string | undefined;
  content: string;
  reviewState: ReviewState;
  width: number;
  height: number;
}

export interface RelationshipEdgeData extends Record<string, unknown> {
  relationshipId: string;
  relationshipType: RelationshipType;
  sourceColumnId: string;
  targetColumnId: string;
  leftOptional?: boolean;
  rightOptional?: boolean;
  onDelete?: string;
  onUpdate?: string;
  reviewState: ReviewState;
}
