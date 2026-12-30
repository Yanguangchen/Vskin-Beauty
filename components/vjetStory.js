"use client";

// Homepage hero: the V Jet handpiece, held on screen while the page scrolls
// through what it is, how it works and what it is used for.
//
// The copy is server-rendered and readable on its own. The 3D scene in
// ./vjetScene loads after the page is up and replaces the still picture in the
// hero. Without WebGL, or with Save-Data on, every chapter shows a still.
// Visitors who prefer reduced motion get one steady 3D view per chapter.

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./vjetStory.module.css";
import { createTracker } from "./vjetScene/tracker";
import { stillFrame } from "./vjetScene/timeline";
import { CATEGORIES, MENU_ITEMS, TRIAL_PRICE_FROM, formatPrice } from "../lib/menuData";

// In the order the scene shows them: see the treatments chapter in timeline.js.
const TREATMENTS = ["collagen", "cell-renewal", "lifting", "slimming"].map((id) => {
  const { name, blurb } = CATEGORIES.find((category) => category.id === id);
  const trials = MENU_ITEMS.filter((item) => item.category === id && item.type === "trial");
  return { id, name, blurb, from: Math.min(...trials.map((item) => item.price)) };
});

// Labels pinned to parts of the model. The same facts are in the copy.
const LABELS = [
  { set: "parts", name: "chamber", text: "Gas chamber" },
  { set: "parts", name: "serum", text: "Beauty serum" },
  { set: "parts", name: "nozzle", text: "Nozzle, no needle" },
  { set: "layers", name: "epidermis", text: "Epidermis" },
  { set: "layers", name: "dermis", text: "Dermis" },
  { set: "layers", name: "fat", text: "Fat" },
];

const CHAPTERS = [
  { id: "vjet-welcome", label: "Welcome" },
  { id: "vjet-handpiece", label: "The handpiece" },
  { id: "vjet-dermis", label: "Into the dermis" },
  { id: "vjet-treatments", label: "Treatments" },
  { id: "vjet-visit", label: "Your first visit" },
];

// Tested on a spare canvas, so devices without WebGL, or with only a slow
// software version of it, never download three.js.
function canRender3D() {
  if (navigator.connection?.saveData) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", {
      failIfMajorPerformanceCaveat: true,
    });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

const Still = ({ name }) => (
  <img src={`/Assets/vjet/${name}.webp`} alt="" width="900" height="900" className={styles.still} />
);

export default function VJetStory() {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const trackerRef = useRef(null);
  // "still" until the scene has drawn its first frame, "off" if it never will.
  const [scene, setScene] = useState("still");

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    const labels = [...root.querySelectorAll("[data-label]")].map((el) => ({
      el,
      set: el.dataset.set,
      name: el.dataset.label,
    }));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 899px)").matches;

    root.dataset.live = "";
    const tracker = createTracker(root, { reduced });
    trackerRef.current = tracker;
    tracker.measure();

    let engine = null;
    let cancelled = false;
    let onScreen = true;
    let frame = 0;
    let last = 0;
    let time = 0;
    let u = tracker.position();
    const slot = {};
    const spot = {};
    const pointer = { x: 0, y: 0 };
    const sway = { x: 0, y: 0 };

    const draw = () => {
      const pose = engine.render({ u, slot: tracker.slotAt(u, slot), time, sway });
      labels.forEach(({ el, set, name }) => {
        const opacity = pose[set];
        el.style.opacity = opacity.toFixed(3);
        if (opacity < 0.01) return;
        engine.locate(set, name, spot);
        el.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
      });
    };

    const tick = (now) => {
      frame = 0;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const goal = tracker.position();
      if (reduced) {
        u = stillFrame(goal);
      } else {
        // Trail the scrollbar slightly, so wheel steps come out smooth.
        time += dt;
        u += (goal - u) * (1 - Math.exp(-dt * 7));
        if (Math.abs(goal - u) < 0.0005) u = goal;
        const k = 1 - Math.exp(-dt * 3);
        sway.x += (pointer.x - sway.x) * k;
        sway.y += (pointer.y - sway.y) * k;
      }
      tracker.updateCopy(u);
      if (engine) {
        draw();
        if (!reduced) engine.pace(dt);
      }
      if (!reduced && (engine || u !== goal)) wake();
    };
    const wake = () => {
      if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
    };
    // After a pause, restart the clock instead of jumping ahead.
    const resume = () => {
      if (frame) return;
      last = performance.now();
      wake();
    };

    const onPointer = (event) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    const watcher = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) resume();
    });
    watcher.observe(root);
    const sizer = new ResizeObserver(() => {
      tracker.measure();
      engine?.resize();
      resume();
    });
    sizer.observe(root);
    sizer.observe(canvas);
    window.addEventListener("scroll", resume, { passive: true });
    document.addEventListener("visibilitychange", resume);
    if (!reduced && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      window.addEventListener("pointermove", onPointer, { passive: true });
    }

    const onLost = (event) => {
      event.preventDefault();
      engine = null;
      setScene("off");
    };
    canvas.addEventListener("webglcontextlost", onLost);

    const load = async () => {
      if (!canRender3D()) return setScene("off");
      const [{ createScene }] = await Promise.all([
        import("./vjetScene/scene"),
        // The wordmark on the handpiece is drawn in the site's font.
        document.fonts?.load("600 100px Quicksand").catch(() => {}),
      ]);
      if (cancelled) return undefined;
      const created = createScene(canvas, { mobile });
      if (!created) return setScene("off");
      await created.prepare();
      if (cancelled) return created.dispose();
      engine = created;
      resume();
      return setScene("on");
    };
    load().catch(() => !cancelled && setScene("off"));
    resume();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      sizer.disconnect();
      window.removeEventListener("scroll", resume);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", resume);
      canvas.removeEventListener("webglcontextlost", onLost);
      engine?.dispose();
      tracker.reset();
      delete root.dataset.live;
    };
  }, []);

  // A mouse click glides to the chapter; the keyboard keeps the plain jump, so
  // focus moves with it.
  const onRailClick = (event, i) => {
    if (event.detail === 0) return;
    event.preventDefault();
    trackerRef.current?.goTo(i);
  };

  return (
    <section ref={rootRef} className={styles.story} data-scene={scene} aria-label="How V Jet works">
      <div className={styles.stage} aria-hidden="true">
        <canvas ref={canvasRef} className={styles.canvas} />
        {LABELS.map(({ set, name, text }) => (
          <span key={name} className={styles.label} data-set={set} data-label={name}>
            <span>{text}</span>
          </span>
        ))}
      </div>

      <div id="vjet-welcome" className={`${styles.chapter} ${styles.hero}`} data-chapter>
        <div className={styles.panel}>
          <div className={styles.copy} data-copy>
            <h1 className={styles.title}>
              <span className={styles.greeting}>Welcome to the world of</span>{" "}
              <span className={styles.brand}>VSkin Beauty &amp; Slimming</span>
            </h1>
            <p className={styles.lead}>
              Needle-free V Jet treatments in Jurong East, for lifting, collagen, cell renewal and
              slimming.
            </p>
            <div className={styles.actions}>
              <Link href="/contact" className={styles.primary}>Book a visit</Link>
              <Link href="/listings" className={styles.secondary}>See prices</Link>
            </div>
            <p className={styles.cue}>Scroll to see how V Jet works</p>
          </div>
          <div className={styles.slot} data-slot>
            <Still name="handpiece" />
          </div>
        </div>
      </div>

      <div id="vjet-handpiece" className={`${styles.chapter} ${styles.flip}`} data-chapter>
        <div className={styles.panel}>
          <div className={styles.copy} data-copy>
            <h2 className={styles.heading}>Gas pressure does the work of a needle</h2>
            <p className={styles.text}>
              V Jet is a gas-driven handpiece. A controlled burst of pressure sends beauty serum
              through the skin, so nothing sharp touches you.
            </p>
            <p className={styles.text}>
              Clients usually describe it as light pressure or a cool mist.
            </p>
          </div>
          <div className={styles.slot} data-slot>{scene === "off" && <Still name="parts" />}</div>
        </div>
      </div>

      <div id="vjet-dermis" className={`${styles.chapter} ${styles.labelled}`} data-chapter>
        <div className={styles.panel}>
          <div className={styles.copy} data-copy>
            <h2 className={styles.heading}>The serum goes straight to the dermis</h2>
            <p className={styles.text}>
              That is the layer below the surface, where your collagen sits.
            </p>
            <p className={styles.text}>
              There is no needle wound to heal, so most clients go straight back to their day.
            </p>
          </div>
          <div className={styles.slot} data-slot>{scene === "off" && <Still name="dermis" />}</div>
        </div>
      </div>

      <div id="vjet-treatments" className={`${styles.chapter} ${styles.flip} ${styles.long}`} data-chapter>
        <div className={styles.panel}>
          <div className={styles.copy} data-copy>
            <h2 className={styles.heading}>What we use it for</h2>
            <ul className={styles.treatments}>
              {TREATMENTS.map(({ id, name, blurb, from }) => (
                <li key={id} className={styles.treatment} data-step>
                  <h3 className={styles.treatmentName}>{name}</h3>
                  <span className={styles.price}>First trial from {formatPrice(from)}</span>
                  <div className={styles.blurb}>
                    <p>{blurb}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className={styles.note}>
              Illustration only. Results vary by treatment and by person.{" "}
              <Link href="/listings">Full price list</Link>
            </p>
          </div>
          <div className={styles.slot} data-slot>{scene === "off" && <Still name="layers" />}</div>
        </div>
      </div>

      <div id="vjet-visit" className={`${styles.chapter} ${styles.finale}`} data-chapter>
        <div className={styles.panel}>
          <div className={styles.copy} data-copy>
            <h2 className={styles.heading}>Start with a first trial</h2>
            <p className={styles.text}>
              Trials start from {formatPrice(TRIAL_PRICE_FROM)}. Tell us which area you have in mind
              and our therapists will suggest where to begin.
            </p>
            <div className={styles.actions}>
              <Link href="/contact" className={styles.primary}>Book a visit</Link>
              <a href="tel:+6598807382" className={styles.secondary}>Call 9880 7382</a>
            </div>
            <p className={styles.address}>
              Blk 350 Jurong East Ave 1, #01-1239 (Level 2), Singapore 600350
            </p>
          </div>
          <div className={styles.slot} data-slot>{scene === "off" && <Still name="handpiece" />}</div>
        </div>
      </div>

      <div className={styles.railTrack}>
        <nav className={styles.rail} aria-label="V Jet story">
          {CHAPTERS.map(({ id, label }, i) => (
            <a key={id} href={`#${id}`} data-rail onClick={(event) => onRailClick(event, i)}>
              <span>{label}</span>
            </a>
          ))}
        </nav>
      </div>
    </section>
  );
}
