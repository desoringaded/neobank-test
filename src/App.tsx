import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { ArrowDownLeft, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Coffee, Download, Layers3, Leaf, Plus, RotateCcw, RotateCw, Signal, Wifi, BatteryFull, X } from 'lucide-react'
import { accounts, formatCompact, formatMoney, initialLedger, parseAmount, recipients, screens, shootCount, type Account, type AccountId, type Entry, type Ledger, type Operation, type Screen } from './bank'
import { Terrarium, type SceneEvent } from './Terrarium'

const operationInfo = {
  deposit: { title: 'Пополнить счёт', action: 'Пополнить', done: 'Счёт пополнен', direction: '+', options: [1000, 5000, 10000] },
  transfer: { title: 'Перевести деньги', action: 'Перевести', done: 'Перевод выполнен', direction: '−', options: [1000, 5000, 10000] },
}

type Receipt = { id: number; type: Operation; amount: number; growth: number }
type Commit = { type: Operation; amount: number; recipient: (typeof recipients)[number] }

function Brand() {
  return <span className="brand"><span className="brand-mark" aria-hidden="true"><Leaf size={14} strokeWidth={1.8} /></span>Garden</span>
}

function AccountSelector({ account, choose }: { account: Account; choose: (id: AccountId) => void }) {
  return <div className="account-selector" aria-label="Счета">
    {accounts.map(item => <button type="button" key={item.id} aria-pressed={account.id === item.id} onClick={() => choose(item.id)}><i style={{ '--dot': item.accent } as CSSProperties} />{item.name}</button>)}
  </div>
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
  return <button type="button" className={operation === 'deposit' ? 'bank-action primary' : 'bank-action'} onClick={onClick}><Icon size={17} strokeWidth={1.9} />{operationInfo[operation].action}</button>
}

function OperationForm({ operation, account, balance, close, confirm }: { operation: Operation; account: Account; balance: number; close: () => void; confirm: (commit: Commit) => void }) {
  const [input, setInput] = useState('')
  const [recipient, setRecipient] = useState<(typeof recipients)[number]>(recipients[0])
  const [touched, setTouched] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const info = operationInfo[operation]
  const amount = parseAmount(input)
  const error = (input || touched) && !amount ? 'Укажите сумму от 0,01 ₽ с точностью до копеек.' : amount != null && operation === 'transfer' && amount > balance ? 'Недостаточно средств на счёте.' : ''
  const afterBalance = balance + (operation === 'deposit' ? 1 : -1) * (amount ?? 0)
  const growth = Math.max(0, shootCount(afterBalance) - shootCount(balance))

  useEffect(() => { title.current?.focus({ preventScroll: true }) }, [])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    if (error || amount == null) return
    confirm({ type: operation, amount, recipient })
  }

  return <form className="operation-sheet" onSubmit={submit} aria-labelledby="operation-title">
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
      {error ? <span id="amount-error" role="alert">{error}</span> : <span id="amount-context">{operation === 'transfer' ? 'Перевод без комиссии' : growth ? 'Новых побегов: ' + growth : 'Мгновенное пополнение'}</span>}
    </div>
    <button className="bank-action primary form-submit" type="submit">{info.action}{amount && !error ? ' ' + formatMoney(amount) : ''}<ArrowRight size={17} /></button>
  </form>
}

function Phone({ account, choose, data, screen, navigate, confirm, receipt, sceneEvent, clearReceipt }: {
  account: Account; choose: (id: AccountId) => void; data: Ledger[AccountId]; screen: Screen; navigate: (screen: Screen) => void; confirm: (commit: Commit) => void; receipt: Receipt | null; sceneEvent: SceneEvent | null; clearReceipt: () => void
}) {
  const [showAll, setShowAll] = useState(false)
  const homeHeading = useRef<HTMLDivElement>(null)
  const wasOperation = useRef(false)
  const isHome = screen === 'home'

  useEffect(() => {
    if (isHome && wasOperation.current) homeHeading.current?.focus({ preventScroll: true })
    wasOperation.current = !isHome
  }, [isHome])

  useEffect(() => { setShowAll(false) }, [account.id])

  return <div className="phone" aria-label="Интерактивный макет iPhone">
    <div className="phone-key phone-key-volume" /><div className="phone-key phone-key-power" />
    <div className={'phone-display' + (!isHome ? ' phone-display-operation' : '')} style={{ '--account-accent': account.accent } as CSSProperties}>
      <div className="status-bar" aria-hidden="true"><span>9:41</span><div className="dynamic-island"><i /></div><span><Signal size={13} /><Wifi size={13} /><BatteryFull size={18} /></span></div>
      <div className="bank-scroll">
        <div className="bank-home" inert={!isHome}>
          <div className="bank-header"><Brand /><span className="avatar" aria-label="Геннадий">Г</span></div>
          <AccountSelector account={account} choose={choose} />
          <div className="balance" ref={homeHeading} tabIndex={-1}><span>Доступный баланс</span><strong aria-label={'Баланс ' + formatMoney(data.balance)}>{formatMoney(data.balance)}</strong></div>
        </div>
        <div className="bank-scene">
          <Terrarium account={account.id} count={shootCount(data.balance)} focus={!isHome} event={sceneEvent} role="img" aria-label={account.garden} />
          <div className="garden-label"><Leaf size={12} strokeWidth={1.6} />{account.garden}<span /><span>{shootCount(data.balance)} / 7</span></div>
          {receipt && <div className="receipt" key={receipt.id} role="status"><span className="receipt-icon"><Check size={16} /></span><div><strong>{operationInfo[receipt.type].done}</strong><small>{operationInfo[receipt.type].direction}{formatMoney(receipt.amount)}{receipt.growth > 0 ? ' · +' + receipt.growth + ' ' + (receipt.growth === 1 ? 'побег' : receipt.growth < 5 ? 'побега' : 'побегов') : ''}</small></div><button className="icon-button" aria-label="Скрыть уведомление" onClick={clearReceipt}><X size={14} /></button></div>}
        </div>
        <div className="bank-bottom" inert={!isHome}>
          <div className="bank-actions">
            <ActionButton operation="deposit" onClick={() => navigate('deposit')} />
            <ActionButton operation="transfer" onClick={() => navigate('transfer')} />
          </div>
          <section className="activity" aria-label="Последние операции">
            <div className="activity-head"><h2>Операции</h2>{data.activity.length > 1 && <button onClick={() => setShowAll(value => !value)} aria-expanded={showAll}>{showAll ? 'Свернуть' : 'Все'} {showAll ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>}</div>
            <ul>{data.activity.slice(0, showAll ? undefined : 1).map(item => <ActivityRow key={item.id} item={item} />)}</ul>
          </section>
        </div>
      </div>
      {!isHome && <OperationForm key={screen} operation={screen} account={account} balance={data.balance} close={() => navigate('home')} confirm={confirm} />}
      <div className="home-indicator" aria-hidden="true" />
    </div>
  </div>
}

function Studio({ account, choose, close }: { account: Account; choose: (id: AccountId) => void; close: () => void }) {
  const [count, setCount] = useState(5)
  const [rotation, setRotation] = useState(0)
  const [glass, setGlass] = useState(true)
  const [download, setDownload] = useState('')
  const [webgl, setWebGL] = useState<boolean | null>(null)

  async function exportModel() {
    try {
      const { downloadModel } = await import('./export-model')
      await downloadModel(account.id, count, glass)
      setDownload('Модель подготовлена к скачиванию.')
    } catch {
      setDownload('Не удалось экспортировать модель.')
    }
  }

  return <main className="studio">
    <div className="studio-intro">
      <button className="text-button" type="button" onClick={close}><ArrowLeft size={16} />К прототипу</button>
      <h1>Сад в<br /><em>деталях.</em></h1>
      <p>Рассмотрите стеклянный купол, цветок и побеги. Модель можно скачать в формате GLB.</p>
    </div>
    <div className="studio-object" style={{ '--account-accent': account.accent } as CSSProperties}>
      <Terrarium account={account.id} count={count} stage rotation={rotation} showGlass={glass} notifyWebGL={setWebGL} role="img" aria-label={account.garden} />
    </div>
    <aside className="studio-controls">
      <h2>Настройки модели</h2>
      <AccountSelector account={account} choose={choose} />
      <label className="range-field">Побеги <span>{count} / 7</span><input type="range" min="0" max="7" value={count} onChange={event => setCount(Number(event.target.value))} /></label>
      <label className="range-field">Поворот <span>{rotation}°</span><input disabled={webgl === false} type="range" min="-180" max="180" value={rotation} onChange={event => setRotation(Number(event.target.value))} /></label>
      <label className="toggle-field"><input disabled={webgl === false} type="checkbox" checked={glass} onChange={event => setGlass(event.target.checked)} /> Стеклянный купол</label>
      {webgl === false && <p className="download-status">Поворот и стеклянный купол доступны с WebGL. Экспорт модели работает в любом режиме.</p>}
      <button className="bank-action primary" type="button" onClick={exportModel}><Download size={16} />Скачать GLB</button>
      {download && <p className="download-status" role="status">{download}</p>}
    </aside>
  </main>
}

function getView() { return new URLSearchParams(window.location.search).get('view') === 'studio' }

export function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [selected, setSelected] = useState<AccountId>('daily')
  const [ledger, setLedger] = useState(initialLedger)
  const [isStudio, setStudio] = useState(getView)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [sceneEvent, setSceneEvent] = useState<SceneEvent | null>(null)
  const sequence = useRef(0)
  const processing = useRef(false)
  const account = accounts.find(item => item.id === selected)!
  const currentScreen = screens.find(item => item.id === screen)!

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
    setSelected('daily')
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
    setReceipt({ id, type, amount, growth: Math.max(0, shootCount(after) - shootCount(before)) })
    setSceneEvent({ type, sequence: id, before: shootCount(before), after: shootCount(after) })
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

  return <div className="presentation">
    <header className="site-header">
      <button className="brand-button" onClick={() => isStudio ? changeView(false) : navigate('home')} aria-label="Garden, главная"><Brand /></button>
      <div className="header-guide"><span />КОНЦЕПЦИЯ НЕОБАНКА</div>
      <button className="studio-link" type="button" onClick={() => changeView(!isStudio)}>{isStudio ? <ArrowLeft size={15} /> : <Layers3 size={15} />}{isStudio ? 'Прототип' : '3D-объект'}</button>
    </header>

    {isStudio ? <Studio account={account} choose={choose} close={() => changeView(false)} /> : <main className="showcase">
      <div className="showcase-halo" aria-hidden="true"><i /><i /><i /></div>
      <section className="showcase-intro" key={screen}>
        <div className="section-kicker"><span>{currentScreen.number}</span><i />{currentScreen.title}</div>
        <h1>{currentScreen.heading}<br /><em>{currentScreen.accent}</em></h1>
        <p>{currentScreen.description}</p>
      </section>

      <div className="phone-stage">
        <Phone account={account} choose={choose} data={ledger[selected]} screen={screen} navigate={navigate} confirm={confirm} receipt={receipt} sceneEvent={sceneEvent} clearReceipt={() => setReceipt(null)} />
      </div>

      <aside className="scenes">
        <h2>ЭКРАНЫ ПРОТОТИПА</h2>
        <nav aria-label="Экраны прототипа">
          {screens.map(item => <button key={item.id} type="button" className="scene-button" aria-current={screen === item.id ? 'step' : undefined} onClick={() => navigate(item.id)}>
            <span className="scene-number">{item.number}</span>
            <span className="scene-title"><strong>{item.title}</strong><small>{item.hint}</small></span>
            <ArrowUpRight size={16} strokeWidth={1.6} />
          </button>)}
        </nav>
        <button className="reset-button" type="button" onClick={reset}><RotateCcw size={13} />Сбросить демо</button>
      </aside>
    </main>}

    <footer className="site-footer"><span>Garden · Концепт интерфейса</span><span><i />Интерактивный прототип</span><button type="button" onClick={() => isStudio ? changeView(false) : changeView(true)}>{isStudio ? <ArrowLeft size={12} /> : <RotateCw size={12} />}{isStudio ? 'Вернуться к прототипу' : 'Посмотреть модель'}</button></footer>
  </div>
}
