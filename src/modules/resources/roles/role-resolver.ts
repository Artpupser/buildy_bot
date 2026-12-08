export function createRoleResolver<P extends Record<string, -1 | 0 | 1 | undefined>>(templates: Readonly<Record<string, RoleSettings<P>>> = {}) {
  const resolved = new Map<string, RoleSettings<P>>();
  const path = new Set<string>();

  function template(key: string): RoleSettings<P> {
    const cached = resolved.get(key);
    if (cached) return cached;
    if (path.has(key)) throw new Error(`Циклическая ссылка виртуальных ролей: ${[...path, key].join(' → ')}.`);
    const value = Object.hasOwn(templates, key) ? templates[key] : undefined;
    if (!value) throw new Error(`Не объявлена виртуальная роль «${key}».`);
    path.add(key);
    try {
      const result = merge(value);
      resolved.set(key, result);
      return result;
    } finally {
      path.delete(key);
    }
  }

  function merge(value: RoleSettings<P>): RoleSettings<P> {
    const { template: key, permissions, ...fields } = value;
    const base = key ? template(key) : undefined;
    const suppliedFields = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    return {
      ...base,
      ...suppliedFields,
      ...(permissions === undefined ? {} : { permissions: { ...base?.permissions, ...permissions } }),
    };
  }

  return { template, merge };
}

interface RoleSettings<P> {
  name?: string;
  template?: string;
  permissions?: P;
  position?: number;
  color?: string;
  icon?: string | null;
  hoist?: boolean;
  mentionable?: boolean;
}
