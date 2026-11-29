// The poster stays underneath both players until the first clip has a decoded frame.
export function createScene(container) {
  const players = [...container.querySelectorAll('video')];
  let visible = null;
  let queue = Promise.resolve();
  let generation = 0;

  async function switchClip(src, loop, ticket) {
    if (ticket !== generation) return;
    const next = players.find(player => player !== visible);
    const previous = visible;
    if (src) {
      next.loop = loop;
      next.muted = true;
      next.src = src;
      let timer;
      try {
        await Promise.race([
          (async () => {
            await next.play();
            if (next.requestVideoFrameCallback) {
              await new Promise(resolve => next.requestVideoFrameCallback(resolve));
            }
          })(),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Video readiness timeout')), 8000); })
        ]);
      } catch (error) {
        next.pause();
        next.removeAttribute('src');
        next.load();
        throw error;
      } finally {
        clearTimeout(timer);
      }
      if (ticket !== generation) { next.pause(); return; }
      next.style.zIndex = '2';
      next.classList.add('show');
    }
    if (previous) {
      previous.style.zIndex = '1';
      if (!src) previous.classList.remove('show');
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    await new Promise(resolve => setTimeout(resolve, reduced ? 16 : 550));
    if (previous) {
      previous.classList.remove('show');
      previous.pause();
      previous.removeAttribute('src');
      previous.load();
    }
    visible = src ? next : null;
  }

  return function setScene(src, { loop = true } = {}) {
    const ticket = ++generation;
    queue = queue.catch(() => {}).then(() => switchClip(src, loop, ticket));
    return queue;
  };
}
