/**
 * <Mnemo adapter={...} /> — the only public component.
 * Reads the host through the adapter (read-only), decides when to speak with
 * `rules.ts`, renders with the rig. Its overlay never blocks clicks outside its own box.
 */
// LazyMotion + `m`: only the DOM animation features ship (smaller chunk than `motion.*`)
import { AnimatePresence, domAnimation, LazyMotion, m as motion } from 'motion/react';
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { fill, isStatic, LINES, RULES, type Line } from './content';
import { asleep, initialState, poseOf, reducer, viewOf, type Bubble as BubbleData } from './machine';
import { loadPrefs, savePrefs, type Prefs } from './prefs';
import { Rig, type RenderKind } from './rig/Rig';
import {
  consumedBy, crossedMilestones, emptyMemory, isBackAndForth, nextLine, pickSpontaneous, postpone, recordShown,
  SIGNAL_TTL_MS, type RuleContext, type Signal,
} from './rules';
import type { MnemoAdapter, MnemoSnapshot, Mode, Pose } from './types';
import { Bubble } from './ui/Bubble';
import { Highlight, leanToward } from './ui/Highlight';
import { Menu, Settings, type MenuChoice } from './ui/Menu';
import { useVoice } from './voice/useVoice';
import './ui/mnemo.css';

export interface MnemoProps {
  adapter: MnemoAdapter;
  /** force a render kind (playground); default follows host mode + prefers-reduced-motion */
  forceRender?: RenderKind;
  /** force the pose (playground) */
  forcePose?: Pose;
  /** show a given line now (playground / demo); change `nonce` to replay */
  say?: { lineId: string; nonce: number } | null;
}

const reducedQuery = '(prefers-reduced-motion: reduce)';
const subscribeMedia = (q: string) => (cb: () => void) => {
  const mq = window.matchMedia?.(q);
  mq?.addEventListener('change', cb);
  return () => mq?.removeEventListener('change', cb);
};
const getMedia = (q: string) => () => window.matchMedia?.(q).matches ?? false;
const useMedia = (q: string) => useSyncExternalStore(subscribeMedia(q), getMedia(q), () => false);

const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export function Mnemo({ adapter, forceRender, forcePose, say }: MnemoProps) {
  const snap = useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot);
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  const [m, dispatch] = useReducer(reducer, undefined, () => initialState(prefs.mode, prefs.snoozeUntil));
  const [now, setNow] = useState(() => Date.now());
  const [burst, setBurst] = useState(0);
  const [hold, setHold] = useState(false);
  const [lowFps, setLowFps] = useState(false);
  const reduced = useMedia(reducedQuery);
  const small = useMedia('(max-width: 640px)');
  const uid = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const render: RenderKind = forceRender ?? (reduced || snap.renderMode === 'text' ? 'static' : snap.renderMode === 'light' ? 'images' : 'rig');
  const still = render === 'static';
  const sleeping = asleep(m, now);

  // ---- persist preferences -------------------------------------------------
  useEffect(() => {
    setPrefs((p) => {
      const next = { ...p, mode: m.mode, snoozeUntil: m.snoozeUntil };
      savePrefs(next);
      return next;
    });
  }, [m.mode, m.snoozeUntil]);
  const setVoice = (voice: boolean) => setPrefs((p) => {
    const next = { ...p, voice };
    savePrefs(next);
    return next;
  });

  // ---- context tracking (refs: no re-render) --------------------------------
  const track = useRef({
    lastInput: Date.now(),
    sceneStart: Date.now(),
    routeStart: Date.now(),
    detailStart: 0,
    history: [] as [string, number][],
    signals: new Map<Signal, number>(),
    mem: emptyMemory(),
    prev: null as MnemoSnapshot | null,
  });

  useEffect(() => {
    const t = track.current;
    const p = t.prev;
    const time = Date.now();
    if (!p || p.route !== snap.route) {
      t.routeStart = time;
      t.history = [...t.history.slice(-11), [snap.route, time]];
    }
    if (!p || p.scene !== snap.scene) t.sceneStart = time;
    if (snap.detail !== 'none' && (!p || p.detail === 'none')) t.detailStart = time;
    if (snap.detail === 'none') t.detailStart = 0;
    if (p && p.detail === 'book' && snap.detail !== 'book') t.signals.set('bookClosed', time);
    if (p && snap.restored > p.restored) {
      t.signals.set('restored', time);
      const before = p.total > 0 ? p.restored / p.total : 0;
      const after = snap.total > 0 ? snap.restored / snap.total : 0;
      for (const s of crossedMilestones(before, after)) t.signals.set(s, time);
      dispatch({ type: 'HAPPY', now: time, ms: RULES.happyMs });
      setBurst((b) => b + 1);
    }
    t.prev = snap;
  }, [snap]);

  // user input = "busy"; messages yield to the user
  useEffect(() => {
    const mark = () => {
      track.current.lastInput = Date.now();
    };
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    evs.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    let lastMove = 0;
    const move = () => {
      const t = Date.now();
      if (t - lastMove > 500) {
        lastMove = t;
        mark();
      }
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      evs.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
      window.removeEventListener('pointermove', move);
    };
  }, []);

  // low-FPS probe (full mode only, 3 s, once)
  useEffect(() => {
    if (render !== 'rig') return;
    let frames = 0;
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      frames++;
      if (t - start < 3000) raf = requestAnimationFrame(step);
      else if ((frames * 1000) / (t - start) < 40) setLowFps(true);
    };
    const delay = setTimeout(() => (raf = requestAnimationFrame(step)), 4000);
    return () => {
      clearTimeout(delay);
      cancelAnimationFrame(raf);
    };
  }, [render]);

  const context = useCallback((time: number): RuleContext => {
    const t = track.current;
    for (const [s, at] of t.signals) if (time - at > SIGNAL_TTL_MS) t.signals.delete(s);
    return {
      snap,
      now: time,
      idleMs: time - t.lastInput,
      sceneMs: time - t.sceneStart,
      routeMs: time - t.routeStart,
      detailMs: t.detailStart ? time - t.detailStart : 0,
      signals: t.signals,
      backAndForth: isBackAndForth(t.history, time),
      lowFps,
    };
  }, [snap, lowFps]);

  const makeBubble = useCallback((line: Line, trigger: string, spontaneous: boolean, time: number): BubbleData => ({
    line, trigger, spontaneous, shownAt: time, text: fill(line.text, snap),
  }), [snap]);

  // ---- clock: tick + spontaneous rules --------------------------------------
  const busy = m.bubble !== null || m.pending !== null || m.menuOpen || m.settingsOpen;
  useEffect(() => {
    const id = setInterval(() => {
      const time = Date.now();
      setNow(time);
      dispatch({ type: 'TICK', now: time });
      if (busy || asleep(m, time) || m.mode !== 'on' || forcePose) return;
      const ctx = context(time);
      const choice = pickSpontaneous(ctx, track.current.mem);
      if (!choice) return;
      const t = track.current;
      t.mem = recordShown(t.mem, choice.trigger, time, true);
      for (const s of consumedBy(choice.trigger)) t.signals.delete(s);
      dispatch({ type: 'SAY', bubble: makeBubble(choice.line, choice.trigger, true, time) });
    }, 500);
    return () => clearInterval(id);
  }, [busy, m, context, makeBubble, forcePose]);

  // ---- voice ------------------------------------------------------------------
  const voiceLine = m.bubble && prefs.voice && !sleeping && isStatic(m.bubble.line) ? m.bubble.line.id : null;
  const voice = useVoice(voiceLine, prefs.voice, () => dispatch({ type: 'SPEAKING', on: false }));

  // auto-hide: after reading time (or after the voice), paused while hovered/focused
  useEffect(() => {
    if (!m.bubble || hold || voice.speaking) return;
    const ms = Math.max(m.bubble.spontaneous ? 6500 : 9000, m.bubble.text.length * 75);
    const id = setTimeout(() => dispatch({ type: 'DISMISS' }), ms);
    return () => clearTimeout(id);
  }, [m.bubble, hold, voice.speaking]);

  // ---- user questions -----------------------------------------------------------
  const ask = (trigger: string) => {
    const time = Date.now();
    const line = nextLine(trigger, track.current.mem);
    if (!line) return;
    track.current.mem = recordShown(track.current.mem, trigger, time, false);
    dispatch({ type: 'ASK', bubble: makeBubble(line, trigger, false, time), now: time, thinkMs: RULES.thinkMs });
  };

  useEffect(() => {
    if (!say) return;
    const line = LINES.find((l) => l.id === say.lineId);
    if (!line) return;
    const time = Date.now();
    dispatch({ type: 'WAKE' });
    dispatch({ type: 'SAY', bubble: makeBubble(line, line.trigger, false, time) });
  }, [say?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const onPick = (c: MenuChoice) => {
    if (c === 'settings') return dispatch({ type: 'SETTINGS', open: true });
    if (c === 'who') return ask('menu.who');
    if (c === 'progress') return ask(snap.restored === 0 ? 'menu.progress.zero' : 'menu.progress');
    if (c === 'where') return ask(`menu.where.${snap.scene}`);
    return ask(snap.detail !== 'none' ? 'menu.todo.card' : `menu.todo.${snap.scene}`);
  };

  const setMode = (mode: Mode) => {
    dispatch({ type: 'SET_MODE', mode });
    if (mode === 'quiet') ask('system.quiet');
  };

  const onMascot = () => {
    if (sleeping) {
      dispatch({ type: 'WAKE' });
      ask('system.wake');
      return;
    }
    dispatch({ type: 'MENU', open: !m.menuOpen });
  };

  // host "summon" (toolbar button / shortcut): wake if needed and open the menu
  const summonRef = useRef(() => {});
  summonRef.current = () => {
    if (sleeping) dispatch({ type: 'WAKE' });
    dispatch({ type: 'MENU', open: true });
  };
  useEffect(() => adapter.onSummon?.(() => summonRef.current()), [adapter]);

  // ---- keyboard: M mute/wake, Esc close ------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'm' || e.key === 'M') && !isEditable(e.target)) {
        dispatch({ type: 'TOGGLE_MUTE', now: Date.now() });
      } else if (e.key === 'Escape') {
        if (m.settingsOpen) {
          dispatch({ type: 'SETTINGS', open: false });
          buttonRef.current?.focus();
        } else if (m.menuOpen) {
          dispatch({ type: 'MENU', open: false });
          buttonRef.current?.focus();
        } else if (m.bubble || m.pending) {
          dispatch({ type: 'DISMISS' });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [m.settingsOpen, m.menuOpen, m.bubble, m.pending]);

  // close menu / settings on outside click (never prevents the click itself)
  useEffect(() => {
    if (!m.menuOpen && !m.settingsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      dispatch({ type: 'MENU', open: false });
      dispatch({ type: 'SETTINGS', open: false });
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [m.menuOpen, m.settingsOpen]);

  // ---- derive what to draw -----------------------------------------------------------
  const target = m.bubble?.line.state === 'point' ? m.bubble.line.targetSelector ?? null : null;
  const targetExists = useMemo(() => (target ? document.querySelector(target) !== null : false), [target]);
  let pose = forcePose ?? poseOf(m, now);
  if (pose === 'point' && !forcePose && !targetExists) pose = 'talk';
  const lean = pose === 'point' && targetExists ? leanToward(target, buttonRef.current) : 0;
  const view = forcePose === 'sleep' ? 'docked' : forcePose ? 'expanded' : viewOf(m, now);
  const progress = snap.total > 0 ? snap.restored / snap.total : 0;
  const mouth = pose !== 'talk' ? null : voice.viseme !== null ? voice.viseme : m.bubble ? 'loop' : 0;
  const size = view === 'docked' ? (small ? 46 : 56) : small ? 96 : 128;
  const percent = Math.round(progress * 100);
  const label = sleeping
    ? 'Mnémo dort. Activer pour le réveiller.'
    : `Mnémo, gardien des souvenirs (${percent} % restaurés). Ouvrir le menu.`;

  const ui = (
    <LazyMotion features={domAnimation} strict>
    <div ref={rootRef} className={`mnemo-root mnemo-root--${view} mnemo-root--${render}`} data-mnemo-pose={pose} lang="fr">
      <div className="mnemo-sr" aria-live="polite" aria-atomic="true">{m.bubble?.text ?? ''}</div>
      {target && targetExists && <Highlight selector={target} still={still || render === 'images'} />}
      <div className="mnemo-dock">
        {view === 'expanded' && (
          <Bubble bubble={m.bubble} thinking={m.pending !== null} still={still} canRun={!!adapter.run}
            onOk={() => dispatch({ type: 'DISMISS' })}
            onLater={() => {
              if (m.bubble) track.current.mem = postpone(track.current.mem, m.bubble.trigger, Date.now());
              dispatch({ type: 'DISMISS' });
            }}
            onMute={() => dispatch({ type: 'SET_MODE', mode: 'off' })}
            onAction={() => {
              const a = m.bubble?.line.action;
              if (a && adapter.run) adapter.run(a.do);
              dispatch({ type: 'DISMISS' });
            }}
            onHold={setHold} />
        )}
        {m.menuOpen && !sleeping && (
          <Menu id={`${uid}-menu`} onPick={onPick} onClose={() => dispatch({ type: 'MENU', open: false })} />
        )}
        {m.settingsOpen && (
          <Settings id={`${uid}-settings`} mode={m.mode} snoozed={m.snoozeUntil !== null && m.snoozeUntil > now}
            voice={prefs.voice} onMode={setMode}
            onSnooze={() => dispatch({ type: 'SNOOZE', now: Date.now(), ms: RULES.snoozeMs })}
            onVoice={setVoice}
            onClose={() => {
              dispatch({ type: 'SETTINGS', open: false });
              buttonRef.current?.focus();
            }} />
        )}
        <AnimatePresence initial={!still}>
          <motion.button key="mascot" ref={buttonRef} type="button" className="mnemo-mascot"
            aria-label={label} aria-haspopup="menu" aria-expanded={m.menuOpen}
            aria-controls={m.menuOpen ? `${uid}-menu` : undefined}
            onClick={onMascot}
            initial={still ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: 12 }} transition={{ duration: still ? 0 : 0.45, ease: 'easeOut' }}>
            <Rig pose={pose} progress={progress} render={render} size={size} mouth={mouth} lean={lean} burst={burst} />
          </motion.button>
        </AnimatePresence>
        {sleeping && !m.settingsOpen && (
          <button type="button" className="mnemo-btn mnemo-btn--tiny" onClick={() => dispatch({ type: 'SETTINGS', open: true })}>
            Réglages
          </button>
        )}
      </div>
    </div>
    </LazyMotion>
  );
  // portal: escapes host transforms/overflow so `position: fixed` stays fixed
  return typeof document === 'undefined' ? ui : createPortal(ui, document.body);
}

export default Mnemo;
