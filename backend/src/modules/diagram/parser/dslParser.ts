import type {
  DslAst,
  DslTable,
  DslColumn,
  DslRef,
  RefType,
  DslNote,
  DslEnum,
  DslTableGroup,
  DslRecordsBlock,
  DslProject,
  DslDiagnostic,
  DslIndex,
  DslCheck,
} from './DslAst';

// ─── Helpers ───────────────────────────────────────────────────────────────────

const IDENT_PART = '(?:"([^"]+)"|([a-zA-Z0-9_$-]+))';
const REF_OP_PATTERN = '(\\??(?:<>|[><-])\\??)';

function unquote(val: string): string {
  const trimmed = val.trim();
  if (trimmed.length >= 6 && trimmed.startsWith("'''") && trimmed.endsWith("'''")) {
    return trimmed.slice(3, -3).trim();
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Strips /* ... *\/ block comments while keeping newlines intact for line numbers.
 * Leaves comments inside quotes alone.
 */
function stripBlockComments(input: string): string {
  let out = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  while (i < input.length) {
    const ch = input[i];
    const next = input[i + 1];

    if (!inDouble && !inBacktick && ch === "'" && input[i - 1] !== '\\') {
      inSingle = !inSingle;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && !inBacktick && ch === '"' && input[i - 1] !== '\\') {
      inDouble = !inDouble;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`' && input[i - 1] !== '\\') {
      inBacktick = !inBacktick;
      out += ch;
      i++;
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick && ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) {
        if (input[i] === '\n') out += '\n';
        i++;
      }
      i += 2; // skip */
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * Strips trailing // line comments outside of quoted strings and backticks.
 */
function stripInlineComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (!inDouble && !inBacktick && ch === "'" && line[i - 1] !== '\\') {
      inSingle = !inSingle;
    } else if (!inSingle && !inBacktick && ch === '"' && line[i - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble && ch === '`' && line[i - 1] !== '\\') {
      inBacktick = !inBacktick;
    } else if (!inSingle && !inDouble && !inBacktick && ch === '/' && next === '/') {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Splits a string on top-level commas, respecting quotes, backticks, and parens.
 */
function splitTopLevelCommas(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let parenDepth = 0;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inDouble && !inBacktick && ch === "'" && raw[i - 1] !== '\\') {
      inSingle = !inSingle;
    } else if (!inSingle && !inBacktick && ch === '"' && raw[i - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble && ch === '`' && raw[i - 1] !== '\\') {
      inBacktick = !inBacktick;
    } else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === ',' && parenDepth === 0) {
        parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseQualifiedName(raw: string): { schema?: string; name: string } {
  const cleaned = raw.trim();
  const dotParts: string[] = [];
  let cur = '';
  let inDouble = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (ch === '.' && !inDouble) {
      dotParts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur) dotParts.push(cur);

  if (dotParts.length >= 2) {
    return { schema: dotParts[dotParts.length - 2], name: dotParts[dotParts.length - 1] };
  }
  return { name: dotParts[0] || cleaned };
}

function parseRefOperator(rawOp: string): { type: RefType; leftOptional: boolean; rightOptional: boolean; rawType: string } {
  const trimmed = rawOp.trim();
  const leftOptional = trimmed.startsWith('?');
  const rightOptional = trimmed.endsWith('?') && trimmed.length > 1;
  const core = trimmed.replace(/\?/g, '') as RefType;
  const type: RefType = core === '<>' || core === '>' || core === '<' || core === '-' ? core : '>';
  return { type, leftOptional, rightOptional, rawType: trimmed };
}

function expandSingleLineBlocks(lines: string[]): { text: string; lineNum: number }[] {
  const result: { text: string; lineNum: number }[] = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx] ?? '';
    const lineNum = idx + 1;
    const stripped = stripInlineComment(raw).trim();

    if (!stripped || stripped.startsWith('//')) {
      result.push({ text: raw, lineNum });
      continue;
    }

    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    let openBrace = -1;
    let closeBrace = -1;

    for (let i = 0; i < stripped.length; i++) {
      const ch = stripped[i];
      if (!inDouble && !inBacktick && ch === "'" && stripped[i - 1] !== '\\') inSingle = !inSingle;
      else if (!inSingle && !inBacktick && ch === '"' && stripped[i - 1] !== '\\') inDouble = !inDouble;
      else if (!inSingle && !inDouble && ch === '`' && stripped[i - 1] !== '\\') inBacktick = !inBacktick;
      else if (!inSingle && !inDouble && !inBacktick) {
        if (ch === '{' && openBrace === -1) openBrace = i;
        else if (ch === '}' && i === stripped.length - 1) closeBrace = i;
      }
    }

    if (openBrace !== -1 && closeBrace > openBrace) {
      const head = stripped.slice(0, openBrace + 1);
      const inner = stripped.slice(openBrace + 1, closeBrace).trim();
      result.push({ text: head, lineNum });
      if (inner) result.push({ text: inner, lineNum });
      result.push({ text: '}', lineNum });
    } else if (openBrace !== -1 && openBrace < stripped.length - 1) {
      const head = stripped.slice(0, openBrace + 1);
      const trailing = stripped.slice(openBrace + 1).trim();
      result.push({ text: head, lineNum });
      if (trailing) result.push({ text: trailing, lineNum });
    } else if (closeBrace !== -1 && closeBrace > 0) {
      const leading = stripped.slice(0, closeBrace).trim();
      if (leading) result.push({ text: leading, lineNum });
      result.push({ text: '}', lineNum });
    } else {
      result.push({ text: raw, lineNum });
    }
  }

  return result;
}

function parseSettingsObject(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of splitTopLevelCommas(raw)) {
    if (!part) continue;
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) {
      result[part.toLowerCase().trim()] = 'true';
    } else {
      const key = part.slice(0, colonIdx).trim().toLowerCase();
      const val = part.slice(colonIdx + 1).trim();
      result[key] = unquote(val);
    }
  }
  return result;
}

// ─── Column constraint parser ──────────────────────────────────────────────────

function parseConstraintBlock(raw: string): Partial<DslColumn> {
  const result: Partial<DslColumn> = {};
  const parts = splitTopLevelCommas(raw);

  for (const part of parts) {
    if (!part) continue;
    const lowerPart = part.toLowerCase();

    if (lowerPart === 'pk' || lowerPart === 'primary key') {
      result.primaryKey = true;
      result.notNull = true;
    } else if (lowerPart === 'not null') {
      result.notNull = true;
    } else if (lowerPart === 'null') {
      result.notNull = false;
    } else if (lowerPart === 'unique') {
      result.unique = true;
    } else if (lowerPart === 'increment') {
      result.increment = true;
    } else if (lowerPart.startsWith('default:')) {
      result.defaultValue = unquote(part.substring(8).trim());
    } else if (lowerPart.startsWith('note:')) {
      result.note = unquote(part.substring(5).trim());
    } else if (lowerPart.startsWith('ref:')) {
      const refPart = part.substring(4).trim();

      const shortRe = new RegExp(`^${REF_OP_PATTERN}\\s*([^\\s,\\]]+)`);
      const shortMatch = shortRe.exec(refPart);
      if (shortMatch) {
        const opInfo = parseRefOperator(shortMatch[1]);
        const target = shortMatch[2].replace(/"/g, '');
        const segs = target.split('.');
        if (segs.length >= 2) {
          const toCol = segs[segs.length - 1];
          const toTbl = segs[segs.length - 2];
          result.refType = opInfo.type;
          result.refLeftOptional = opInfo.leftOptional;
          result.refRightOptional = opInfo.rightOptional;
          result.refRawType = opInfo.rawType;
          result.refTarget = `${toTbl}.${toCol}`;
          continue;
        }
      }

      const fullRe = new RegExp(`^([^\\s<>?-]+)\\s*${REF_OP_PATTERN}\\s*([^\\s,\\]]+)`);
      const fullMatch = fullRe.exec(refPart);
      if (fullMatch) {
        const fromSegs = fullMatch[1].replace(/"/g, '').split('.');
        const toSegs = fullMatch[3].replace(/"/g, '').split('.');
        const opInfo = parseRefOperator(fullMatch[2]);
        if (fromSegs.length >= 2 && toSegs.length >= 2) {
          result.inlineFullRef = {
            fromTable: fromSegs[fromSegs.length - 2],
            fromColumn: fromSegs[fromSegs.length - 1],
            toTable: toSegs[toSegs.length - 2],
            toColumn: toSegs[toSegs.length - 1],
            type: opInfo.type,
            leftOptional: opInfo.leftOptional,
            rightOptional: opInfo.rightOptional,
            rawType: opInfo.rawType,
          };
        }
      }
    }
  }

  return result;
}

// ─── Column line parser ────────────────────────────────────────────────────────

function parseColumnLine(rawLine: string): DslColumn | null {
  const line = stripInlineComment(rawLine).trim();
  if (!line) return null;

  // Match optional double-quoted column name
  const nameMatch = /^(?:"([^"]+)"|([a-zA-Z0-9_$-]+))\s+([\s\S]+)$/.exec(line);
  if (!nameMatch) return null;

  const name = nameMatch[1] || nameMatch[2] || '';
  if (!name) return null;

  let rest = nameMatch[3].trim();
  let constraintRaw = '';

  // Extract trailing [...] block (handling nested brackets inside quotes or array types like text[])
  const lastClose = rest.lastIndexOf(']');
  if (lastClose === rest.length - 1) {
    let bracketDepth = 0;
    let inSingle = false;
    let inDouble = false;
    let openIdx = -1;
    for (let i = rest.length - 1; i >= 0; i--) {
      const ch = rest[i];
      if (!inDouble && ch === "'" && rest[i - 1] !== '\\') inSingle = !inSingle;
      else if (!inSingle && ch === '"' && rest[i - 1] !== '\\') inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === ']') bracketDepth++;
        else if (ch === '[') {
          bracketDepth--;
          if (bracketDepth === 0) {
            openIdx = i;
            break;
          }
        }
      }
    }

    // Only treat [...] as column settings if it isn't immediately attached to the datatype as an array suffix `text[]`
    if (openIdx > 0 && rest.slice(openIdx, lastClose + 1) !== '[]') {
      constraintRaw = rest.slice(openIdx + 1, lastClose);
      rest = rest.slice(0, openIdx).trim();
    }
  }

  const dataType = unquote(rest).toUpperCase();
  if (!dataType) return null;

  const constraints = constraintRaw ? parseConstraintBlock(constraintRaw) : {};

  return {
    name,
    dataType,
    primaryKey: constraints.primaryKey ?? false,
    notNull: constraints.notNull ?? false,
    unique: constraints.unique ?? false,
    increment: constraints.increment ?? false,
    defaultValue: constraints.defaultValue ?? null,
    refTarget: constraints.refTarget ?? null,
    refType: constraints.refType ?? null,
    refLeftOptional: constraints.refLeftOptional ?? false,
    refRightOptional: constraints.refRightOptional ?? false,
    refRawType: constraints.refRawType ?? null,
    inlineFullRef: constraints.inlineFullRef ?? null,
    note: constraints.note ?? null,
  };
}

// ─── Ref statement parser ──────────────────────────────────────────────────────

function parseEndpoint(endpoint: string): { table: string; columns: string[] } | null {
  const cleaned = endpoint.trim();
  // Composite: schema.table.(col1, col2) or table.(col1, col2)
  const compMatch = /^(.+?)\.\(([^)]+)\)$/.exec(cleaned);
  if (compMatch) {
    const tbl = parseQualifiedName(compMatch[1]).name;
    const cols = compMatch[2].split(',').map((c) => unquote(c)).filter(Boolean);
    return tbl && cols.length ? { table: tbl, columns: cols } : null;
  }

  // Simple: schema.table.col or table.col
  const parts: string[] = [];
  let cur = '';
  let inDouble = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (ch === '.' && !inDouble) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur) parts.push(cur);

  if (parts.length < 2) return null;
  return {
    table: parts[parts.length - 2],
    columns: [parts[parts.length - 1]],
  };
}

function parseRefStatement(rawLine: string): DslRef[] | null {
  const line = stripInlineComment(rawLine).trim();
  const headerMatch = /^[Rr]ef(?:\s+([a-zA-Z0-9_"$-]+))?\s*:\s*([\s\S]+)$/.exec(line);
  if (!headerMatch) return null;

  const refName = headerMatch[1] ? unquote(headerMatch[1]) : undefined;
  let body = headerMatch[2].trim();

  // Extract optional trailing settings [...]
  let settings: Record<string, string> = {};
  const settingsMatch = /\s*\[([^\]]*)\]\s*$/.exec(body);
  if (settingsMatch) {
    settings = parseSettingsObject(settingsMatch[1]);
    body = body.slice(0, settingsMatch.index).trim();
  }

  // Split around operator (supports ?, >, <, -, <> in any DBML optional combination)
  const opRe = new RegExp(`^(.+?)\\s*${REF_OP_PATTERN}\\s*(.+)$`);
  const opMatch = opRe.exec(body);
  if (!opMatch) return null;

  const left = parseEndpoint(opMatch[1]);
  const opInfo = parseRefOperator(opMatch[2]);
  const right = parseEndpoint(opMatch[3]);

  if (!left || !right) return null;

  const isOptionalFlag = settings['optional'] === 'true';
  const leftOptional = opInfo.leftOptional || isOptionalFlag;
  const rightOptional = opInfo.rightOptional || isOptionalFlag;

  const refs: DslRef[] = [];
  const pairCount = Math.max(left.columns.length, right.columns.length);
  for (let i = 0; i < pairCount; i++) {
    const fromColumn = left.columns[i] || left.columns[0];
    const toColumn = right.columns[i] || right.columns[0];
    refs.push({
      name: refName,
      fromTable: left.table,
      fromColumn,
      toTable: right.table,
      toColumn,
      type: opInfo.type,
      leftOptional,
      rightOptional,
      rawType: opInfo.rawType,
      onDelete: settings['delete'],
      onUpdate: settings['update'],
      color: settings['color'],
    });
  }

  return refs;
}

// ─── Index / Check / Records parsers ───────────────────────────────────────────

function parseIndexLine(rawLine: string): DslIndex | null {
  const line = stripInlineComment(rawLine).trim();
  if (!line) return null;

  let rest = line;
  let settings: Record<string, string> = {};
  const settingsMatch = /\s*\[([^\]]*)\]\s*$/.exec(rest);
  if (settingsMatch) {
    settings = parseSettingsObject(settingsMatch[1]);
    rest = rest.slice(0, settingsMatch.index).trim();
  }

  const columns = rest.startsWith('(') && rest.endsWith(')')
    ? splitTopLevelCommas(rest.slice(1, -1)).map(unquote)
    : [unquote(rest)];

  if (!columns.length || !columns[0]) return null;

  return {
    columns,
    unique: settings['unique'] === 'true',
    pk: settings['pk'] === 'true' || settings['primary key'] === 'true',
    name: settings['name'],
    type: settings['type'],
    note: settings['note'],
  };
}

function parseCheckLine(rawLine: string): DslCheck | null {
  const line = stripInlineComment(rawLine).trim();
  if (!line) return null;

  let rest = line;
  let settings: Record<string, string> = {};
  const settingsMatch = /\s*\[([^\]]*)\]\s*$/.exec(rest);
  if (settingsMatch) {
    settings = parseSettingsObject(settingsMatch[1]);
    rest = rest.slice(0, settingsMatch.index).trim();
  }

  return {
    expression: unquote(rest),
    name: settings['name'],
  };
}

// ─── Main forgiving parser ─────────────────────────────────────────────────────

type ActiveBlock =
  | { kind: 'table'; table: DslTable; subBlock: null | 'indexes' | 'checks'; inMultilineNote: boolean; noteBuffer: string[] }
  | { kind: 'enum'; enumObj: DslEnum }
  | { kind: 'group'; group: DslTableGroup; inMultilineNote: boolean; noteBuffer: string[] }
  | { kind: 'project'; project: DslProject; inMultilineNote: boolean; noteBuffer: string[] }
  | { kind: 'records'; records: DslRecordsBlock }
  | { kind: 'note'; note: DslNote; rawLines: string[] }
  | { kind: 'skip'; label: string; braceDepth: number };

export function parseDsl(dsl: string): DslAst {
  const tables: DslTable[] = [];
  const refs: DslRef[] = [];
  const notes: DslNote[] = [];
  const enums: DslEnum[] = [];
  const groups: DslTableGroup[] = [];
  const records: DslRecordsBlock[] = [];
  const diagnostics: DslDiagnostic[] = [];
  const aliasMap = new Map<string, string>();
  let project: DslProject | null = null;

  const cleaned = stripBlockComments(dsl || '');
  const rawLines = cleaned.split('\n');
  const lines = expandSingleLineBlocks(rawLines);

  let active: ActiveBlock | null = null;

  const flushActive = (isEof = false, lineNum = rawLines.length) => {
    if (!active) return;
    if (isEof && active.kind !== 'skip') {
      diagnostics.push({
        severity: 'WARNING',
        message: `Unclosed ${active.kind} block at end of file — rendered with best effort.`,
        line: lineNum,
        column: 1,
      });
    }

    switch (active.kind) {
      case 'table':
        if (active.inMultilineNote) {
          active.table.note = active.noteBuffer.join('\n').trim();
        }
        tables.push(active.table);
        break;
      case 'enum':
        enums.push(active.enumObj);
        break;
      case 'group':
        if (active.inMultilineNote) {
          active.group.note = active.noteBuffer.join('\n').trim();
        }
        groups.push(active.group);
        break;
      case 'project':
        if (active.inMultilineNote) {
          active.project.note = active.noteBuffer.join('\n').trim();
        }
        project = active.project;
        break;
      case 'records':
        records.push(active.records);
        break;
      case 'note': {
        const joined = active.rawLines.join('\n').trim();
        active.note.content = unquote(joined);
        notes.push(active.note);
        break;
      }
      case 'skip':
        break;
    }
    active = null;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const rawLine = lines[idx].text;
    const lineNum = lines[idx].lineNum;
    const trimmed = rawLine.trim();
    const noComment = stripInlineComment(rawLine).trim();

    // Handle active block contents first
    if (active) {
      // Multi-line Note: ''' ... ''' handling inside table / group / project
      if ((active.kind === 'table' || active.kind === 'group' || active.kind === 'project') && active.inMultilineNote) {
        const endIdx = rawLine.indexOf("'''");
        if (endIdx !== -1) {
          active.noteBuffer.push(rawLine.slice(0, endIdx));
          const text = active.noteBuffer.join('\n').trim();
          if (active.kind === 'table') active.table.note = text;
          else if (active.kind === 'group') active.group.note = text;
          else if (active.kind === 'project') active.project.note = text;
          active.inMultilineNote = false;
          active.noteBuffer = [];
        } else {
          active.noteBuffer.push(rawLine);
        }
        continue;
      }

      if (active.kind === 'skip') {
        for (const ch of noComment) {
          if (ch === '{') active.braceDepth++;
          else if (ch === '}') active.braceDepth--;
        }
        if (active.braceDepth <= 0) active = null;
        continue;
      }

      if (active.kind === 'note') {
        if (trimmed === '}') {
          flushActive(false, lineNum);
        } else {
          active.rawLines.push(rawLine);
        }
        continue;
      }

      // Closing brace for sub-blocks or top-level block
      if (noComment === '}') {
        if (active.kind === 'table' && active.subBlock) {
          active.subBlock = null;
          continue;
        }
        flushActive(false, lineNum);
        continue;
      }

      // Comments inside tables support legacy @color: annotation
      if (trimmed.startsWith('//')) {
        if (active.kind === 'table') {
          const colorMatch = /@color:\s*(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)/.exec(trimmed);
          if (colorMatch?.[1]) {
            active.table.color = colorMatch[1];
          }
        }
        continue;
      }

      if (!noComment) continue;

      if (active.kind === 'table') {
        // Sub-blocks inside Table
        if (!active.subBlock && /^indexes\s*\{$/i.test(noComment)) {
          active.subBlock = 'indexes';
          continue;
        }
        if (!active.subBlock && /^checks\s*\{$/i.test(noComment)) {
          active.subBlock = 'checks';
          continue;
        }

        if (active.subBlock === 'indexes') {
          const parsedIdx = parseIndexLine(noComment);
          if (parsedIdx) {
            active.table.indexes = active.table.indexes || [];
            active.table.indexes.push(parsedIdx);
          }
          continue;
        }
        if (active.subBlock === 'checks') {
          const parsedChk = parseCheckLine(noComment);
          if (parsedChk) {
            active.table.checks = active.table.checks || [];
            active.table.checks.push(parsedChk);
          }
          continue;
        }

        // Table-level Note: ...
        const noteMatch = /^note\s*:\s*([\s\S]*)$/i.exec(noComment);
        if (noteMatch) {
          const val = noteMatch[1].trim();
          if (val.startsWith("'''") && (!val.endsWith("'''") || val.length === 3)) {
            active.inMultilineNote = true;
            active.noteBuffer = [val.slice(3)];
          } else {
            active.table.note = unquote(val);
          }
          continue;
        }

        // Skip TablePartial injection (~partial_name) gracefully
        if (noComment.startsWith('~')) {
          diagnostics.push({
            severity: 'INFO',
            message: `TablePartial injection "${noComment}" is currently ignored.`,
            line: lineNum,
            column: 1,
          });
          continue;
        }

        const column = parseColumnLine(noComment);
        if (column) {
          active.table.columns.push(column);
        } else {
          diagnostics.push({
            severity: 'WARNING',
            message: `Skipped unrecognized line inside table "${active.table.name}": ${noComment}`,
            line: lineNum,
            column: 1,
          });
        }
        continue;
      }

      if (active.kind === 'enum') {
        const enumValMatch = /^(?:"([^"]+)"|([a-zA-Z0-9_$-]+))(?:\s*\[([^\]]*)\])?/.exec(noComment);
        if (enumValMatch) {
          const name = enumValMatch[1] || enumValMatch[2];
          const settings = enumValMatch[3] ? parseSettingsObject(enumValMatch[3]) : {};
          active.enumObj.values.push({ name, note: settings['note'] || null });
        }
        continue;
      }

      if (active.kind === 'group') {
        const noteMatch = /^note\s*:\s*([\s\S]*)$/i.exec(noComment);
        if (noteMatch) {
          const val = noteMatch[1].trim();
          if (val.startsWith("'''") && (!val.endsWith("'''") || val.length === 3)) {
            active.inMultilineNote = true;
            active.noteBuffer = [val.slice(3)];
          } else {
            active.group.note = unquote(val);
          }
          continue;
        }
        active.group.tables.push(parseQualifiedName(noComment).name);
        continue;
      }

      if (active.kind === 'project') {
        const noteMatch = /^note\s*:\s*([\s\S]*)$/i.exec(noComment);
        if (noteMatch) {
          const val = noteMatch[1].trim();
          if (val.startsWith("'''") && (!val.endsWith("'''") || val.length === 3)) {
            active.inMultilineNote = true;
            active.noteBuffer = [val.slice(3)];
          } else {
            active.project.note = unquote(val);
          }
          continue;
        }
        const dbTypeMatch = /^database_type\s*:\s*(.+)$/i.exec(noComment);
        if (dbTypeMatch) {
          active.project.databaseType = unquote(dbTypeMatch[1]);
        }
        continue;
      }

      if (active.kind === 'records') {
        active.records.rows.push(splitTopLevelCommas(noComment).map(unquote));
        continue;
      }
    }

    // ── Top-level statements ───────────────────────────────────────────────────
    if (!noComment || trimmed.startsWith('//')) continue;

    // Table [schema.]name [as alias] [settings] {
    const tableMatch = /^[Tt]able\s+("[^"]+"(?:\."[^"]+")?|[a-zA-Z0-9_.-]+)(?:\s+as\s+([a-zA-Z0-9_"]+))?(?:\s*\[([^\]]*)\])?\s*\{/.exec(noComment);
    if (tableMatch) {
      const { schema, name } = parseQualifiedName(tableMatch[1]);
      const alias = tableMatch[2] ? unquote(tableMatch[2]) : undefined;
      const settings = tableMatch[3] ? parseSettingsObject(tableMatch[3]) : {};
      if (alias) aliasMap.set(alias, name);

      active = {
        kind: 'table',
        subBlock: null,
        inMultilineNote: false,
        noteBuffer: [],
        table: {
          name,
          schema,
          alias,
          columns: [],
          color: settings['headercolor'] || settings['color'],
          note: settings['note'] || null,
        },
      };
      continue;
    }

    // Enum [schema.]name {
    const enumMatch = /^[Ee]num\s+("[^"]+"(?:\."[^"]+")?|[a-zA-Z0-9_.-]+)\s*\{/.exec(noComment);
    if (enumMatch) {
      const { schema, name } = parseQualifiedName(enumMatch[1]);
      active = { kind: 'enum', enumObj: { name, schema, values: [] } };
      continue;
    }

    // TableGroup [name] [settings] {
    const groupMatch = /^[Tt]able[Gg]roup(?:\s+(?:"([^"]+)"|'([^']+)'|([a-zA-Z0-9_$-]+)))?(?:\s*\[([^\]]*)\])?\s*\{/.exec(noComment);
    if (groupMatch) {
      const name = groupMatch[1] || groupMatch[2] || groupMatch[3] || 'Group';
      const settings = groupMatch[4] ? parseSettingsObject(groupMatch[4]) : {};
      active = {
        kind: 'group',
        inMultilineNote: false,
        noteBuffer: [],
        group: {
          name,
          tables: [],
          color: settings['color'],
          note: settings['note'] || null,
        },
      };
      continue;
    }

    // Project [name] {
    const projectMatch = /^[Pp]roject(?:\s+(?:"([^"]+)"|'([^']+)'|([a-zA-Z0-9_$-]+)))?\s*\{/.exec(noComment);
    if (projectMatch) {
      const name = projectMatch[1] || projectMatch[2] || projectMatch[3] || 'Project';
      active = {
        kind: 'project',
        inMultilineNote: false,
        noteBuffer: [],
        project: { name },
      };
      continue;
    }

    // Records table(col1, col2) [example] {
    const recordsMatch = /^[Rr]ecords\s+("[^"]+"(?:\."[^"]+")?|[a-zA-Z0-9_.-]+)(?:\s*\(([^)]*)\))?(?:\s*\[([^\]]*)\])?\s*\{/.exec(noComment);
    if (recordsMatch) {
      const table = parseQualifiedName(recordsMatch[1]).name;
      const cols = recordsMatch[2] ? splitTopLevelCommas(recordsMatch[2]).map(unquote).filter(Boolean) : [];
      const settings = recordsMatch[3] ? parseSettingsObject(recordsMatch[3]) : {};
      active = {
        kind: 'records',
        records: {
          table,
          columns: cols,
          rows: [],
          isExample: settings['example'] === 'true',
        },
      };
      continue;
    }

    // Note "title" { ... }
    const noteBlockMatch = new RegExp(`^[Nn]ote\\s+(?:"([^"]+)"|'([^']+)'|([a-zA-Z0-9_$-]+))(?:\\s*\\[([^\\]]*)\\])?\\s*\\{`).exec(noComment);
    if (noteBlockMatch) {
      const title = noteBlockMatch[1] || noteBlockMatch[2] || noteBlockMatch[3] || 'Note';
      const settings = noteBlockMatch[4] ? parseSettingsObject(noteBlockMatch[4]) : {};
      active = {
        kind: 'note',
        note: { title, content: '', color: settings['color'] },
        rawLines: [],
      };
      continue;
    }

    // TablePartial name { ... } — skip safely per scope
    if (/^[Tt]able[Pp]artial\b/.test(noComment)) {
      const openCount = (noComment.match(/\{/g) || []).length;
      const closeCount = (noComment.match(/\}/g) || []).length;
      diagnostics.push({
        severity: 'INFO',
        message: 'TablePartial blocks are currently ignored.',
        line: lineNum,
        column: 1,
      });
      if (openCount > closeCount) {
        active = { kind: 'skip', label: 'TablePartial', braceDepth: openCount - closeCount };
      }
      continue;
    }

    // Ref [name]: a.col ?> b.col [settings]
    if (/^[Rr]ef\b/.test(noComment)) {
      const parsedRefs = parseRefStatement(rawLine);
      if (parsedRefs && parsedRefs.length > 0) {
        refs.push(...parsedRefs);
      } else {
        diagnostics.push({
          severity: 'WARNING',
          message: `Could not parse Ref statement: ${noComment}`,
          line: lineNum,
          column: 1,
        });
      }
      continue;
    }

    // Any other unrecognized top-level statement — forgive and warn
    diagnostics.push({
      severity: 'WARNING',
      message: `Ignored unrecognized statement: ${noComment}`,
      line: lineNum,
      column: 1,
    });
  }

  // Flush unclosed block at EOF (fault-tolerant)
  flushActive(true, rawLines.length);

  // Resolve table aliases in refs
  const resolveAlias = (name: string) => aliasMap.get(name) || name;
  for (const r of refs) {
    r.fromTable = resolveAlias(r.fromTable);
    r.toTable = resolveAlias(r.toTable);
  }

  // Extract inline refs from columns
  for (const table of tables) {
    for (const col of table.columns) {
      if (col.refTarget && col.refType) {
        const [rawToTable, toColumn] = col.refTarget.split('.');
        const toTable = resolveAlias(rawToTable);
        if (toTable && toColumn) {
          const alreadyExists = refs.some(
            (r) =>
              r.fromTable === table.name &&
              r.fromColumn === col.name &&
              r.toTable === toTable &&
              r.toColumn === toColumn
          );
          if (!alreadyExists) {
            refs.push({
              fromTable: table.name,
              fromColumn: col.name,
              toTable,
              toColumn,
              type: col.refType,
              leftOptional: col.refLeftOptional ?? false,
              rightOptional: col.refRightOptional ?? false,
              rawType: col.refRawType ?? col.refType,
            });
          }
        }
      }
      if (col.inlineFullRef) {
        const r = {
          ...col.inlineFullRef,
          fromTable: resolveAlias(col.inlineFullRef.fromTable),
          toTable: resolveAlias(col.inlineFullRef.toTable),
        };
        const alreadyExists = refs.some(
          (ex) =>
            ex.fromTable === r.fromTable &&
            ex.fromColumn === r.fromColumn &&
            ex.toTable === r.toTable &&
            ex.toColumn === r.toColumn
        );
        if (!alreadyExists) {
          refs.push(r);
        }
      }
    }
  }

  // Keep IDENT_PART/IDENT note unused check clean
  void IDENT_PART;

  return {
    tables,
    refs,
    notes,
    enums,
    groups,
    records,
    project,
    diagnostics,
  };
}
