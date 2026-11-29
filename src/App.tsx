import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Coffee, Download, Layers3, Plus, RotateCcw, Shield, Wallet, X } from 'lucide-react'
import { accounts, formatCompact, formatMoney, initialLedger, parseAmount, recipients, bloomLevel, type Account, type AccountId, type Entry, type Ledger, type Operation, type Screen } from './bank'
import { FlowerScene, type SceneEvent } from './Terrarium'
import { flowerUrl } from './model'

const operationInfo = {
  deposit: { title: 'Пополнить счёт', action: 'Пополнить', done: 'Счёт пополнен', direction: '+', options: [1000, 5000, 10000] },
  transfer: { title: 'Перевести деньги', action: 'Перевести', done: 'Перевод выполнен', direction: '−', options: [1000, 5000, 10000] },
}

type Receipt = { id: number; type: Operation; amount: number; growth: number }
type Commit = { type: Operation; amount: number; recipient: (typeof recipients)[number] }
const defaultAccount: AccountId = 'savings'
const accountIcons = { daily: Wallet, savings: Layers3, reserve: Shield }

function AccountSelector({ account, choose }: { account: Account; choose: (id: AccountId) => void }) {
  return <label className="account-selector">
    <span aria-hidden="true">•• {account.digits}</span>
    <ChevronDown size={13} aria-hidden="true" />
    <select value={account.id} onChange={event => choose(event.target.value as AccountId)} aria-label="Выбрать счёт">
      {accounts.map(item => <option value={item.id} key={item.id}>{item.name} ·· {item.digits}</option>)}
    </select>
  </label>
}

function AccountCarousel({ account, ledger, choose }: { account: Account; ledger: Ledger; choose: (id: AccountId) => void }) {
  const track = useRef<HTMLDivElement>(null)
  const selected = useRef(account.id)
  const settle = useRef(0)
  const slide = useRef(0)
  const initialized = useRef(false)
  const chooseAccount = useRef(choose)
  chooseAccount.current = choose
  selected.current = account.id

  function stopSlide() {
    cancelAnimationFrame(slide.current)
    slide.current = 0
    if (track.current) delete track.current.dataset.sliding
  }

  function centerTrack(animate: boolean) {
    const element = track.current!
    const card = element.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!
    const left = card.offsetLeft - (element.clientWidth - card.offsetWidth) / 2
    const from = element.scrollLeft
    const distance = left - from
    stopSlide()
    if (Math.abs(distance) <= 1) return
    if (!animate) {
      element.scrollLeft = left
      return
    }
    const duration = Math.min(760, Math.max(390, Math.abs(distance) * 1.8))
    const start = performance.now()
    element.dataset.sliding = ''
    function advance(now: number) {
      const time = Math.min((now - start) / duration, 1)
      const eased = time ** 3 * (time * (6 * time - 15) + 10)
      element.scrollLeft = from + distance * eased
      if (time === 1) stopSlide()
      else slide.current = requestAnimationFrame(advance)
    }
    slide.current = requestAnimationFrame(advance)
  }

  useLayoutEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.clearTimeout(settle.current)
    centerTrack(initialized.current && !prefersReducedMotion)
    initialized.current = true
  }, [account.id])

  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => centerTrack(false))
    observer.observe(track.current!)
    return () => {
      observer.disconnect()
      window.clearTimeout(settle.current)
      stopSlide()
    }
  }, [])

  function settleAccount() {
    const element = track.current!
    if (slide.current) return
    const center = element.scrollLeft + element.clientWidth / 2
    const cards = Array.from(element.querySelectorAll('button'))
    const distance = (card: HTMLButtonElement) => Math.abs(card.offsetLeft + card.offsetWidth / 2 - center)
    const nearest = cards.reduce((closest, card) => distance(card) < distance(closest) ? card : closest)
    const id = nearest.value as AccountId
    if (id !== selected.current) chooseAccount.current(id)
  }

  return <div className="account-carousel" ref={track} role="group" aria-label="Мои счета"
    onScrollEnd={settleAccount}
    onScroll={event => {
      if ('onscrollend' in event.currentTarget) return
      window.clearTimeout(settle.current)
      settle.current = window.setTimeout(settleAccount, 150)
    }}
    onPointerDown={stopSlide} onWheel={stopSlide}>
    {accounts.map(item => {
      const Icon = accountIcons[item.id]
      return <button key={item.id} type="button" value={item.id} aria-pressed={account.id === item.id} className="account-card" onClick={() => {
        window.clearTimeout(settle.current)
        if (account.id === item.id) centerTrack(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        else choose(item.id)
      }}>
        <span className="account-card-head"><Icon size={17} strokeWidth={1.65} aria-hidden="true" /><span>{item.name}</span><span>•• {item.digits}</span></span>
        <strong className="account-card-balance">{formatMoney(ledger[item.id].balance)}</strong>
      </button>
    })}
  </div>
}

function Device({ children, operation = false }: { children: ReactNode; operation?: boolean }) {
  return <main className="device-stage">
    <div className="phone-frame" aria-label="Интерактивный макет iPhone">
      <img className="phone-shell" src={`${import.meta.env.BASE_URL}iphone-15-pro.webp`} alt="" aria-hidden="true" width="332" height="680" />
      <div className={operation ? 'phone-viewport phone-display phone-display-operation' : 'phone-viewport phone-display'}>
        <div className="status-bar-info" aria-hidden="true">
          <time>9:41</time>
          <div className="status-glyphs">
            <span className="status-signal"><i /><i /><i /><i /></span>
            <span className="status-wifi"><i /></span>
            <span className="status-battery"><i /></span>
          </div>
        </div>
        {children}
      </div>
    </div>
  </main>
}

function ActivityRow({ item }: { item: Entry }) {
  const Icon = item.kind === 'purchase' ? Coffee : item.kind === 'transfer' ? ArrowUpRight : ArrowDownLeft
  return <li className="activity-row">
    <span className="activity-icon"><Icon size={15} strokeWidth={1.7} /></span>
    <span className="activity-name"><strong>{item.name}</strong><small>{item.detail}</small></span>
    <span className={item.amount > 0 ? 'positive' : undefined}>{item.amount > 0 ? '+' : '−'}{formatMoney(Math.abs(item.amount))}</span>
  </li>
}

function ActionButton({ operation, onClick }: { operation: Operation; onClick: () => void }) {
  const Icon = operation === 'deposit' ? Plus : ArrowUpRight
  return <button type="button" className={'flower-action flower-action-' + operation} onClick={onClick}>
    <span className="flower-action-icon"><Icon size={21} strokeWidth={1.65} aria-hidden="true" /></span>
    <span>{operationInfo[operation].action}</span>
  </button>
}

function OperationForm({ operation, account, balance, close, confirm, closing }: { operation: Operation; account: Account; balance: number; close: () => void; confirm: (commit: Commit) => void; closing: boolean }) {
  const [input, setInput] = useState('')
  const [recipient, setRecipient] = useState<(typeof recipients)[number]>(recipients[0])
  const [touched, setTouched] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const info = operationInfo[operation]
  const amount = parseAmount(input)
  const error = (input || touched) && !amount ? 'Укажите сумму от 0,01 ₽ с точностью до копеек.' : amount != null && operation === 'transfer' && amount > balance ? 'Недостаточно средств на счёте.' : ''
  const afterBalance = balance + (operation === 'deposit' ? 1 : -1) * (amount ?? 0)
  const growth = Math.max(0, bloomLevel(afterBalance) - bloomLevel(balance))

  useLayoutEffect(() => {
    if (closing) return
    setInput('')
    setRecipient(recipients[0])
    setTouched(false)
    title.current?.focus({ preventScroll: true })
  }, [closing])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    if (error || amount == null) return
    confirm({ type: operation, amount, recipient })
  }

  return <form className="operation-sheet" onSubmit={submit} aria-labelledby="operation-title" data-closing={closing || undefined} inert={closing}>
    <div className="sheet-handle" />
    <div className="operation-head">
      <div><span>{account.name} ·· {account.digits}</span><h2 id="operation-title" tabIndex={-1} ref={title}>{info.title}</h2></div>
      <button className="icon-button close-button" type="button" onClick={close} aria-label="Закрыть операцию"><X size={18} /></button>
    </div>
    {operation === 'transfer' ? <div className="form-source">
      <span className="source-avatar">{recipient.initials}</span>
      <label><small>Получатель</small><select aria-label="Получатель" value={recipient.id} onChange={event => setRecipient(recipients.find(item => item.id === event.target.value) ?? recipients[0])}>{recipients.map(item => <option key={item.id} value={item.id}>{item.name} ·· {item.digits}</option>)}</select></label>
      <ChevronDown size={13} aria-hidden="true" />
    </div> : <div className="form-source">
      <span className="source-avatar"><ArrowDownLeft size={16} /></span><div><small>Откуда</small><strong>Демо-карта ·· 4582</strong></div>
    </div>}
    <label className="amount-field">Сумма <span><input aria-label="Сумма" aria-invalid={Boolean(error)} aria-describedby={error ? 'amount-error' : 'amount-context'} value={input} inputMode="decimal" autoComplete="off" placeholder="0" maxLength={13} onChange={event => setInput(event.target.value)} /> ₽</span></label>
    <div className="presets" aria-label="Быстрые суммы">
      {info.options.map(value => <button type="button" key={value} aria-pressed={amount === value * 100} onClick={() => setInput(String(value))}>{formatCompact(value * 100)}</button>)}
    </div>
    <div className="operation-message">
      {error ? <span id="amount-error" role="alert">{error}</span> : <span id="amount-context">{operation === 'transfer' ? 'Перевод без комиссии' : growth ? 'Бутон раскроется сильнее' : 'Мгновенное пополнение'}</span>}
    </div>
    <button className="bank-action form-submit" type="submit">{info.action}{amount && !error ? ' ' + formatMoney(amount) : ''}<ArrowRight size={17} /></button>
  </form>
}

function Phone({ account, choose, ledger, screen, navigate, confirm, receipt, sceneEvent, clearReceipt, reset }: {
  account: Account; choose: (id: AccountId) => void; ledger: Ledger; screen: Screen; navigate: (screen: Screen) => void; confirm: (commit: Commit) => void; receipt: Receipt | null; sceneEvent: SceneEvent | null; clearReceipt: () => void; reset: () => void
}) {
  const data = ledger[account.id]
  const [showAll, setShowAll] = useState(false)
  const [retainedOperation, setRetainedOperation] = useState<Operation | null>(null)
  const actionGroup = useRef<HTMLDivElement>(null)
  const previousScreen = useRef<Screen>('home')
  const isHome = screen === 'home'
  const operation = isHome ? retainedOperation : screen

  useLayoutEffect(() => {
    if (screen !== 'home') {
      setRetainedOperation(screen)
      return
    }
    if (!retainedOperation) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRetainedOperation(null)
      return
    }
    const timer = window.setTimeout(() => setRetainedOperation(null), 440)
    return () => window.clearTimeout(timer)
  }, [screen, retainedOperation])

  useEffect(() => {
    if (screen === 'home' && previousScreen.current !== 'home') {
      actionGroup.current?.querySelector<HTMLButtonElement>('.flower-action-' + previousScreen.current)?.focus({ preventScroll: true })
    }
    previousScreen.current = screen
  }, [screen])

  useEffect(() => { setShowAll(false) }, [account.id])

  return <Device operation={!isHome}>
    <div className="bank-scroll bank-home" inert={!isHome}>
      <div className="bank-scene">
        <FlowerScene account={account.id} level={bloomLevel(data.balance)} focus={!isHome} event={sceneEvent} label={account.garden} interactive={isHome} />
        <div className="flower-actions" ref={actionGroup}>
          <ActionButton operation="deposit" onClick={() => navigate('deposit')} />
          <ActionButton operation="transfer" onClick={() => navigate('transfer')} />
        </div>
        {receipt && <div className="receipt" key={receipt.id} role="status"><span className="receipt-icon"><Check size={16} /></span><div><strong>{operationInfo[receipt.type].done}</strong><small>{operationInfo[receipt.type].direction}{formatMoney(receipt.amount)}{receipt.growth > 0 ? ' · Бутон раскрылся' : ''}</small></div><button className="icon-button" aria-label="Скрыть уведомление" onClick={clearReceipt}><X size={14} /></button></div>}
      </div>
      <AccountCarousel account={account} ledger={ledger} choose={choose} />
      <div className="bank-bottom" inert={!isHome}>
        <section className="activity" aria-label="Последние операции">
          <div className="activity-head">
            <h2>История</h2>
            <div className="activity-actions">
              <button type="button" aria-label="Сбросить демо" title="Сбросить демо" onClick={reset}><RotateCcw size={14} /></button>
              {data.activity.length > 2 && <button type="button" onClick={() => setShowAll(value => !value)} aria-expanded={showAll} aria-label={showAll ? 'Свернуть историю' : 'Показать все операции'}>{showAll ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>}
            </div>
          </div>
          <ul>{data.activity.slice(0, showAll ? undefined : 2).map(item => <ActivityRow key={item.id} item={item} />)}</ul>
        </section>
      </div>
    </div>
    {operation && <OperationForm key={operation} operation={operation} account={account} balance={data.balance} close={() => navigate('home')} confirm={confirm} closing={isHome} />}
  </Device>
}

function Studio({ account, choose, close }: { account: Account; choose: (id: AccountId) => void; close: () => void }) {
  return <Device>
    <div className="bank-scroll studio">
      <div className="bank-header">
        <button className="icon-button" type="button" onClick={close} aria-label="К прототипу"><ArrowLeft size={17} /></button>
        <h1>3D-объект</h1>
        <AccountSelector account={account} choose={choose} />
      </div>
      <div className="studio-object">
        <FlowerScene account={account.id} level={7} studio label={account.garden} interactive />
      </div>
      <div className="studio-controls">
        <a className="bank-action glass" href={flowerUrl} download="garden-flower.glb"><Download size={16} />Скачать GLB</a>
      </div>
    </div>
  </Device>
}

function getView() { return new URLSearchParams(window.location.search).get('view') === 'studio' }

export function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [selected, setSelected] = useState<AccountId>(defaultAccount)
  const [ledger, setLedger] = useState(initialLedger)
  const [isStudio, setStudio] = useState(getView)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [sceneEvent, setSceneEvent] = useState<SceneEvent | null>(null)
  const sequence = useRef(0)
  const processing = useRef(false)
  const account = accounts.find(item => item.id === selected)!

  function navigate(next: Screen) {
    if (next !== 'home') processing.current = false
    setScreen(next)
    setReceipt(null)
    setSceneEvent(null)
  }
  function choose(id: AccountId) {
    if (selected === id) return
    setSelected(id)
    navigate('home')
  }
  function changeView(studio: boolean) {
    const url = new URL(window.location.href)
    if (studio) url.searchParams.set('view', 'studio')
    else url.searchParams.delete('view')
    window.history.pushState(null, '', url)
    setStudio(studio)
    navigate('home')
  }
  function reset() {
    setLedger(initialLedger())
    setSelected(defaultAccount)
    navigate('home')
  }
  function confirm({ type, amount, recipient }: Commit) {
    const before = ledger[selected].balance
    if (processing.current || amount <= 0 || (type === 'transfer' && amount > before)) return
    processing.current = true
    const id = ++sequence.current
    const delta = type === 'deposit' ? amount : -amount
    const after = before + delta
    setLedger(previous => ({
      ...previous,
      [selected]: {
        balance: after,
        activity: [{ id: 'event-' + id, name: type === 'deposit' ? 'Пополнение счёта' : recipient.name, detail: 'Только что', amount: delta, kind: type }, ...previous[selected].activity],
      },
    }))
    setScreen('home')
    setReceipt({ id, type, amount, growth: Math.max(0, bloomLevel(after) - bloomLevel(before)) })
    setSceneEvent({ type, sequence: id, before: bloomLevel(before), after: bloomLevel(after) })
  }

  useEffect(() => {
    const syncView = () => { setStudio(getView()); setScreen('home'); setReceipt(null); setSceneEvent(null) }
    window.addEventListener('popstate', syncView)
    return () => window.removeEventListener('popstate', syncView)
  }, [])

  useEffect(() => {
    if (screen === 'home') return
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') navigate('home') }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [screen])

  useEffect(() => {
    if (!receipt) return
    const timer = window.setTimeout(() => setReceipt(null), 5000)
    return () => window.clearTimeout(timer)
  }, [receipt])

  if (isStudio) return <Studio account={account} choose={choose} close={() => changeView(false)} />
  return <Phone account={account} choose={choose} ledger={ledger} screen={screen} navigate={navigate} confirm={confirm} receipt={receipt} sceneEvent={sceneEvent} clearReceipt={() => setReceipt(null)} reset={reset} />
}
