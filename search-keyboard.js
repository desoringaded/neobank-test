import { exitSheet } from './motion.js';

const rows = {
  ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  number: ['1234567890', '@._-+()/:', '!?&%#,=']
};

// The device mockup on desktop has no system keyboard. Its regular text
// fields continue to support paste, selection and the physical keyboard.
export function installSearchKeyboard(screen) {
  const desktop = matchMedia('(pointer: fine)');
  const keyboard = document.createElement('div');
  keyboard.className = 'search-keyboard';
  keyboard.setAttribute('role', 'group');
  keyboard.setAttribute('aria-label', 'Экранная клавиатура');
  keyboard.hidden = true;
  screen.append(keyboard);
  let input, locale = 'ru', numeric = false, shift = false, decimal = false, closing;

  function render() {
    const key = (value, label = value, accessibleName = label, modifier = '') =>
      `<button type="button" class="${modifier}" tabindex="-1" data-key="${value}" aria-label="${accessibleName}">${label}</button>`;
    if (decimal) {
      keyboard.dataset.layout = 'decimal';
      keyboard.innerHTML = ['123', '456', '789', ',0'].map((row, index) =>
        '<div class="search-keys">' + Array.from(row, value => key(value)).join('') +
          (index === 3 ? key('delete','⌫','Удалить символ','key-control') : '') + '</div>').join('') +
        '<div class="search-keys search-keyboard-tools">' + key('done','Готово','Свернуть клавиатуру','key-done') + '</div>';
      return;
    }
    keyboard.dataset.layout = 'text';
    keyboard.innerHTML = rows[numeric ? 'number' : locale].map((row, index) => {
      const letters = Array.from(shift ? row.toUpperCase() : row, letter => key(letter)).join('');
      const controls = index === 2 ? key('delete', '⌫', 'Удалить символ', 'key-control') : '';
      return `<div class="search-keys">${index === 2 && !numeric ? key('shift','⇧','Верхний регистр', 'key-control') : ''}${letters}${controls}</div>`;
    }).join('') + `<div class="search-keys search-keyboard-tools">
      ${key('numbers', numeric ? 'АБВ' : '123', numeric ? 'Буквы' : 'Цифры и знаки', 'key-control')}
      ${key('language', locale === 'ru' ? 'RU' : 'EN', 'Сменить раскладку', 'key-control')}
      ${key('space', 'Пробел', 'Пробел', 'key-space')}
      ${key('done', 'Готово', 'Свернуть клавиатуру', 'key-done')}</div>`;
  }

  function hide() {
    if (!input) return;
    input = null;
    keyboard.inert = true;
    screen.classList.remove('has-search-keyboard');
    closing = exitSheet(keyboard);
    if (closing) closing.finished.then(() => { if (!input) keyboard.hidden = true; }, () => {});
    else keyboard.hidden = true;
  }

  function show(field) {
    if (!desktop.matches || !field.matches?.('textarea,input:not([type]),input:is([type=search],[type=text],[type=tel],[type=password])') ||
        field.readOnly || field.disabled || field.inputMode === 'none') return;
    if (input === field && !keyboard.hidden) return;
    closing?.cancel();
    input = field;
    keyboard.inert = false;
    decimal = ['decimal','numeric','tel'].includes(field.inputMode) || field.type === 'tel';
    numeric = false;
    shift = false;
    render();
    keyboard.hidden = false;
    screen.classList.add('has-search-keyboard');
    requestAnimationFrame(() => {
      if (input !== field || !field.getBoundingClientRect) return;
      if (field.getBoundingClientRect().bottom + 12 > keyboard.getBoundingClientRect().top) field.scrollIntoView?.({ block:'center' });
    });
  }

  screen.addEventListener('focusin', event => show(event.target));
  screen.addEventListener('click', event => {
    if (event.target === document.activeElement && !input) show(event.target);
  });
  screen.addEventListener('focusout', event => { if (event.target === input && !keyboard.contains(event.relatedTarget)) hide(); });
  desktop.addEventListener('change', hide);
  new MutationObserver(() => {
    if (input && (!input.isConnected || input.closest('[hidden], [inert]'))) hide();
  }).observe(screen, { subtree:true, childList:true, attributes:true, attributeFilter:['hidden','inert'] });
  screen.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.target !== input) return;
    event.preventDefault();
    event.stopPropagation();
    input.blur();
    hide();
  });
  keyboard.addEventListener('pointerdown', event => event.preventDefault());
  keyboard.addEventListener('click', event => {
    const value = event.target.closest('[data-key]')?.dataset.key;
    if (!input || !value) return;
    if (value === 'done') { input.blur(); hide(); return; }
    if (value === 'language') { locale = locale === 'ru' ? 'en' : 'ru'; numeric = false; render(); return; }
    if (value === 'numbers') { numeric = !numeric; render(); return; }
    if (value === 'shift') { shift = !shift; render(); return; }
    const { selectionStart, selectionEnd } = input;
    const deleting = value === 'delete';
    if (!deleting && input.maxLength >= 0 && input.value.length - (selectionEnd - selectionStart) >= input.maxLength) return;
    const start = deleting && selectionStart === selectionEnd ? Math.max(0, selectionStart - 1) : selectionStart;
    input.setRangeText(deleting ? '' : value === 'space' ? ' ' : value, start, selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles:true }));
    if (shift) { shift = false; render(); }
  });
  show(document.activeElement);
}
