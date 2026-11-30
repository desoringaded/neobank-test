import { bank, bankTransaction } from './bank-state.js';

const steps = [1, 5, 10];
const money = new Intl.NumberFormat('ru-RU', { minimumFractionDigits:2, maximumFractionDigits:2 });

function settings(state) {
  const saved = state.autosavings;
  return { enabled: saved?.enabled === true, step: steps.includes(saved?.step) ? saved.step : 1 };
}

export function autoSavingsView() {
  const { enabled, step } = settings(bank);
  return `<div class="auto-savings-intro">
    <div class="auto-savings-emblem" aria-hidden="true"><svg><use href="#auto-savings"/></svg></div>
    <h2>Округление покупок</h2><p>Разница с каждой демопокупки по QR переводится с основного счёта на накопительный.</p>
  </div>
  <form class="auto-savings-form" data-autosavings>
    <label class="auto-savings-setting"><span><b>Автонакопления</b><small data-auto-state>${enabled ? 'Включены' : 'Выключены'}</small></span>
      <input type="checkbox" role="switch" name="enabled" aria-label="Автонакопления" ${enabled ? 'checked' : ''}><i aria-hidden="true"></i></label>
    <fieldset><legend>Округлять покупку до</legend><div class="auto-savings-steps">${steps.map(value => `<label><input type="radio" name="step" value="${value}" ${value === step ? 'checked' : ''}><span>${value} $</span></label>`).join('')}</div></fieldset>
    <p class="auto-savings-example">Покупка на 12,40 $ округлится до ${money.format(Math.ceil(12.4 / step) * step)} $. Разница поступит в накопления.</p>
    <button class="bank-primary" type="submit">Сохранить</button><small class="auto-savings-feedback" role="status" aria-live="polite"></small>
  </form>`;
}

export function updateAutoSavingsExample(form) {
  const step = Number(form.querySelector('input[name=step]:checked')?.value);
  if (!steps.includes(step)) return;
  form.querySelector('.auto-savings-example').textContent = `Покупка на 12,40 $ округлится до ${money.format(Math.ceil(12.4 / step) * step)} $. Разница поступит в накопления.`;
}

export function saveAutoSavings(form) {
  const enabled = form.querySelector('[name=enabled]').checked;
  const step = Number(form.querySelector('input[name=step]:checked')?.value);
  const status = form.querySelector('[role=status]');
  if (!steps.includes(step)) { status.textContent = 'Выберите шаг округления.'; return; }
  try {
    bankTransaction(draft => { draft.autosavings = { enabled, step }; });
    form.querySelector('[data-auto-state]').textContent = enabled ? 'Включены' : 'Выключены';
    status.textContent = 'Настройки сохранены.';
  } catch (error) {
    status.textContent = error.message || 'Не удалось сохранить настройки.';
  }
}

export function applyPurchaseRoundUp(draft, purchase) {
  if (purchase.kind !== 'payment' || purchase.from !== 'main' || purchase.currency !== 'USD' || purchase.amount >= 0) return;
  const { enabled, step } = settings(draft);
  if (!enabled) return;
  const cents = step * 100;
  const amount = (cents - (-purchase.amount % cents)) % cents;
  const savings = draft.balances.savings + amount;
  if (!amount || amount > draft.balance || !Number.isSafeInteger(savings)) return;
  draft.balance -= amount;
  draft.balances.savings = savings;
  draft.entries.unshift({ id:crypto.randomUUID(), kind:'roundup', name:'Округление покупки', detail:purchase.name,
    accountId:'savings', from:'main', to:'savings', currency:'USD', amount, date:purchase.date });
}
