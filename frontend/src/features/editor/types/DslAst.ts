export type RefType = '>' | '<' | '-' | '<>';

export interface DslDiagnostic {
  severity: 'error' | 'warning' | 'info';
  message: string;
  line: number;
  column: number;
}

export interface DslColumn {
  name: string;
  dataType: string;
  primaryKey: boolean;
  notNull: boolean;
  unique: boolean;
  increment?: boolean;
  defaultValue: string | null;
  refTarget: string | null;
  refType: RefType | null;
  refLeftOptional?: boolean;
  refRightOptional?: boolean;
  refRawType?: string | null;
  inlineFullRef?: DslRef | null;
  note?: string | null;
}

export interface DslIndex {
  columns: string[];
  unique?: boolean;
  pk?: boolean;
  name?: string;
  type?: string;
  note?: string;
}

export interface DslCheck {
  expression: string;
  name?: string;
}

export interface DslTable {
  name: string;
  schema?: string;
  alias?: string;
  note?: string | null;
  columns: DslColumn[];
  indexes?: DslIndex[];
  checks?: DslCheck[];
  color?: string;
}

export interface DslRef {
  name?: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  type: RefType;
  leftOptional?: boolean;
  rightOptional?: boolean;
  rawType?: string;
  onDelete?: string;
  onUpdate?: string;
  color?: string;
}

export interface DslNote {
  title: string;
  content: string;
  color?: string;
}

export interface DslEnumValue {
  name: string;
  note?: string | null;
}

export interface DslEnum {
  name: string;
  schema?: string;
  values: DslEnumValue[];
}

export interface DslTableGroup {
  name: string;
  tables: string[];
  color?: string;
  note?: string | null;
}

export interface DslRecordsBlock {
  table: string;
  columns: string[];
  rows: string[][];
  isExample?: boolean;
}

export interface DslProject {
  name: string;
  databaseType?: string;
  note?: string | null;
}

export interface DslAst {
  tables: DslTable[];
  refs: DslRef[];
  notes: DslNote[];
  enums?: DslEnum[];
  groups?: DslTableGroup[];
  records?: DslRecordsBlock[];
  project?: DslProject | null;
  diagnostics?: DslDiagnostic[];
}
