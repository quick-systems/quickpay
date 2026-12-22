const OPERATORS = new Set(["equals", "not", "in", "notIn", "lt", "lte", "gt", "gte", "startsWith"]);

const comparable = (value) => (value instanceof Date ? value.getTime() : value);

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !(value instanceof Date) && !Array.isArray(value);

function matchesValue(current, condition) {
  if (!isPlainObject(condition) || !Object.keys(condition).every((key) => OPERATORS.has(key))) {
    if (condition === null) return current === null || current === undefined;
    if (current === null || current === undefined) return false;
    return comparable(current) === comparable(condition);
  }
  return Object.entries(condition).every(([op, operand]) => {
    const value = current ?? null;
    if (op === "equals") return matchesValue(value, operand);
    if (op === "not") {
      if (operand === null) return value !== null;
      if (isPlainObject(operand)) return value !== null && !matchesValue(value, operand);
      return value !== null && comparable(value) !== comparable(operand);
    }
    if (value === null) return false;
    if (op === "in") return operand.some((item) => comparable(item) === comparable(value));
    if (op === "notIn") return !operand.some((item) => comparable(item) === comparable(value));
    if (op === "lt") return comparable(value) < comparable(operand);
    if (op === "lte") return comparable(value) <= comparable(operand);
    if (op === "gt") return comparable(value) > comparable(operand);
    if (op === "gte") return comparable(value) >= comparable(operand);
    if (op === "startsWith") return typeof value === "string" && value.startsWith(operand);
    return false;
  });
}

export function memoryPrisma(seed = {}, relations = {}, defaults = {}) {
  const tables = Object.fromEntries(Object.entries(seed).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]));
  const calls = [];
  let sequence = 0;

  const related = (model, key, row) => {
    const [target, foreignKey] = relations[model]?.[key] ?? [];
    if (!target) return undefined;
    return (tables[target] ?? []).find((other) => other.id === row[foreignKey]) ?? null;
  };

  function matches(model, row, where = {}) {
    return Object.entries(where).every(([key, condition]) => {
      if (condition === undefined) return true;
      if (key === "OR") return condition.some((branch) => matches(model, row, branch));
      if (key === "AND") return condition.every((branch) => matches(model, row, branch));
      if (key === "NOT") return ![].concat(condition).some((branch) => matches(model, row, branch));
      if (relations[model]?.[key]) {
        const other = related(model, key, row);
        return Boolean(other) && matches(relations[model][key][0], other, condition);
      }
      return matchesValue(row[key], condition);
    });
  }

  function project(model, row, select) {
    if (!row) return null;
    if (!select) return { ...row };
    const out = {};
    for (const [key, value] of Object.entries(select)) {
      if (!value) continue;
      if (relations[model]?.[key]) {
        const other = related(model, key, row);
        out[key] = other ? project(relations[model][key][0], other, value === true ? null : value.select) : null;
      } else {
        out[key] = row[key] ?? null;
      }
    }
    return out;
  }

  function sorted(rows, orderBy) {
    const keys = [].concat(orderBy ?? []).flatMap((entry) => Object.entries(entry));
    return [...rows].sort((a, b) => {
      for (const [key, spec] of keys) {
        const direction = (typeof spec === "string" ? spec : spec.sort) === "desc" ? -1 : 1;
        const nulls = typeof spec === "object" ? spec.nulls : direction === 1 ? "last" : "first";
        const x = comparable(a[key] ?? null);
        const y = comparable(b[key] ?? null);
        if (x === y) continue;
        if (x === null) return nulls === "first" ? -1 : 1;
        if (y === null) return nulls === "first" ? 1 : -1;
        return x < y ? -direction : direction;
      }
      return 0;
    });
  }

  function apply(row, data) {
    for (const [key, value] of Object.entries(data)) {
      if (value === undefined) continue;
      if (isPlainObject(value) && "increment" in value) row[key] = (row[key] ?? 0) + value.increment;
      else if (isPlainObject(value) && "decrement" in value) row[key] = (row[key] ?? 0) - value.decrement;
      else row[key] = value;
    }
    return row;
  }

  function model(name) {
    const rows = () => (tables[name] ??= []);
    const record = (op, args) => calls.push({ model: name, op, args });
    return {
      findUnique: async (args) => {
        record("findUnique", args);
        return project(name, rows().find((row) => matches(name, row, args.where)), args.select);
      },
      findFirst: async (args = {}) => {
        record("findFirst", args);
        return project(name, sorted(rows().filter((row) => matches(name, row, args.where)), args.orderBy)[0], args.select);
      },
      findMany: async (args = {}) => {
        record("findMany", args);
        const found = sorted(rows().filter((row) => matches(name, row, args.where)), args.orderBy);
        return found.slice(0, args.take ?? found.length).map((row) => project(name, row, args.select));
      },
      count: async (args = {}) => {
        record("count", args);
        return rows().filter((row) => matches(name, row, args.where)).length;
      },
      create: async (args) => {
        record("create", args);
        if (args.data?.id !== undefined && rows().some((row) => row.id === args.data.id)) {
          throw Object.assign(new Error("Unique constraint failed on the fields: (`id`)"), { code: "P2002" });
        }
        sequence += 1;
        const row = { id: `${name}_${sequence}`, createdAt: new Date(), ...defaults[name], ...args.data };
        rows().push(row);
        return project(name, row, args.select);
      },
      update: async (args) => {
        record("update", args);
        const row = rows().find((candidate) => matches(name, candidate, args.where));
        if (!row) throw Object.assign(new Error("Record to update not found"), { code: "P2025" });
        return project(name, apply(row, args.data), args.select);
      },
      updateMany: async (args) => {
        record("updateMany", args);
        const hits = rows().filter((row) => matches(name, row, args.where));
        for (const row of hits) apply(row, args.data);
        return { count: hits.length };
      },
    };
  }

  const prisma = new Proxy(
    {
      $transaction: async (operations) =>
        typeof operations === "function" ? operations(prisma) : Promise.all(operations),
      $executeRaw: async () => 0,
    },
    {
      get(target, key) {
        if (key in target) return target[key];
        if (typeof key !== "string" || key === "then") return undefined;
        target[key] = model(key);
        return target[key];
      },
    }
  );

  return { prisma, tables, calls };
}
