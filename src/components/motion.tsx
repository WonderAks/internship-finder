"use client";

import { Shuffle } from "lucide-react";
import { AnimatePresence, LazyMotion, MotionConfig, useIsPresent, useMotionValue, useReducedMotion, useSpring, useTransform, type Transition } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";

/** One spring for everything that changes place, so that parts moving together stay together. */
const glide: Transition = { type: "spring", visualDuration: 0.4, bounce: 0.12 };

const loadFeatures = () => import("./motion-features").then((module) => module.default);

/** Loads the animation code after the page, and turns movement off for people who asked their system for less of it. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={glide}>{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * Glides to its new place when `when` changes, for example as the opening area folds away after the first search.
 * Other changes do not move it, so opening a filter list or resizing the window stays immediate.
 */
export function Glide({ when, className, children }: { when: string; className?: string; children: React.ReactNode }) {
  return <m.div layout="position" layoutDependency={when} className={className}>{children}</m.div>;
}

/** The dark band behind the search bar. It is an empty layer, because resizing it would squash anything inside. */
export function Band({ when }: { when: string }) {
  return <m.div aria-hidden layout layoutDependency={when} className="absolute inset-0 -z-10 bg-band" />;
}

type Item = { id: string; content: React.ReactNode };

/** Rows that stay in the results slide to their new place, new ones rise in and removed ones fade out. */
export function AnimatedRows({ items, className, rowClassName }: { items: Item[]; className?: string; rowClassName?: string }) {
  return (
    <ul className={className}>
      <AnimatePresence initial={false} mode="popLayout">
        {items.map(({ id, content }, i) => <Row key={id} index={i} className={rowClassName}>{content}</Row>)}
      </AnimatePresence>
    </ul>
  );
}

function Row({ index, className, children, ref }: { index: number; className?: string; children: React.ReactNode; ref?: React.Ref<HTMLLIElement> }) {
  const present = useIsPresent();
  return (
    <m.li
      ref={ref}
      layout="position"
      inert={!present}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0, transition: { ...glide, delay: Math.min(index, 8) * 0.03 } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className={className}
    >
      {children}
    </m.li>
  );
}

/** Slides a changed line of text into place. Give it the whole line: screen readers hear a gap at the edge of an inline block. */
export function Rolling({ value, children }: { value: string | number; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      <m.span key={value} initial={{ y: "45%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="inline-block">{children}</m.span>
    </AnimatePresence>
  );
}

/**
 * Leans towards the pointer.
 * Adapted from "Tilt" by Motion Primitives (https://21st.dev/@ibelick/components/tilt).
 */
function Tilt({ className, children }: { className?: string; children: React.ReactNode }) {
  const still = useReducedMotion();
  const spring = { stiffness: 220, damping: 22, mass: 0.6 };
  const x = useSpring(useMotionValue(0), spring);
  const y = useSpring(useMotionValue(0), spring);
  const rotateX = useTransform(y, [-0.5, 0.5], [9, -9]);
  const rotateY = useTransform(x, [-0.5, 0.5], [-9, 9]);
  return (
    <m.div
      className={className}
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      onPointerMove={(event) => {
        if (still || event.pointerType !== "mouse") return;
        const box = event.currentTarget.getBoundingClientRect();
        x.set((event.clientX - box.left) / box.width - 0.5);
        y.set((event.clientY - box.top) / box.height - 0.5);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </m.div>
  );
}

/** How each sheet lies in the pile, from the top one down. */
const PILE = [
  { x: 0, y: 0, rotate: 2, scale: 1 },
  { x: -16, y: 10, rotate: -3.5, scale: 0.98 },
  { x: 18, y: 16, rotate: 6.5, scale: 0.96 },
];

/** A small pile of real postings. The button moves the top sheet to the bottom; nothing changes by itself. */
export function Deck({ sheets }: { sheets: Item[] }) {
  const [top, setTop] = useState(0);
  const [turned, setTurned] = useState(false);
  return (
    <div className="mb-8 hidden w-80 shrink-0 lg:block">
      <Tilt className="relative h-72">
        {sheets.map(({ id, content }, i) => {
          const depth = (i - top + sheets.length) % sheets.length;
          const place = PILE[depth]!;
          const layer = sheets.length - depth;
          // The sheet that was on top is pulled out to the side before it goes under the others.
          const pulled = turned && depth === sheets.length - 1;
          return (
            <m.div
              key={id}
              inert={depth > 0}
              initial={false}
              animate={pulled
                ? { ...place, x: [0, 210, place.x], rotate: [2, 14, place.rotate], zIndex: [10, 10, layer] }
                : { ...place, zIndex: layer }}
              transition={pulled ? { duration: 0.55, times: [0, 0.45, 1], ease: "easeInOut", zIndex: { duration: 0.55, times: [0, 0.45, 0.46], ease: "linear" } } : glide}
              className="absolute inset-0"
              style={{ zIndex: layer }}
            >
              <div className="deal h-full" style={{ animationDelay: `${450 - depth * 110}ms` }}>{content}</div>
            </m.div>
          );
        })}
      </Tilt>
      {sheets.length > 1 && (
        <button
          type="button"
          onClick={() => { setTurned(true); setTop((top + 1) % sheets.length); }}
          className="mx-auto mt-7 flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-band-muted transition-[color,scale] hover:text-band-ink active:scale-95"
        >
          <Shuffle aria-hidden className="size-4" />Next posting
        </button>
      )}
    </div>
  );
}

/** Highlighter flecks around the bookmark, once per save. */
export function Burst() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * 2 * Math.PI;
        return (
          <m.span
            key={i}
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
            animate={{ x: Math.cos(angle) * 24, y: Math.sin(angle) * 24, scale: [0.4, 1, 0], opacity: 1 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
            className="col-start-1 row-start-1 size-1.5 rounded-full bg-marker ring-1 ring-on-marker/30"
          />
        );
      })}
    </span>
  );
}
