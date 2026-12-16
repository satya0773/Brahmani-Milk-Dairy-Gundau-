import type React from 'react';

const FOCUSABLE_FIELD_SELECTOR =
  'input:not([type="hidden"]):not([disabled]):not([readonly]):not([data-enter-skip="true"]), select:not([disabled]):not([data-enter-skip="true"]), textarea:not([disabled]):not([readonly]):not([data-enter-skip="true"])';

function isVisibleElement(el: HTMLElement): boolean {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

/**
 * Moves keyboard focus to the next visible form field from top to bottom when Enter is pressed.
 * - Ignores Shift+Enter (so users can still insert newlines inside multi-line textareas if needed).
 * - If already on the final field, moves focus to `finalTargetEl` (e.g. Save button) if provided.
 */
export function handleFormEnterNavigation(
  e: React.KeyboardEvent<HTMLElement>,
  containerEl: HTMLElement | null,
  finalTargetEl?: HTMLElement | null
): boolean {
  if (
    e.key !== 'Enter' ||
    e.shiftKey ||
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
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') {
    return false;
  }

  // Respect fields that have custom Enter handling (e.g., Code lookup or SMS template editor)
  if (target.dataset.enterCustom === 'true') {
    return false;
  }

  // Allow Enter inside multi-line template textareas when explicitly opted out
  if (tag === 'TEXTAREA' && target.dataset.allowNewline === 'true') {
    return false;
  }

  const fields = Array.from(
    containerEl.querySelectorAll<HTMLElement>(FOCUSABLE_FIELD_SELECTOR)
  ).filter(isVisibleElement);

  const currentIdx = fields.indexOf(target);
  if (currentIdx === -1) return false;

  e.preventDefault();

  const nextField = fields[currentIdx + 1];
  if (nextField) {
    nextField.focus();
    if (
      nextField instanceof HTMLInputElement &&
      nextField.type !== 'checkbox' &&
      nextField.type !== 'radio' &&
      nextField.type !== 'date'
    ) {
      nextField.select();
    }
    return true;
  }

  if (finalTargetEl && isVisibleElement(finalTargetEl)) {
    finalTargetEl.focus();
    return true;
  }

  return false;
}
