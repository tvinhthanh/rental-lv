/**
 * A PrismaService stand-in: every `prisma.<model>.<op>` is a jest.fn created on first access.
 * `$transaction(cb)` runs cb with the same mock; `$transaction([...])` awaits the array.
 *
 * Defaults (override per test with mockResolvedValue / mockImplementation):
 *   updateMany/deleteMany/createMany → { count: 1 }
 *   create/update                    → { id: 'new-id', ...data } / { ...where, ...data }
 *   findMany → [], count → 0, aggregate → { _sum: { amount: 0 } }, anything else → undefined
 */
export type PrismaMock = any;

const DEFAULTS: Record<string, (args: any) => any> = {
    updateMany: () => ({ count: 1 }),
    deleteMany: () => ({ count: 1 }),
    createMany: () => ({ count: 1 }),
    create: (a) => ({ id: 'new-id', ...(a?.data ?? {}) }),
    update: (a) => ({ ...(a?.where ?? {}), ...(a?.data ?? {}) }),
    delete: (a) => ({ ...(a?.where ?? {}) }),
    findMany: () => [],
    count: () => 0,
    aggregate: () => ({ _sum: { amount: 0 } }),
};

function createModel() {
    const ops: Record<string, jest.Mock> = {};
    return new Proxy(ops, {
        get(target, op: string | symbol) {
            if (typeof op === 'symbol') return undefined;
            if (!target[op]) {
                const def = DEFAULTS[op];
                target[op] = jest.fn(async (args: any) => (def ? def(args) : undefined));
            }
            return target[op];
        },
    });
}

export function createPrismaMock(): PrismaMock {
    const store: Record<string, any> = {};
    const root: any = new Proxy(store, {
        get(target, prop: string | symbol) {
            if (typeof prop === 'symbol' || prop === 'then') return undefined;
            if (!(prop in target)) {
                if (prop === '$transaction') {
                    target[prop] = jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(root) : Promise.all(arg)));
                } else if (prop.startsWith('$')) {
                    target[prop] = jest.fn(async () => undefined);
                } else {
                    target[prop] = createModel();
                }
            }
            return target[prop];
        },
    });
    return root;
}

export const auditMock = () => ({ log: jest.fn(async () => undefined) }) as any;

/** 24-hex ids (some code paths validate ObjectId shape). */
export const oid = (n: number) => n.toString(16).padStart(24, '0');

/** Fake Date only; promises / nextTick keep working. */
export function freezeTime(iso: string) {
    jest.useFakeTimers({ now: new Date(iso), doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'] });
}
