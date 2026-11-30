const HAVE_METADATA = 1;
const HAVE_CURRENT_DATA = 2;

function mediaReady(video, predicate, signal) {
  signal.throwIfAborted();
  if (video.error) return Promise.reject(video.error);
  if (predicate()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const events = ['loadedmetadata', 'loadeddata', 'canplay', 'seeked'];
    const timeout = setTimeout(() => finish(new Error('Scene video took too long to load')), 9000);
    function check() {
      if (predicate()) finish();
    }
    function aborted() { finish(signal.reason); }
    function failed() { finish(video.error || new Error('Scene video could not be decoded')); }
    function finish(error) {
      clearTimeout(timeout);
      events.forEach(event => video.removeEventListener(event, check));
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve();
    }
    events.forEach(event => video.addEventListener(event, check));
    video.addEventListener('error', failed, { once: true });
    signal.addEventListener('abort', aborted, { once: true });
  });
}

async function preloadSource(video, src, loadSource) {
  video.src = loadSource ? await loadSource(src) : src;
}

async function waitForSource(ready, signal) {
  signal.throwIfAborted();
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    await Promise.race([ready, aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Plays a graph of video states. A state can keep the previous clip's frame by
 * omitting its asset. Routes express intent and may change while a clip loads.
 */
export class SceneController extends EventTarget {
  #container;
  #states;
  #players = new Map();
  #initial;
  #route;
  #state;
  #view;
  #player;
  #request;
  #pendingState;
  #running = false;
  #active = true;
  #unavailable = false;
  #reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(container, { states, initial, route, loadSource }) {
    super();
    this.#container = container;
    this.#states = states;
    this.#initial = initial;
    this.#route = route;
    this.#reducedMotion.addEventListener('change', () => this.#advance());

    for (const state of Object.values(states)) {
      if (!state.src || this.#players.has(state.src)) continue;
      const video = document.createElement('video');
      video.preload = 'auto';
      video.defaultMuted = true;
      video.muted = true;
      video.playsInline = true;
      video.addEventListener('ended', () => {
        if (video === this.#player) this.#advance();
      });
      video.addEventListener('timeupdate', () => {
        const state = this.#states[this.#state];
        if (video !== this.#player || this.#unavailable || !state) return;
        const view = this.#viewAt(state, video);
        if (view !== this.#view) this.#publish(this.#state, view);
      });
      video.addEventListener('error', () => {
        if (video === this.#player) this.#fallback(video.error);
      });
      container.append(video);
      const ready = preloadSource(video, state.src, loadSource);
      ready.catch(() => {});
      this.#players.set(state.src, { video, ready });
    }
  }

  start() { this.#advance(); }

  setActive(active) {
    if (this.#active === active) return;
    this.#active = active;
    if (!active) {
      this.#player?.pause();
      return;
    }
    if (this.#player && !this.#player.ended && !this.#unavailable) this.#play(this.#player);
    this.#advance();
  }

  setRoute(route) {
    if (route === this.#route) return;
    this.#route = route;
    if (this.#unavailable || this.#reducedMotion.matches) {
      this.#publish('static', route);
      return;
    }
    this.#updateRate();
    if (this.#request && this.#next() !== this.#pendingState) this.#request.abort();
    this.#advance();
  }

  #next() {
    if (!this.#state) return this.#initial;
    const state = this.#states[this.#state];
    return state.routes?.[this.#route] ?? (this.#player?.ended ? state.after : undefined);
  }

  async #advance() {
    if (this.#reducedMotion.matches) {
      this.#request?.abort();
      this.#player?.pause();
      this.#publish('static', this.#route);
      return;
    }
    if (this.#running || this.#unavailable || !this.#active) return;
    if (this.#state === 'static') this.#state = null;
    this.#running = true;
    try {
      while (this.#active && !this.#reducedMotion.matches && !this.#unavailable && (this.#pendingState = this.#next())) {
        this.#request = new AbortController();
        try {
          await this.#enter(this.#pendingState, this.#request.signal);
        } catch (error) {
          if (!this.#request.signal.aborted) this.#fallback(error);
          else if (!this.#unavailable && this.#player && !this.#player.ended && this.#states[this.#state]?.src) {
            this.#play(this.#player);
          }
        } finally {
          this.#request = null;
        }
      }
    } finally {
      this.#running = false;
    }
  }

  async #enter(name, signal) {
    const state = this.#states[name];
    if (!state.src) {
      this.#publish(name, state.view);
      return;
    }

    const { video: incoming, ready } = this.#players.get(state.src);
    const outgoing = this.#player;
    const previous = this.#states[this.#state];
    const reversing = outgoing && previous?.reverseTo === name;

    let start = state.startFrom?.[this.#state] ?? 0;
    if (reversing) {
      outgoing.pause();
      // The reverse asset contains the same 24 fps frames in opposite order.
      // The last frame's timestamp is one frame before the media duration.
      const { frameRate } = previous;
      const lastFrame = Math.round(outgoing.duration * frameRate) - 1;
      const currentFrame = Math.floor(outgoing.currentTime * frameRate);
      start = Math.max(0, lastFrame - currentFrame) / frameRate;
    }
    await waitForSource(ready, signal);
    await this.#prepare(incoming, start, signal);
    signal.throwIfAborted();

    for (const { video } of this.#players.values()) {
      video.classList.remove('scene-current', 'scene-underlay', 'scene-blend', 'scene-blend-short');
    }
    if (outgoing && outgoing !== incoming) {
      outgoing.pause();
      if (state.blend && !this.#reducedMotion.matches) {
        outgoing.classList.add('scene-underlay');
        incoming.classList.add('scene-blend');
        incoming.classList.toggle('scene-blend-short', Boolean(reversing));
        incoming.addEventListener('animationend', () => {
          if (this.#player === incoming) outgoing.classList.remove('scene-underlay');
        }, { once: true, signal });
      }
    }
    incoming.classList.add('scene-current');
    incoming.loop = Boolean(state.loop);
    this.#player = incoming;
    this.#publish(name, this.#viewAt(state, incoming));
    this.#updateRate();
    this.#play(incoming);
  }

  async #prepare(video, start, signal) {
    video.pause();
    const hasFrame = () => video.readyState >= HAVE_CURRENT_DATA && !video.seeking;
    if (!hasFrame()) {
      // Safari can defer preload until play() is requested, even with preload=auto.
      video.play().catch(() => {});
      try {
        await mediaReady(video, hasFrame, signal);
      } finally {
        video.pause();
      }
    }
    if (video.readyState >= HAVE_METADATA && Math.abs(video.currentTime - start) > .001) {
      video.currentTime = start;
      await mediaReady(video, hasFrame, signal);
    }
  }

  #updateRate() {
    const state = this.#states[this.#state];
    if (this.#player && state?.speedFor) {
      this.#player.playbackRate = state.speedFor[this.#route] ?? 1;
    }
  }

  #viewAt(state, video) {
    if (state.reveal && video.duration - video.currentTime <= state.reveal.remaining) {
      return state.reveal.view;
    }
    return state.view;
  }

  #play(video) {
    if (!this.#active || this.#reducedMotion.matches) return;
    video.play().catch(error => {
      if (this.#player === video && error.name !== 'AbortError') this.#fallback(error);
    });
  }

  #fallback(error) {
    if (this.#unavailable) return;
    this.#unavailable = true;
    this.#request?.abort();
    this.#player?.pause();
    this.#publish('static', this.#route);
    this.dispatchEvent(new CustomEvent('sceneerror', { detail: error }));
  }

  #publish(state, view) {
    this.#state = state;
    this.#view = view;
    this.#container.dataset.state = state;
    this.dispatchEvent(new CustomEvent('statechange', { detail: { state, view } }));
  }
}
