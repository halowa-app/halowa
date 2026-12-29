// In-memory stand-in for `sdk/db`: column builders and the predicate helpers the backend uses.
const column = () => {
  const c = { pk: false, primaryKey() { c.pk = true; return c; }, notNull() { return c; }, default() { return c; } };
  return c;
};
export const boolean = column;
export const integer = column;
export const real = column;
export const text = column;
export function table(name, columns) {
  for (const [key, c] of Object.entries(columns)) c.key = key;
  return { __name: name, ...columns };
}
export const eq = (c, value) => row => row[c.key] === value;
export const lt = (c, value) => row => row[c.key] < value;
export const and = (...predicates) => row => predicates.every(p => p(row));
export const or = (...predicates) => row => predicates.some(p => p(row));
