export function selectName(input: HTMLInputElement | null | undefined) {
  if (!input) return;
  if (input.ownerDocument.activeElement !== input) input.focus({ preventScroll: true });
  input.setSelectionRange(0, input.value.length, 'backward');
  input.scrollLeft = 0;
}
