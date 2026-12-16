import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, showTooltip, type TooltipView } from '@codemirror/view';

export type StickyHoverTarget = { from: number; to: number; key: string };

type Options = {
  find: (view: EditorView, pos: number) => StickyHoverTarget | null;
  render: (key: string) => TooltipView;
  showDelay?: number;
  hideDelay?: number;
};

const sameTarget = (a: StickyHoverTarget | null, b: StickyHoverTarget | null) => Boolean(a && b && a.from === b.from && a.to === b.to && a.key === b.key);

export function stickyHoverTooltip({ find, render, showDelay = 350, hideDelay = 220 }: Options): Extension {
  const setHover = StateEffect.define<StickyHoverTarget | null>();
  const doms = new WeakMap<EditorView, HTMLElement>();

  const field = StateField.define<StickyHoverTarget | null>({
    create: () => null,
    update(value, tr) {
      for (const effect of tr.effects) if (effect.is(setHover)) return effect.value;
      return value && tr.docChanged ? null : value;
    },
    provide: self => showTooltip.from(self, target => target ? {
      pos: target.from,
      end: target.to,
      above: false,
      create: view => {
        const tooltip = render(target.key);
        doms.set(view, tooltip.dom);
        return tooltip;
      },
    } : null),
  });

  const plugin = ViewPlugin.fromClass(class {
    view: EditorView;
    showTimer: ReturnType<typeof setTimeout> | undefined;
    hideTimer: ReturnType<typeof setTimeout> | undefined;
    pressedInside = false;
    watched: HTMLElement | null = null;

    constructor(view: EditorView) {
      this.view = view;
      view.dom.addEventListener('mousemove', this.onMove);
      view.dom.addEventListener('mouseleave', this.onLeave);
      document.addEventListener('mousedown', this.onDown, true);
      document.addEventListener('mouseup', this.onUp, true);
    }

    get current() {
      return this.view.state.field(field, false) ?? null;
    }

    get dom() {
      return this.current ? doms.get(this.view) ?? null : null;
    }

    update() {
      const dom = this.dom;
      if (dom === this.watched) return;
      this.unwatch();
      if (!dom) return;
      this.watched = dom;
      dom.addEventListener('mouseenter', this.onEnterCard);
      dom.addEventListener('mouseleave', this.onLeaveCard);
      dom.addEventListener('focusout', this.onFocusOut);
      dom.addEventListener('keydown', this.onKeydown);
    }

    unwatch() {
      const dom = this.watched;
      if (!dom) return;
      dom.removeEventListener('mouseenter', this.onEnterCard);
      dom.removeEventListener('mouseleave', this.onLeaveCard);
      dom.removeEventListener('focusout', this.onFocusOut);
      dom.removeEventListener('keydown', this.onKeydown);
      this.watched = null;
    }

    engaged() {
      const dom = this.dom;
      if (!dom) return false;
      return this.pressedInside || dom.matches(':hover') || dom.contains(document.activeElement);
    }

    set(target: StickyHoverTarget | null) {
      clearTimeout(this.showTimer);
      clearTimeout(this.hideTimer);
      if (sameTarget(target, this.current) || (!target && !this.current)) return;
      this.view.dispatch({ effects: setHover.of(target) });
    }

    scheduleHide() {
      clearTimeout(this.showTimer);
      clearTimeout(this.hideTimer);
      if (!this.current) return;
      this.hideTimer = setTimeout(() => {
        if (!this.engaged()) this.set(null);
      }, hideDelay);
    }

    onMove = (event: MouseEvent) => {
      const dom = this.dom;
      if (dom && event.target instanceof Node && dom.contains(event.target)) {
        clearTimeout(this.hideTimer);
        return;
      }
      if (event.buttons || this.pressedInside) return;
      const pos = this.view.posAtCoords({ x: event.clientX, y: event.clientY });
      const target = pos === null ? null : find(this.view, pos);
      if (sameTarget(target, this.current)) {
        clearTimeout(this.hideTimer);
        return;
      }
      if (this.current && this.engaged()) return;
      if (!target) {
        this.scheduleHide();
        return;
      }
      clearTimeout(this.showTimer);
      clearTimeout(this.hideTimer);
      if (this.current) this.set(target);
      else this.showTimer = setTimeout(() => this.set(target), showDelay);
    };

    onLeave = (event: MouseEvent) => {
      clearTimeout(this.showTimer);
      const dom = this.dom;
      if (dom && event.relatedTarget instanceof Node && dom.contains(event.relatedTarget)) return;
      this.scheduleHide();
    };

    onEnterCard = () => clearTimeout(this.hideTimer);

    onLeaveCard = (event: MouseEvent) => {
      if (event.relatedTarget instanceof Node && this.view.dom.contains(event.relatedTarget) && !this.pressedInside) {
        this.onMove(event);
        return;
      }
      this.scheduleHide();
    };

    onFocusOut = (event: FocusEvent) => {
      const dom = this.dom;
      if (dom && event.relatedTarget instanceof Node && dom.contains(event.relatedTarget)) return;
      this.scheduleHide();
    };

    onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      this.set(null);
      this.view.focus();
    };

    onDown = (event: MouseEvent) => {
      const dom = this.dom;
      this.pressedInside = Boolean(dom && event.target instanceof Node && dom.contains(event.target));
    };

    onUp = () => {
      if (!this.pressedInside) return;
      this.pressedInside = false;
      this.scheduleHide();
    };

    destroy() {
      clearTimeout(this.showTimer);
      clearTimeout(this.hideTimer);
      this.unwatch();
      this.view.dom.removeEventListener('mousemove', this.onMove);
      this.view.dom.removeEventListener('mouseleave', this.onLeave);
      document.removeEventListener('mousedown', this.onDown, true);
      document.removeEventListener('mouseup', this.onUp, true);
    }
  });

  return [field, plugin];
}
