// In-memory stand-in for the Telegram Serverless `sdk` module, enough for contact and grant endpoints.
const tables = new Map();
const rowsOf = t => { if (!tables.has(t.__name)) tables.set(t.__name, []); return tables.get(t.__name); };
const primaryKey = t => Object.values(t).find(column => column?.pk);

export class EndpointError extends Error {
  constructor(message, options) { super(message); this.code = options?.code; }
}
export const api = {};
export function resetDb() { tables.clear(); }

export const db = {
  select() {
    return { from(t) {
      const query = { predicate: () => true,
        where(p) { query.predicate = p; return query; },
        get: async () => rowsOf(t).find(query.predicate),
        all: async () => rowsOf(t).filter(query.predicate) };
      return query;
    } };
  },
  insert(t) {
    return { values(values) {
      const query = { conflict: null,
        onConflictDoUpdate(options) { query.conflict = options; return query; },
        async run() {
          const key = primaryKey(t).key;
          const existing = rowsOf(t).find(row => row[key] === values[key]);
          if (existing && !query.conflict) throw new Error(`UNIQUE constraint failed: ${t.__name}.${key}`);
          if (existing) Object.assign(existing, query.conflict.set);
          else rowsOf(t).push({ ...values });
          return { rowsAffected: 1 };
        } };
      return query;
    } };
  },
  update(t) {
    return { set(values) { return { where(p) { return { async run() {
      const rows = rowsOf(t).filter(p);
      rows.forEach(row => Object.assign(row, values));
      return { rowsAffected: rows.length };
    } }; } }; } };
  },
  delete(t) {
    return { where(p) { return { async run() {
      const all = rowsOf(t);
      const kept = all.filter(row => !p(row));
      tables.set(t.__name, kept);
      return { rowsAffected: all.length - kept.length };
    } }; } };
  },
};
