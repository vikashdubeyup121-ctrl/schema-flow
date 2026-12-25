import { Parser, ParseResult, SchemaDocument, Diagnostic } from '../parser/ast';
import { parseDsl } from '../../diagram/parser/dslParser';

export class DbmlParser implements Parser {
  parse(input: string): ParseResult {
    const ast = parseDsl(input);

    const schema: SchemaDocument = {
      tables: ast.tables.map((t) => ({
        name: t.name,
        description: t.note ?? null,
        columns: t.columns.map((c) => ({
          name: c.name,
          datatype: c.dataType,
          nullable: !c.primaryKey && !c.notNull,
          primaryKey: c.primaryKey,
          uniqueKey: c.unique,
          defaultValue: c.defaultValue,
          note: c.note ?? null,
        })),
      })),
      relationships: ast.refs.map((r) => ({
        sourceTable: r.fromTable,
        sourceColumn: r.fromColumn,
        targetTable: r.toTable,
        targetColumn: r.toColumn,
        relationshipType:
          r.type === '>'
            ? 'MANY_TO_ONE'
            : r.type === '<'
            ? 'ONE_TO_MANY'
            : r.type === '<>'
            ? 'MANY_TO_MANY'
            : 'ONE_TO_ONE',
      })),
      notes: ast.notes.map((n) => ({
        title: n.title,
        markdown: n.content,
      })),
    };

    const diagnostics: Diagnostic[] = (ast.diagnostics || []).map((d) => ({
      severity: d.severity,
      message: d.message,
      line: d.line,
      column: d.column,
    }));

    if (schema.tables.length === 0) {
      diagnostics.push({ severity: 'WARNING', message: 'No tables found in DBML', line: 1, column: 1 });
    }

    return { schema, diagnostics };
  }
}
