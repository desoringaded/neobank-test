const rows = {
  ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  number: ['1234567890', '@._-+()/:', '!?&%#,=']
};

// The device mockup on desktop has no system keyboard. Search still uses a
// standard input, including paste, selection and the physical keyboard.
export function installSearchKeyboard(screen) {
  const desktop = matchMedia('(pointer: fine)');
  const keyboard = document.createElement('div');
  keyboard.className = 'search-keyboard';
  keyboard.setAttribute('role', 'group');
  keyboard.setAttribute('aria-label', 'Экранная клавиатура');
  keyboard.hidden = true;
  screen.append(keyboard);
  let input, locale = 'ru', numeric = false, shift = false;

  function render() {
    const key = (value, label = value, accessibleName = label, modifier = '') =>
      `<button type="button" class="${modifier}" tabindex="-1" data-key="${value}" aria-label="${accessibleName}">${label}</button>`;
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
    input = null;
    keyboard.hidden = true;
    screen.classList.remove('has-search-keyboard');
  }

  function show(field) {
    if (!desktop.matches || !field.matches?.('input[type="search"]') || field.readOnly || field.disabled) return;
    input = field;
    numeric = false;
    shift = false;
    render();
    keyboard.hidden = false;
    screen.classList.add('has-search-keyboard');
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
    const start = deleting && selectionStart === selectionEnd ? Math.max(0, selectionStart - 1) : selectionStart;
    input.setRangeText(deleting ? '' : value === 'space' ? ' ' : value, start, selectionEnd, 'end');
    input.dispatchEvent(new Event('input', { bubbles:true }));
    if (shift) { shift = false; render(); }
  });
}
