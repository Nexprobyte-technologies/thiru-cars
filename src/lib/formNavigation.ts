import type { KeyboardEvent } from 'react';

const NON_ADVANCING_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'file',
  'hidden',
  'image',
  'radio',
  'reset',
  'submit',
]);

/**
 * Pressing Enter inside an enquiry field moves focus to the next field
 * instead of submitting the whole form.
 */
export function focusNextFieldOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (
    event.key !== 'Enter' ||
    event.shiftKey ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.nativeEvent.isComposing
  ) {
    return;
  }

  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const tagName = target.tagName.toLowerCase();
  if (tagName === 'textarea' || tagName === 'button' || tagName === 'select') return;

  if (target instanceof HTMLInputElement && NON_ADVANCING_INPUT_TYPES.has(target.type)) {
    return;
  }

  event.preventDefault();

  const fields = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      'input, select, textarea, button[type="submit"]'
    )
  ).filter((field) => {
    if (field.hasAttribute('disabled') || field.getAttribute('type') === 'hidden') return false;
    if (field instanceof HTMLInputElement && NON_ADVANCING_INPUT_TYPES.has(field.type)) return false;
    return true;
  });

  const currentIndex = fields.indexOf(target);
  if (currentIndex === -1) return;

  const nextField = fields[currentIndex + 1];
  if (nextField) {
    nextField.focus();
    nextField.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}
