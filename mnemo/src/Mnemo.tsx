/**
 * <Mnemo adapter={...} /> — the only public component.
 * Reads the host through the adapter (read-only), decides when to speak with
 * `rules.ts`, renders with the rig. Its overlay never blocks clicks outside its own box.
 *
 * Orchestration only: host tracking, preferences, overlays and target measurement live in hooks.
 */
// LazyMotion + `m`: only the DOM animation features ship (smaller chunk than `motion.*`)
import { AnimatePresence, domAnimation, LazyMotion, m as motion } from 'motion/react';
import { useCallback, useEffect, useId, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { fill, LINES, NAME, RULES, type Line } from './content';
import { REDUCED_MOTION, SMALL_SCREEN, useLowFps, useMedia } from './env';
import { useHostTracking } from './hooks/useHostTracking';
import { useAutoHide, useOutsideClose, useOverlayKeys } from './hooks/useOverlays';
import { usePrefs } from './hooks/usePrefs';
import { initialState, isAsleep, poseOf, reducer, viewOf, type Bubble as BubbleData } from './machine';
import { loadPrefs } from './prefs';
import * as P from './rig/presets';
import { Rig, type RenderKind } from './rig/Rig';
import { consumedBy, nextLine, pickSpontaneous, postpone, recordShown } from './rules';
import type { MnemoAdapter, Mode, Pose } from './types';
import { Bubble } from './ui/Bubble';
import { Highlight, useTarget } from './ui/Highlight';
import { Menu, Settings, type MenuChoice } from './ui/Menu';
import { voiceKey } from './voice/parts';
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

const TICK_MS = 500;
/** mascot width in CSS px: [docked, expanded] × [small screen, normal] */
const SIZE = { docked: { small: 46, normal: 56 }, expanded: { small: 96, normal: 128 } } as const;

export function Mnemo({ adapter, forceRender, forcePose, say }: MnemoProps) {
  const snap = useSyncExternalStore(adapter.subscribe, adapter.getSnapshot, adapter.getSnapshot);
  const [m, dispatch] = useReducer(reducer, undefined, () => {
    const saved = loadPrefs();
    return initialState(saved.mode, saved.snoozeUntil);
  });
  const { prefs, setVoice } = usePrefs(m.mode, m.snoozeUntil);
  const [now, setNow] = useState(() => Date.now());
  const [burst, setBurst] = useState(0);
  const [hold, setHold] = useState(false);
  const reduced = useMedia(REDUCED_MOTION);
  const small = useMedia(SMALL_SCREEN);
  const uid = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** an overlay that closes under the keyboard focus hands it back to the mascot */
  const refocus = useCallback(() => buttonRef.current?.focus(), []);

  const render: RenderKind = forceRender ?? (reduced || snap.renderMode === 'text' ? 'static' : snap.renderMode === 'light' ? 'images' : 'rig');
  const still = render === 'static';
  const sleeping = isAsleep(m, now);

  // ---- host context ----------------------------------------------------------------
  const lowFps = useLowFps(render === 'rig');
  const { track, context } = useHostTracking(snap, lowFps, (time) => {
    dispatch({ type: 'HAPPY', now: time, ms: RULES.happyMs });
    setBurst((b) => b + 1);
  });

  const makeBubble = useCallback((line: Line, trigger: string, spontaneous: boolean, time: number): BubbleData => ({
    line, trigger, spontaneous, shownAt: time, text: fill(line.text, snap), voice: voiceKey(line, snap),
  }), [snap]);

  // ---- clock: tick + spontaneous rules --------------------------------------
  const busy = m.bubble !== null || m.pending !== null || m.menuOpen || m.settingsOpen;
  useEffect(() => {
    const id = setInterval(() => {
      const time = Date.now();
      setNow(time);
      dispatch({ type: 'TICK', now: time });
      if (busy || isAsleep(m, time) || m.mode !== 'on' || forcePose) return;
      const choice = pickSpontaneous(context(time), track.current.mem);
      if (!choice) return;
      const t = track.current;
      t.mem = recordShown(t.mem, choice.trigger, time, true);
      for (const s of consumedBy(choice.trigger)) t.signals.delete(s);
      dispatch({ type: 'SAY', bubble: makeBubble(choice.line, choice.trigger, true, time) });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [busy, m, context, makeBubble, forcePose, track]);

  // ---- voice + auto-hide (after reading time or after the voice; paused while hovered/focused)
  const voiceLine = m.bubble && prefs.voice && !sleeping ? m.bubble.voice ?? null : null;
  const voice = useVoice(voiceLine, prefs.voice);
  useAutoHide(m.bubble, hold || voice.speaking, dispatch);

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

  useOverlayKeys(m, dispatch, refocus);
  useOutsideClose(m.menuOpen || m.settingsOpen, rootRef, dispatch);

  // ---- derive what to draw -----------------------------------------------------------
  const target = m.bubble?.line.state === 'point' ? m.bubble.line.targetSelector ?? null : null;
  // measured in effects (never during render); an invalid or missing target falls back to "talk"
  const pointed = useTarget(target, buttonRef);
  const targetExists = pointed.rect !== null;
  let pose = forcePose ?? poseOf(m, now);
  if (pose === 'point' && !forcePose && !targetExists) pose = 'talk';
  const lean = pose === 'point' && targetExists ? pointed.lean : 0;
  const view = forcePose === 'sleep' ? 'docked' : forcePose ? 'expanded' : viewOf(m, now);
  const progress = snap.total > 0 ? snap.restored / snap.total : 0;
  // voiced line: the mouth follows the clip (closed while it loads and once it ends); else the generic loop
  const mouth = pose !== 'talk' ? null : voice.viseme !== null ? voice.viseme : voice.voiced ? 0 : m.bubble ? 'loop' : 0;
  const size = SIZE[view][small ? 'small' : 'normal'];
  const percent = Math.round(progress * 100);
  const label = sleeping
    ? `${NAME} dort. Activer pour la réveiller.`
    : `${NAME}, gardienne des souvenirs (${percent} % restaurés). Ouvrir le menu.`;

  const ui = (
    <LazyMotion features={domAnimation} strict>
    <div ref={rootRef} className={`mnemo-root mnemo-root--${view} mnemo-root--${render}`} data-mnemo-pose={pose} lang="fr">
      <div className="mnemo-sr" aria-live="polite" aria-atomic="true">{m.bubble?.text ?? ''}</div>
      {target && <Highlight rect={pointed.rect} still={still || render === 'images'} />}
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
          <Menu id={`${uid}-menu`} onPick={onPick} onClose={() => {
            dispatch({ type: 'MENU', open: false });
            refocus();
          }} />
        )}
        {m.settingsOpen && (
          <Settings id={`${uid}-settings`} mode={m.mode} snoozed={m.snoozeUntil !== null && m.snoozeUntil > now}
            voice={prefs.voice}
            onMode={(mode) => {
              setMode(mode);
              if (mode === 'off') refocus(); // "Muet" closes the dialog under the focused radio
            }}
            onSnooze={() => {
              dispatch({ type: 'SNOOZE', now: Date.now(), ms: RULES.snoozeMs });
              refocus();
            }}
            onVoice={setVoice}
            onClose={() => {
              dispatch({ type: 'SETTINGS', open: false });
              refocus();
            }} />
        )}
        <AnimatePresence initial={!still}>
          <motion.button key="mascot" ref={buttonRef} type="button" className="mnemo-mascot"
            aria-label={label} aria-haspopup="menu" aria-expanded={m.menuOpen}
            aria-controls={m.menuOpen ? `${uid}-menu` : undefined}
            onClick={onMascot}
            initial={still ? false : P.enter.initial} animate={P.enter.animate}
            exit={P.enter.exit} transition={{ duration: still ? 0 : 0.45, ease: 'easeOut' }}>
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
