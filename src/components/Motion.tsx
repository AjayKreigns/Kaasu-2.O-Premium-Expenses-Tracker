import {Children, useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {StackItem, VStack} from '@astryxdesign/core/Layout';
import {useAnimator} from '@astryxdesign/core/hooks';

/** The OS "reduce motion" setting. Astryx's animator already honours it; our own tweens check it here. */
export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Pause between neighbours in a staggered entrance, in milliseconds. */
const STAGGER_MS = 70;
const MAX_STAGGERED = 8;

/**
 * Fades and lifts its content in when it mounts. `index` staggers neighbours so a page builds up
 * block by block. Uses Astryx's own animator, so timing and Reduce Motion match the components.
 */
export function Reveal({children, index = 0}: {children: ReactNode; index?: number}) {
  const ref = useRef<HTMLElement>(null);
  const animator = useAnimator(ref);

  useLayoutEffect(() => {
    animator.set({opacity: 0, y: 18, scale: 0.985});
    const timer = window.setTimeout(() => void animator.animate({opacity: 1, y: 0, scale: 1}), Math.min(index, MAX_STAGGERED) * STAGGER_MS);
    return () => {
      window.clearTimeout(timer);
      animator.set({opacity: 1, y: 0, scale: 1});
    };
  }, [animator, index]);

  return (
    <VStack ref={ref} gap={0}>
      {children}
    </VStack>
  );
}

/** Reveal each child in turn. */
export function RevealStack({children}: {children: ReactNode}) {
  return (
    <>
      {Children.toArray(children).map((child, i) => (
        <Reveal key={i} index={i}>
          {child}
        </Reveal>
      ))}
    </>
  );
}

/** Raises its content slightly under the pointer and settles it back on leave. */
export function Lift({children}: {children: ReactNode}) {
  const ref = useRef<HTMLElement>(null);
  const animator = useAnimator(ref);
  return (
    <VStack ref={ref} gap={0} onPointerEnter={() => void animator.animate({y: -4, scale: 1.012})} onPointerLeave={() => void animator.animate({y: 0, scale: 1})}>
      <StackItem size="fill">{children}</StackItem>
    </VStack>
  );
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

/**
 * Counts a number up (or down) to `target`: from 0 the first time, from the previous value after
 * that. Returns the number to show right now; it equals `target` when the tween is over.
 */
export function useCountUp(target: number, durationMs = 1100): number {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? target : 0));
  const from = useRef(shown);

  useEffect(() => {
    if (prefersReducedMotion() || !Number.isFinite(target)) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / durationMs));
      const value = origin + (target - origin) * easeOutExpo(t);
      from.current = value;
      setShown(t >= 1 ? target : value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);

  return shown;
}
