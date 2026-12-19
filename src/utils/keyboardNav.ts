import type React from 'react';

const FOCUSABLE_FIELD_SELECTOR = [
  'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([disabled]):not([readonly]):not([data-enter-skip="true"])',
  'select:not([disabled]):not([data-enter-skip="true"])',
  'textarea:not([disabled]):not([readonly]):not([data-enter-skip="true"])',
].join(', ');

const ROW_DELETE_SELECTOR =
  'button[data-kb-delete="true"], button[aria-label*="delete" i], button[title*="delete" i]';

const SAVE_BUTTON_SELECTOR =
  'button[data-kb-save="true"]:not([disabled]), button[type="submit"]:not([disabled])';

const NAV_ITEM_SELECTOR = 'button:not([disabled]), a[href]';
const STYLE_ID = 'brahmani-kb-nav-styles';

function isVisibleElement(el: HTMLElement): boolean {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

function isEditableElement(el: HTMLElement | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    el.isContentEditable
  );
}

function safeFocusAndSelect(el: HTMLElement): void {
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  el.focus({ preventScroll: true });
  if (
    el instanceof HTMLInputElement &&
    el.type !== 'checkbox' &&
    el.type !== 'radio' &&
    el.type !== 'date' &&
    el.type !== 'range' &&
    el.type !== 'color'
  ) {
    try {
      el.select();
    } catch {
      // Some Chromium input types reject select()
    }
  }
}

function ensureKbFocusStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = [
    'tbody tr:focus { outline: 2px solid #0f5c4c; outline-offset: -2px; background-color: #e6f5f0 !important; }',
    '[data-kb-focus-ring="true"]:focus-visible { outline: 2px solid #0f5c4c; outline-offset: 2px; }',
  ].join('\n');
  document.head.appendChild(style);
}

function getVisibleFields(containerEl: HTMLElement): HTMLElement[] {
  return Array.from(
    containerEl.querySelectorAll<HTMLElement>(FOCUSABLE_FIELD_SELECTOR)
  ).filter(isVisibleElement);
}

function getOpenModalRoot(): HTMLElement | null {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], .fixed.inset-0.z-50')
  ).filter(isVisibleElement);
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

function getPrimaryScrollArea(): HTMLElement | null {
  const root = getOpenModalRoot() ?? document.querySelector<HTMLElement>('main') ?? document.body;
  const candidates = Array.from(
    root.querySelectorAll<HTMLElement>('.dairy-scroll, .overflow-auto, .overflow-y-auto')
  ).filter((el) => isVisibleElement(el) && el.scrollHeight > el.clientHeight + 4);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth);
  return candidates[0];
}

function moveFieldFocus(
  target: HTMLElement,
  containerEl: HTMLElement,
  direction: 1 | -1,
  finalTargetEl?: HTMLElement | null
): boolean {
  const fields = getVisibleFields(containerEl);
  const currentIdx = fields.indexOf(target);
  if (currentIdx === -1) return false;

  const nextField = fields[currentIdx + direction];
  if (nextField) {
    safeFocusAndSelect(nextField);
    return true;
  }

  if (direction === 1) {
    const fallbackBtn =
      finalTargetEl && isVisibleElement(finalTargetEl)
        ? finalTargetEl
        : Array.from(containerEl.querySelectorAll<HTMLButtonElement>(SAVE_BUTTON_SELECTOR)).find(
            isVisibleElement
          ) ?? null;
    if (fallbackBtn) {
      fallbackBtn.scrollIntoView({ block: 'nearest' });
      fallbackBtn.focus({ preventScroll: true });
      return true;
    }
  }
  return false;
}

/**
 * Moves keyboard focus to the next (Enter) or previous (Shift+Enter) visible form field.
 * Backward-compatible with existing screen handlers.
 */
export function handleFormEnterNavigation(
  e: React.KeyboardEvent<HTMLElement>,
  containerEl: HTMLElement | null,
  finalTargetEl?: HTMLElement | null
): boolean {
  if (
    e.key !== 'Enter' ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.nativeEvent.isComposing
  ) {
    return false;
  }

  const target = e.target as HTMLElement | null;
  if (!target || !containerEl) return false;

  const tag = target.tagName;
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false;
  if (target.dataset.enterCustom === 'true') return false;

  if (tag === 'TEXTAREA') {
    if (e.shiftKey || target.dataset.allowNewline === 'true') return false;
  }

  const moved = moveFieldFocus(
    target,
    containerEl,
    e.shiftKey ? -1 : 1,
    finalTargetEl
  );
  if (moved) {
    e.preventDefault();
    return true;
  }
  return false;
}

/** Focuses the first visible enabled input/select/textarea inside a container (usually <main>). */
export function focusFirstControl(containerEl?: HTMLElement | null): boolean {
  const root = containerEl ?? document.querySelector<HTMLElement>('main');
  if (!root) return false;
  const first = getVisibleFields(root)[0];
  if (!first) return false;
  safeFocusAndSelect(first);
  return true;
}

function handleTableOrNavKeys(e: KeyboardEvent, target: HTMLElement | null): boolean {
  const key = e.key;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Enter' && key !== 'Delete' && key !== 'PageDown' && key !== 'PageUp') {
    return false;
  }

  if (target && isEditableElement(target)) return false;

  // 1) Focused table row navigation / open / delete
  const row = target?.closest('tbody tr') as HTMLTableRowElement | null;
  const onRowCell = target?.tagName === 'TR' || target?.tagName === 'TD';
  if (row && onRowCell && !row.closest('table')?.hasAttribute('data-kb-ignore')) {
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const tbody = row.closest('tbody');
      if (!tbody) return false;
      const rows = Array.from(tbody.querySelectorAll<HTMLTableRowElement>('tr')).filter(isVisibleElement);
      const idx = rows.indexOf(row);
      const next = rows[idx + (key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        e.preventDefault();
        if (!next.hasAttribute('tabindex')) next.tabIndex = -1;
        next.scrollIntoView({ block: 'nearest' });
        next.focus({ preventScroll: true });
        return true;
      }
      return false;
    }
    if (key === 'Enter' && target?.tagName === 'TR') {
      e.preventDefault();
      row.click();
      return true;
    }
    if (key === 'Delete') {
      const delBtn = Array.from(
        row.querySelectorAll<HTMLButtonElement>(ROW_DELETE_SELECTOR)
      ).find((b) => isVisibleElement(b) && !b.disabled);
      if (delBtn) {
        e.preventDefault();
        if (window.confirm('Is row / entry ko delete karna chahte hain?')) {
          delBtn.click();
        }
        return true;
      }
    }
  }

  // 2) Sidebar / nav list arrow navigation
  const nav = target?.closest('nav, [data-kb-nav-list="true"]') as HTMLElement | null;
  if (nav && (key === 'ArrowDown' || key === 'ArrowUp') && target) {
    const items = Array.from(nav.querySelectorAll<HTMLElement>(NAV_ITEM_SELECTOR)).filter(isVisibleElement);
    const idx = items.indexOf(target);
    if (idx !== -1) {
      const next = items[(idx + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
      e.preventDefault();
      next.scrollIntoView({ block: 'nearest' });
      next.focus({ preventScroll: true });
      return true;
    }
  }

  // 3) Keyboard scrolling when focus is on body (no manual mouse scrolling needed)
  const onBody = !target || target === document.body || target === document.documentElement;
  if (onBody && (key === 'ArrowDown' || key === 'ArrowUp' || key === 'PageDown' || key === 'PageUp')) {
    const scroller = getPrimaryScrollArea();
    if (scroller) {
      const step = key === 'PageDown' || key === 'PageUp'
        ? Math.max(180, scroller.clientHeight * 0.8)
        : 72;
      scroller.scrollBy({
        top: key === 'ArrowDown' || key === 'PageDown' ? step : -step,
        behavior: 'auto',
      });
      e.preventDefault();
      return true;
    }
  }

  return false;
}

export interface GlobalKeyboardNavOptions {
  enabled?: boolean;
  onFunctionKey?: (key: string) => boolean | void;
  onAltKey?: (lowerKey: string) => boolean | void;
  onEscape?: () => boolean | void;
  onPrint?: () => void;
}

/**
 * Installs global ERP keyboard navigation (Enter/Shift+Enter, Arrow rows/nav,
 * PageUp/PageDown scroll, Delete confirm, Ctrl+S, Ctrl+P, F1-F10, Alt keys, Esc).
 */
export function attachGlobalKeyboardNav(options: GlobalKeyboardNavOptions): () => void {
  if (typeof window === 'undefined') return () => undefined;
  ensureKbFocusStyles();

  const onClickRow = (e: MouseEvent) => {
    if (options.enabled === false) return;
    const raw = e.target;
    if (!(raw instanceof Element)) return;
    if (raw.closest('button, a, input, select, textarea, label')) return;
    const row = raw.closest('tbody tr');
    if (row instanceof HTMLTableRowElement && !row.closest('table')?.hasAttribute('data-kb-ignore')) {
      if (!row.hasAttribute('tabindex')) row.tabIndex = -1;
      row.focus({ preventScroll: true });
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (options.enabled === false || e.isComposing || e.defaultPrevented) return;
    const target = e.target instanceof HTMLElement ? e.target : null;

    // Ctrl+S / Cmd+S -> trigger active Save / Submit button
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      const root = getOpenModalRoot() ?? document.querySelector<HTMLElement>('main') ?? document.body;
      const saveBtn = Array.from(root.querySelectorAll<HTMLButtonElement>(SAVE_BUTTON_SELECTOR)).find(
        isVisibleElement
      );
      if (saveBtn) {
        e.preventDefault();
        saveBtn.click();
      }
      return;
    }

    // Ctrl+P / Cmd+P -> print active report / bill
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (options.onPrint) options.onPrint();
      else window.print();
      return;
    }

    // Escape -> close modal / go Home / safe Exit
    if (e.key === 'Escape' && options.onEscape) {
      if (options.onEscape()) e.preventDefault();
      return;
    }

    // F1-F10 quick screen navigation
    if (!e.ctrlKey && !e.altKey && !e.metaKey && /^F([1-9]|10)$/.test(e.key) && options.onFunctionKey) {
      const handled = options.onFunctionKey(e.key);
      if (handled !== false) e.preventDefault();
      return;
    }

    // Alt + letter shortcuts (leaves Alt+M/R/P/K free for TopHeader menus later)
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && options.onAltKey && e.key.length === 1) {
      if (options.onAltKey(e.key.toLowerCase())) e.preventDefault();
      return;
    }

    // Global Enter / Shift+Enter inside forms / modals / main
    if (
      e.key === 'Enter' &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      target &&
      isEditableElement(target) &&
      target.dataset.enterCustom !== 'true'
    ) {
      const tag = target.tagName;
      if (tag === 'TEXTAREA' && (e.shiftKey || target.dataset.allowNewline === 'true')) return;
      if (target instanceof HTMLInputElement && target.type === 'password' && !e.shiftKey) return;

      const scope =
        target.closest('form') ??
        getOpenModalRoot() ??
        document.querySelector<HTMLElement>('main');
      if (scope && moveFieldFocus(target, scope, e.shiftKey ? -1 : 1)) {
        e.preventDefault();
      }
      return;
    }

    handleTableOrNavKeys(e, target);
  };

  window.addEventListener('click', onClickRow);
  window.addEventListener('keydown', onKeyDown);
  return () => {
    window.removeEventListener('click', onClickRow);
    window.removeEventListener('keydown', onKeyDown);
  };
}
