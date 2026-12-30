// Turns the page's scroll position into a position in the story, and keeps the
// copy in step with it. Works without WebGL.
//
// Each [data-chapter] is a tall section holding one panel that sticks to the
// top of the screen. Its [data-slot] marks where the 3D subject goes.

import { clamp, lerp, smoothstep, TREATMENT_COUNT } from "./timeline";

export function createTracker(root, { reduced }) {
  const chapters = [...root.querySelectorAll("[data-chapter]")].map((el) => ({
    el,
    panel: el.firstElementChild,
    slot: el.querySelector("[data-slot]"),
    copy: el.querySelector("[data-copy]"),
    opacity: null,
  }));
  const steps = [...root.querySelectorAll("[data-step]")];
  const railLinks = [...root.querySelectorAll("[data-rail]")];
  let activeStep = null;
  let activeChapter = null;

  function measure() {
    const left = root.getBoundingClientRect().left;
    chapters.forEach((c) => {
      const box = c.el.getBoundingClientRect();
      const panel = c.panel.getBoundingClientRect();
      const slot = c.slot.getBoundingClientRect();
      c.top = box.top + window.scrollY;
      c.panelHeight = panel.height;
      c.hold = Math.max(0, box.height - panel.height);
      c.x = slot.left - left + slot.width / 2;
      c.y = slot.top - panel.top + slot.height / 2;
      c.size = Math.min(slot.width, slot.height);
    });
  }

  /** Story position for the current scroll: see timeline.js for the scale. */
  function position() {
    const y = window.scrollY;
    const last = chapters.length - 1;
    for (let i = 0; i <= last; i++) {
      const { top, hold, panelHeight } = chapters[i];
      const past = y - top;
      if (past <= 0) return 2 * i;
      if (past < hold) return 2 * i + past / hold;
      // The last chapter has nothing to hand over to.
      if (i === last) return 2 * i;
      if (past < hold + panelHeight) return 2 * i + 1 + (past - hold) / panelHeight;
    }
    return 2 * last;
  }

  /** Where the subject sits on screen at `u`, gliding from slot to slot. */
  function slotAt(u, out) {
    const i = Math.min(chapters.length - 1, Math.floor(u / 2));
    const a = chapters[i];
    const b = chapters[Math.min(chapters.length - 1, i + 1)];
    const t = smoothstep(1.08, 1.7, u - 2 * i);
    out.x = lerp(a.x, b.x, t);
    out.y = lerp(a.y, b.y, t);
    out.size = lerp(a.size, b.size, t);
    return out;
  }

  /** Fades the copy as its panel arrives and leaves, and marks the steps. */
  function updateCopy(u) {
    const y = window.scrollY;
    chapters.forEach((c) => {
      const past = y - c.top;
      const away = (past < 0 ? past : Math.max(0, past - c.hold)) / c.panelHeight;
      const opacity = reduced ? 1 : 1 - smoothstep(0.08, 0.42, Math.abs(away));
      if (c.opacity !== null && Math.abs(opacity - c.opacity) < 0.004) return;
      c.opacity = opacity;
      c.copy.style.opacity = opacity.toFixed(3);
    });

    const progress = clamp(u - 6) * TREATMENT_COUNT;
    const step = Math.min(TREATMENT_COUNT - 1, Math.floor(reduced ? progress - 0.01 : progress));
    steps.forEach((el, i) => el.style.setProperty("--fill", clamp(progress - i).toFixed(3)));
    if (step !== activeStep) {
      activeStep = step;
      steps.forEach((el, i) => el.toggleAttribute("data-active", i === Math.max(0, step)));
    }

    const chapter = Math.min(chapters.length - 1, Math.round((u - 0.5) / 2));
    if (chapter !== activeChapter) {
      activeChapter = chapter;
      railLinks.forEach((el, i) => {
        if (i === chapter) el.setAttribute("aria-current", "step");
        else el.removeAttribute("aria-current");
      });
    }
  }

  /** Scrolls to the point where a chapter has something to show. */
  function goTo(i) {
    const c = chapters[i];
    if (!c) return;
    window.scrollTo({ top: c.top + c.hold * (i === 0 ? 0 : 0.7), behavior: reduced ? "auto" : "smooth" });
  }

  function reset() {
    chapters.forEach((c) => (c.copy.style.opacity = ""));
    steps.forEach((el) => {
      el.style.removeProperty("--fill");
      el.removeAttribute("data-active");
    });
  }

  return { measure, position, slotAt, updateCopy, goTo, reset };
}
