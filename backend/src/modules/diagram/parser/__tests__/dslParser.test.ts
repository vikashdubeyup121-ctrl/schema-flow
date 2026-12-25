import { describe, it, expect } from 'vitest';
import { parseDsl } from '../dslParser';

describe('Backend Forgiving DBML Parser', () => {
  it('parses user snippet with optional ?> and <? refs and Records blocks', () => {
    const sample = `
Table follows {
  following_user_id integer [not null]
  followed_user_id integer [not null]
  created_at timestamp
}
Table users {
  id integer [primary key]
  username varchar
}
Table posts {
  id integer [primary key]
  body text [note: 'Content of the post']
  user_id integer [not null]
}
Ref user_posts: posts.user_id ?> users.id
Ref: users.id <? follows.following_user_id
Ref: users.id <? follows.followed_user_id

Records users(id, username) {
  0, 'Alice'
  1, 'Bob'
}
`;
    const ast = parseDsl(sample);
    expect(ast.tables.map((t) => t.name)).toEqual(['follows', 'users', 'posts']);
    expect(ast.refs).toHaveLength(3);
    expect(ast.refs[0]).toMatchObject({
      name: 'user_posts',
      fromTable: 'posts',
      toTable: 'users',
      type: '>',
      leftOptional: true,
      rightOptional: false,
      rawType: '?>',
    });
    expect(ast.refs[1]).toMatchObject({
      type: '<',
      leftOptional: false,
      rightOptional: true,
      rawType: '<?',
    });
    expect(ast.records?.[0]?.rows).toHaveLength(2);
    expect(ast.diagnostics).toEqual([]);
  });

  it('supports Enum, TableGroup, Project, indexes, checks, headercolor, and skips TablePartial cleanly', () => {
    const dsl = `
/* Block comment */
Project food { database_type: 'PostgreSQL' }
TablePartial audit { created_at timestamp }
Enum status { open [note: 'Active']\n closed }
Table auth.orders as O [headercolor: #dc2626] {
  id uuid [pk, increment]
  amount decimal(10, 2) [default: 0]
  ~audit
  indexes { (id) [pk] }
  checks { \`amount >= 0\` [name: 'chk_amt'] }
  Note: 'Orders table'
}
TableGroup "Core" [color: #4f46e5] { orders }
Ref: O.id <> users.id [delete: cascade]
`;
    const ast = parseDsl(dsl);
    expect(ast.project?.name).toBe('food');
    expect(ast.enums?.[0]?.values).toHaveLength(2);
    expect(ast.tables[0]?.color).toBe('#dc2626');
    expect(ast.tables[0]?.indexes).toHaveLength(1);
    expect(ast.tables[0]?.checks).toHaveLength(1);
    expect(ast.groups?.[0]?.tables).toEqual(['orders']);
    expect(ast.refs[0]?.fromTable).toBe('orders');
    expect(ast.refs[0]?.type).toBe('<>');
  });

  it('is forgiving on invalid lines and unclosed tables', () => {
    const dsl = `
Table valid_tbl {
  id int [pk]
  invalid line here
}
Table unclosed_tbl {
  name varchar(50)
`;
    const ast = parseDsl(dsl);
    expect(ast.tables).toHaveLength(2);
    expect(ast.tables[0]?.columns.length).toBeGreaterThanOrEqual(1);
    expect(ast.tables[1]?.name).toBe('unclosed_tbl');
    expect(ast.diagnostics?.some((d) => d.severity === 'WARNING')).toBe(true);
  });
});
