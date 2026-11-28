import { DatabaseSync } from 'node:sqlite';

export function localD1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  class Statement {
    constructor(string, values=[]) { this.sql=string; this.values=values; }
    bind(...values) { return new Statement(this.sql, values); }
    run() {
      const statement=sql.prepare(this.sql);
      const results = statement.columns().length ? statement.all(...this.values) : null;
      const changes = results ? 0 : statement.run(...this.values).changes;
      return { results:results ?? [], meta:{changes} };
    }
    first() { return sql.prepare(this.sql).get(...this.values) ?? null; }
    all() { return { results:sql.prepare(this.sql).all(...this.values) }; }
  }
  const binding = {
    prepare(query) { return new Statement(query); },
    batch(statements) {
      sql.exec('BEGIN');
      try {
        const result=statements.map(statement=>statement.run());
        sql.exec('COMMIT'); return result;
      } catch(error) { sql.exec('ROLLBACK'); throw error; }
    }
  };
  return { sql,binding };
}
