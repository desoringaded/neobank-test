import { exitSheet } from './motion.js';

const rows = {
  ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  number: ['1234567890', '@._-+()/:', '!?&%#,=']
};
function canEdit(field) {
  return field?.matches?.('textarea, input:not([type]), input:is([type=search],[type=text],[type=tel],[type=password])')
    && !field.readOnly && !field.disabled && field.inputMode !== 'none';
}

// The device mockup on desktop has no system keyboard. Its regular text
// fields continue to support paste, selection and the physical keyboard.
export function installKeyboard(screen) {
  const desktop = matchMedia('(pointer: fine)');
  const keyboard = document.createElement('div');
  keyboard.className = 'search-keyboard';
  keyboard.setAttribute('role', 'group');
  keyboard.setAttribute('aria-label', 'Экранная клавиатура');
  keyboard.hidden = true;
  keyboard.inert = true;
  screen.append(keyboard);

  const actionBar = document.createElement('div');
  actionBar.className = 'keyboard-action-bar';
  const actionButton = document.createElement('button');
  actionButton.className = 'keyboard-action-button';
  actionButton.type = 'button';
  actionBar.append(actionButton);
  let input, originalAction, visibleTarget, closing;
  let locale = 'ru', numeric = false, shift = false, decimal = false;

  function render() {
    const key = (value, label = value, accessibleName = label, modifier = '') =>
      `<button type="button" class="${modifier}" tabindex="-1" data-key="${value}" aria-label="${accessibleName}">${label}</button>`;
    if (decimal) {
      keyboard.dataset.layout = 'decimal';
      keyboard.innerHTML = ['123', '456', '789', ',0'].map((row, index) =>
        '<div class="search-keys">' + Array.from(row, value => key(value)).join('') +
          (index === 3 ? key('delete','⌫','Удалить символ','key-control') : '') + '</div>').join('');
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
      ${key('space', 'Пробел', 'Пробел', 'key-space')}</div>`;
  }

  function keepVisible() {
    if (!input || !visibleTarget?.isConnected) return;
    visibleTarget.scrollIntoView({ block:'nearest', inline:'nearest' });
  }

  function placeAction(keyboardVisible) {
    const host = input?.closest('.overlay, .bank-flow-sheet');
    let action;
    if (host && keyboardVisible) {
      action = input.form?.querySelector('button:is([type=submit], :not([type])):not([hidden])')
        || input.closest('[data-cx-view]')?.querySelector('[data-keyboard-action]');
    }
    if (action !== originalAction) {
      const previous = originalAction;
      originalAction = action;
      previous?.removeAttribute('data-keyboard-docked');
      if (action) {
        if (actionBar.parentElement !== host) host.append(actionBar);
        action.setAttribute('data-keyboard-docked', '');
      } else {
        if (document.activeElement === actionButton && previous?.isConnected && !previous.closest('[hidden], [inert]')) {
          previous.focus({ preventScroll:true });
        }
        actionBar.remove();
      }
    }
    if (!action) return;
    const disabled = action.matches(':disabled');
    if (actionButton.disabled !== disabled) actionButton.disabled = disabled;
    const text = action.getAttribute('aria-label') || action.textContent.trim();
    if (actionButton.textContent !== text) actionButton.textContent = text;
  }

  function updateViewport() {
    const viewport = window.visualViewport;
    const bounds = screen.getBoundingClientRect();
    const covered = input && !desktop.matches && viewport?.scale === 1
      ? bounds.bottom - viewport.height - viewport.offsetTop : 0;
    const inset = bounds.height && covered > 1 ? covered * screen.clientHeight / bounds.height : 0;
    screen.style.setProperty('--native-keyboard-inset', inset + 'px');
    screen.classList.toggle('has-native-keyboard', inset > 0);
    placeAction(Boolean(input) && (desktop.matches || inset > 0));
    if (input && (desktop.matches || inset)) requestAnimationFrame(keepVisible);
  }

  function hide() {
    if (!input) return;
    input = null;
    visibleTarget = null;
    updateViewport();
    if (keyboard.inert) return;
    keyboard.inert = true;
    screen.classList.remove('has-search-keyboard');
    closing = exitSheet(keyboard);
    if (closing) closing.finished.then(() => { if (!input) keyboard.hidden = true; }, () => {});
    else keyboard.hidden = true;
  }

  function show(field) {
    if (!canEdit(field) || input === field) return;
    input = field;
    visibleTarget = field;
    if (!desktop.matches) { updateViewport(); return; }
    closing?.cancel();
    keyboard.inert = false;
    decimal = ['decimal','numeric','tel'].includes(field.inputMode) || field.type === 'tel';
    numeric = false;
    shift = false;
    render();
    keyboard.hidden = false;
    screen.classList.add('has-search-keyboard');
    updateViewport();
  }

  screen.addEventListener('focusin', event => show(event.target));
  screen.addEventListener('click', event => {
    if (event.target === document.activeElement && !input) show(event.target);
  });
  screen.addEventListener('focusout', event => {
    if (event.target !== input && event.target !== actionButton) return;
    if (event.relatedTarget === actionButton || event.relatedTarget === input) return;
    if (!canEdit(event.relatedTarget)) hide();
  });
  desktop.addEventListener('change', () => { hide(); show(document.activeElement); });
  window.visualViewport?.addEventListener('resize', updateViewport);
  window.visualViewport?.addEventListener('scroll', updateViewport);
  screen.addEventListener('transitionend', event => {
    if (event.propertyName === 'bottom' && event.target.matches('.overlay, .bank-flow-sheet')) keepVisible();
  });
  new MutationObserver(() => {
    if (input && (!input.isConnected || input.closest('[hidden], [inert]'))) hide();
    else if (input) placeAction(desktop.matches || screen.classList.contains('has-native-keyboard'));
  }).observe(screen, { subtree:true, childList:true, attributes:true, attributeFilter:['hidden','inert','disabled'] });
  screen.addEventListener('keydown', event => {
    if (!input || !desktop.matches || event.key !== 'Escape' || (event.target !== input && event.target !== actionButton)) return;
    event.preventDefault();
    event.stopPropagation();
    input.blur();
    hide();
  });
  actionBar.addEventListener('pointerdown', event => event.preventDefault());
  actionButton.addEventListener('click', () => {
    if (!originalAction?.isConnected) return;
    const region = originalAction.closest('form, [data-cx-view]');
    originalAction.click();
    if (!input?.isConnected) return;
    const statuses = region?.querySelectorAll('[role=status]');
    const error = statuses && [...statuses].findLast(status => status.textContent.trim());
    visibleTarget = error || input;
    requestAnimationFrame(keepVisible);
  });
  keyboard.addEventListener('pointerdown', event => event.preventDefault());
  keyboard.addEventListener('click', event => {
    const value = event.target.closest('[data-key]')?.dataset.key;
    if (!input || !value) return;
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
  screen.addEventListener('input', event => { if (event.target === input) visibleTarget = input; });
  show(document.activeElement);
}
