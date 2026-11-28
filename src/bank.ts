export type Screen = 'home' | 'deposit' | 'transfer'
export type Operation = Exclude<Screen, 'home'>
export type CurrencyAmount = number

export const accounts = [
  { id: 'daily', name: 'Основной', digits: '2048', initial: 2485050, accent: '#d7ef9b', garden: 'Зелёный сад' },
  { id: 'savings', name: 'Накопления', digits: '6180', initial: 4270000, accent: '#d1b9ff', garden: 'Лиловый сад' },
  { id: 'reserve', name: 'Резерв', digits: '9031', initial: 895000, accent: '#f5c493', garden: 'Янтарный сад' },
] as const

export type Account = (typeof accounts)[number]
export type AccountId = Account['id']
export type Entry = { id: string; name: string; detail: string; amount: CurrencyAmount; kind: 'deposit' | 'transfer' | 'purchase' }
export type Ledger = Record<AccountId, { balance: CurrencyAmount; activity: Entry[] }>

export const recipients = [
  { id: 'mila', name: 'Мила Соколова', digits: '4402', initials: 'МС' },
  { id: 'anton', name: 'Антон Беляев', digits: '1805', initials: 'АБ' },
] as const

export function initialLedger(): Ledger {
  return {
    daily: { balance: accounts[0].initial, activity: [{ id: 'coffee', name: 'Кофейня «Зёрна»', detail: 'Сегодня', amount: -52000, kind: 'purchase' }, { id: 'salary', name: 'Пополнение счёта', detail: 'Вчера', amount: 1250000, kind: 'deposit' }] },
    savings: { balance: accounts[1].initial, activity: [{ id: 'savings-in', name: 'Пополнение счёта', detail: 'Вчера', amount: 500000, kind: 'deposit' }] },
    reserve: { balance: accounts[2].initial, activity: [{ id: 'reserve-in', name: 'Пополнение счёта', detail: 'Вчера', amount: 250000, kind: 'deposit' }] },
  }
}

const amountFormatter = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integerFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
export function formatMoney(amount: CurrencyAmount) { return `${amountFormatter.format(amount / 100)} ₽` }
export function formatCompact(amount: CurrencyAmount) { return `${integerFormatter.format(amount / 100)} ₽` }
export function parseAmount(value: string): CurrencyAmount | null {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(normalized)) return null
  const [rubles, kopecks = ''] = normalized.split('.')
  const total = Number(rubles) * 100 + Number(kopecks.padEnd(2, '0'))
  return total > 0 ? total : null
}

export function shootCount(balance: CurrencyAmount) {
  if (balance <= 0) return 0
  return Math.min(7, Math.ceil(balance / 600000))
}

export const screens = [
  { id: 'home', number: '01', title: 'Главная', hint: 'Баланс и сад', heading: 'Деньги', accent: 'растут.', description: 'У каждого счёта свой сад. Баланс, быстрые действия и последние операции видны сразу, а состояние растения меняется вместе со счётом.' },
  { id: 'deposit', number: '02', title: 'Пополнение', hint: 'Новый росток', heading: 'Дайте саду', accent: 'вырасти.', description: 'Пополните выбранный счёт. Камера приблизится к стеблю, и вы увидите, как баланс даёт жизнь новым побегам.' },
  { id: 'transfer', number: '03', title: 'Перевод', hint: 'Падение лепестка', heading: 'Делитесь', accent: 'легко.', description: 'Выберите получателя и сумму. После перевода баланс обновится, а лепесток плавно опустится в саду.' },
] as const
