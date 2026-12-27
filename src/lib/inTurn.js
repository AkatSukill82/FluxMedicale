const MAX_TRIES = 5;
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

/**
 * Fait le même travail pour chaque élément, trois à la fois. Attend et recommence quand le serveur dit « trop de demandes ».
 *
 * @returns {Promise<{ done: any[], failed: any[], error?: Error }>}  l'ordre n'est pas gardé
 */
export async function eachInTurn(items, work, { workers = 3, onProgress, wait = pause } = {}) {
  const queue = [...items];
  const result = { done: [], failed: [] };
  const attempt = async (item) => {
    for (let tries = 1; ; tries += 1) {
      try {
        return await work(item);
      } catch (error) {
        if ((error?.status ?? error?.response?.status) !== 429 || tries >= MAX_TRIES) throw error;
        await wait(1000 * 2 ** (tries - 1));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      try {
        await attempt(item);
        result.done.push(item);
      } catch (error) {
        result.failed.push(item);
        result.error = error;
      }
      onProgress?.(result.done.length + result.failed.length);
    }
  }));
  return result;
}
