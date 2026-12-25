// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const PAUSES_MS = [1000, 2000, 4000];

const isTooMany = (error: unknown): boolean => {
  const { status, response } = (error || {}) as { status?: number; response?: { status?: number } };
  return (status ?? response?.status) === 429;
};

/**
 * Les mêmes entités, qui attendent quand Base44 répond « trop de demandes ». Une demande refusée ainsi n'a rien
 * écrit : la refaire ne crée pas de doublon. Pour un travail qui en envoie des centaines d'affilée.
 */
export const steady = (entities: Row): Row => new Proxy(entities, {
  get: (all, name) => {
    const entity = all[name as string];
    if (!entity || typeof entity !== 'object') return entity;
    return new Proxy(entity, {
      get: (target, action) => {
        const run = target[action as string];
        if (typeof run !== 'function') return run;
        return async (...args: unknown[]) => {
          for (const pause of PAUSES_MS) {
            try {
              return await run.apply(target, args);
            } catch (error) {
              if (!isTooMany(error)) throw error;
              await new Promise((resolve) => setTimeout(resolve, pause));
            }
          }
          return await run.apply(target, args);
        };
      },
    });
  },
});
