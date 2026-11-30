import { bank } from './bank-state.js';
import { getAssets, getAsset, getNetworkBalance, recordAssetOperation } from './asset-data.js';
import { esc, fmt, usd, glyph, heading, line, primary, tokenMark } from './crypto-ui.js';
import { networks, networkFee, slug, demoAddress, protocol, addressHint, isAddress, detectNetwork, scanFile } from './crypto-network.js';
import { createExtraFlows } from './crypto-extra.js';
import { fundingBackdrop } from './funding-media.js';

const people = [
  {name:'Александр', handle:'@alexander', phone:'+7 900 000-01-01'}, {name:'Алексей', handle:'@alex_design', phone:'+7 900 000-01-02'},
  {name:'Alex Morgan', handle:'@alexm', phone:'+7 900 000-01-03'}, {name:'Анна К.', handle:'@anna', phone:'+7 900 000-01-04'}
];
const wallets = [
  {name:'Личный кошелёк', ticker:'USDT', network:'TRON'}, {name:'Основной кошелёк', ticker:'ETH', network:'Ethereum'}
].map(w => ({...w, address:demoAddress(w.network).replace('VAULT','SAVED')}));
const extraRoutes = new Set(['own','link','request','exchange','bridge','link-view']);
const operationNames = { external:'Перевод на внешний кошелёк', garden:'Перевод в GARDEN', receive:'Пополнение криптосчёта', exchange:'Обмен криптовалюты', bridge:'Межсетевой перевод', own:'Между своими счетами', link:'Перевод по ссылке', request:'Запрос платежа', stake:'Размещение в стейкинге' };
const time = date => new Date(date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const plain = num => num.toLocaleString('ru-RU',{useGrouping:false,maximumFractionDigits:12});
const short = value => value?.length > 20 ? value.slice(0,8) + '…' + value.slice(-6) : value || '';
const safeAsset = ticker => getAssets().find(a => a.ticker === ticker);
const fresh = () => ({kind:'external',ticker:'', network:'', address:'', recipient:'', handle:'', amount:'', fiat:false, comment:'', requestId:crypto.randomUUID()});
const bt = (label, action, cls='cx-secondary') => '<button type="button" class="'+cls+'" '+action+'>'+label+'</button>';
const act = (name, value='') => 'data-cx="'+name+'" data-value="'+esc(value)+'"';
const goto = route => 'data-bank="crypto/'+esc(route)+'"';
const round = (name,label,attrs) => '<button type="button" class="cx-round" aria-label="'+esc(label)+'" '+attrs+'>'+glyph(name)+'</button>';
const badge = (glyphName, cls='') => '<span aria-hidden="true" class="cx-badge '+cls+'">'+glyph(glyphName)+'</span>';
const avatar = name => '<span aria-hidden="true" class="cx-badge cx-avatar">'+esc(name.slice(0,1))+'</span>';
const row = (mark,label,sub,attrs,trail=glyph('next')) => '<button type="button" class="cx-row" '+attrs+'>'+mark+'<span><b>'+esc(label)+'</b><small>'+esc(sub)+'</small></span><i>'+trail+'</i></button>';
const cta = (label,name,value='') => primary(label,'type="button" '+act(name,value));
const queryField = (label,name,value='') => '<label class="cx-search">'+glyph('search')+'<input autocomplete="off" type="search" data-cx-field="'+name+'" aria-label="'+esc(label)+'" placeholder="'+esc(label)+'" value="'+esc(value)+'"></label>';
const errorBox = '<div role="status" class="cx-error" aria-live="polite"></div>';
const exitButton = () => round('close','Закрыть',act('home'));
const fileInput = '<input hidden type="file" accept="image/*" aria-label="Изображение QR-кода" data-cx-file>';
const stack = entries => '<div class="cx-list">'+entries.join('')+'</div>';
const lead = (label, value, note='') => '<div class="cx-lead"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong>'+(note?'<span>'+esc(note)+'</span>':'')+'</div>';
function matching(query,...terms) {
  const q = query.trim().toLowerCase();
  return terms.some(v => String(v ?? '').toLowerCase().includes(q) || (/^[+\d\s()\-]+$/.test(q) && q.replace(/\D/g,'').length > 1 && String(v ?? '').replace(/\D/g,'').includes(q.replace(/\D/g,''))));
}

export function installCrypto({page, go, back}) {
  const extras = createExtraFlows({page, go, back});
  let draft = fresh(), route = '', flow = '', pageTicker = '', filter = '', pickerBackground = null;
  let lastActive;
  const setDraft = patch => { Object.assign(draft,patch); history.replaceState({...history.state, cxDraft:{...draft}},''); };
  const nav = part => go('crypto/' + part);
  const asset = () => safeAsset(draft.ticker) || getAsset('USDT');
  const currentEntry = () => bank.entries.find(e => e.id === route.split('/')[2]);
  const amountValue = () => {
    const value = Number(draft.amount.replace(',','.'));
    if (!Number.isFinite(value) || value <= 0) return 0;
    return draft.fiat ? Math.floor(value / asset().price * 10**asset().precision + 1e-8) / 10**asset().precision : value;
  };
  const fee = () => draft.kind === 'external' ? networkFee(draft.ticker,draft.network) : 0;
  const available = () => draft.kind === 'external' ? getNetworkBalance(draft.ticker,draft.network) : asset().balance;
  const display = (amount,ticker=draft.ticker) => fmt(amount, safeAsset(ticker)?.precision || 8)+' '+ticker;
  const hint = message => { const el=page.querySelector('.cx-error'); if(el) el.textContent=message; };
  const redraw = () => {page.innerHTML=render(route,true);};
  function begin(kind,ticker,patch={}) {
    draft = {...fresh(),kind,...patch};
    if (safeAsset(ticker)) {
      draft.ticker=ticker;
      if (!networks(ticker).includes(draft.network)) draft.network=networks(ticker)[0];
    }
    const step = { external:'recipient', garden:'people', receive:'address', deposit:'amount' }[kind];
    nav(draft.ticker ? step+'/'+ticker : 'pick/'+kind);
  }
  function chooseToken(ticker) {
    if (!safeAsset(ticker)) return;
    if (!networks(ticker).includes(draft.network)) {
      draft.network=networks(ticker)[0];
      if (!isAddress(draft.address,draft.network)) {draft.address=''; draft.recipient='';}
    }
    draft.ticker=ticker;
    if (draft.kind==='garden' && draft.handle) return nav('amount/'+ticker);
    nav(({external:'recipient',garden:'people',receive:'address',deposit:'amount'})[draft.kind]+'/'+ticker);
  }
  function recentList() {
    const contacts = bank.entries.filter(e=>['external','garden'].includes(e.kind)).map(e => ({name:e.meta?.recipient || e.name,ticker:e.ticker,network:e.network,address:e.meta?.address,handle:e.meta?.handle})).filter(c=>c.address || c.handle);
    const all=[...contacts,people[0],...wallets];
    return all.filter((c,i) => all.findIndex(p=>(p.address||p.handle)===(c.address||c.handle) && (!p.address||p.network===c.network))===i);
  }
  function recentRows(query, all=false) {
    let list=recentList();
    if (query.trim()) list=[...list,...people.filter(p=>!list.some(c=>c.handle===p.handle))].filter(p=>matching(query,p.name,p.handle,p.phone,p.address,p.network,p.ticker));
    if (!all && !query.trim()) list=list.slice(0,3);
    const items=list.map(p=> row(p.handle?avatar(p.name):badge('wallet'),p.name,p.handle || (p.ticker+' · '+p.network),act(p.handle?'person':'saved',p.handle || p.address+'|'+p.network)));
    if (!items.length && query.trim()) {
      const match = getAssets().flatMap(a=>networks(a.ticker).filter(n=>isAddress(query.trim(),n)).map(n=>({a,n}))).find(({a})=>!pageTicker||a.ticker===pageTicker);
      if (match) items.push(row(badge('wallet'),'На адрес кошелька',short(query.trim()),act('search-address',match.a.ticker+'|'+match.n)));
    }
    return items.length?stack(items):'<p class="cx-note cx-empty">Получатель не найден</p>';
  }
  function hub(recentOnly=false) {
    const scan=round('scan','Сканировать QR-код',act('scan'));
    const suffix=pageTicker?'/'+pageTicker:'';
    const tile=(key,title,desc,iconName)=>bt(glyph(iconName)+'<b>'+title+'</b><small>'+desc+'</small>',key==='external'||key==='garden'?act('begin',key):goto(key+suffix),'cx-tile');
    return heading(recentOnly?'Недавние':'Переводы',scan)+fileInput+queryField('Имя, телефон или адрес','hub',filter)+errorBox+
      (!recentOnly?'<div class="cx-tiles">'+tile('external','На кошелёк','Криптоадрес','send')+tile('garden','В GARDEN','Внутренний перевод','people')+tile('own','Между своими','Мои счета','own')+tile('link','По ссылке','Без адреса кошелька','link')+'</div><div class="cx-section-head"><h2>Недавние</h2>'+bt('Все',goto('recent'+suffix),'cx-text')+'</div>':'')+
      '<div data-cx-list>'+recentRows(filter,recentOnly)+'</div>'+(!recentOnly?'<div class="cx-tools">'+row(badge('request'),'Запросить платёж','Ссылка для получения средств',goto('request'+suffix))+row(badge('exchange'),'Перевод с обменом','Конвертация активов',goto('exchange'+suffix))+row(badge('bridge'),'Межсетевой перевод','Перевести между сетями',goto('bridge'+suffix))+'</div>':'');
  }
  function tokenRows(q) {
    const items=getAssets().filter(a=>matching(q,a.name,a.ticker)).map(a=>row(tokenMark(a.ticker),a.name,a.ticker,act('token',a.ticker),'<b>'+esc(display(a.balance,a.ticker))+'</b><small>'+esc(usd(a.balance*a.price))+'</small>'));
    return items.length?stack(items):'<p class="cx-note cx-empty">Такого актива нет</p>';
  }
  function picker() {
    return '<div class="cx-handle"></div>'+heading('Выберите актив',round('close','Закрыть выбор актива','data-back'))+queryField('Название или тикер','tokens',filter)+'<div data-cx-list>'+tokenRows(filter)+'</div>';
  }
  function walletPage() {
    const saved=wallets.filter(w=>w.ticker===draft.ticker && w.network===draft.network);
    return heading('Получатель',exitButton())+'<div class="cx-card cx-address"><label for="cx-address">Адрес кошелька</label><textarea rows="2" spellcheck="false" autocomplete="off" id="cx-address" data-cx-field="address" placeholder="Введите адрес в сети '+esc(draft.network)+'">'+esc(draft.address)+'</textarea><div>'+bt(glyph('copy')+'Вставить',act('paste'),'cx-text')+round('scan','Сканировать адрес',act('scan'))+'</div></div>'+fileInput+
      '<div class="cx-validation" role="status"></div>'+row(badge('bridge'),'Сеть',draft.network+' · '+protocol(draft.network),act('networks'))+
      (saved.length?'<h2>Сохранённые адреса</h2>'+stack(saved.map(w=>row(badge('wallet'),w.name,w.ticker+' · '+w.network,act('fill-wallet',w.address)))):'')+
      errorBox+'<div class="cx-bottom">'+cta('Продолжить','wallet-next')+'</div>';
  }
  function networkPage() {
    const selected = draft.networkChoice || draft.network;
    return heading('Выбор сети')+'<p class="cx-note">Выберите сеть кошелька получателя.</p>'+stack(networks(draft.ticker).map(n=>row(badge('bridge'),n,protocol(n)+(draft.kind==='external'?' · '+display(networkFee(draft.ticker,n)):''),act('network',n),n===selected?glyph('check'):'<span class="cx-radio"></span>')))+'<p class="cx-note cx-info">'+glyph('info')+'Обе стороны перевода должны использовать одну сеть.</p>'+cta('Выбрать','confirm-network');
  }
  function personRows(query) {
    const users=people.filter(p=>matching(query,p.name,p.handle,p.phone));
    return users.length?stack(users.map(p=>row(avatar(p.name),p.name,p.handle,act('person',p.handle)))):'<p class="cx-note cx-empty">Пользователь не найден</p>';
  }
  function peoplePage() {
    return heading('В GARDEN')+queryField('Имя, телефон или @username','people',filter)+'<h2>Получатели</h2><div data-cx-list>'+personRows(filter)+'</div>';
  }
  function recipient() {
    if (draft.kind==='deposit') return {mark:tokenMark(draft.ticker),name:'Пополнение',sub:draft.ticker+' · '+draft.network};
    return draft.kind==='garden'?{mark:avatar(draft.recipient),name:draft.recipient,sub:draft.handle}:{mark:badge('wallet'),name:draft.recipient||'Внешний кошелёк',sub:short(draft.address)+' · '+draft.network};
  }
  function amountPage() {
    const party=recipient();
    const incoming=draft.kind==='deposit';
    const unit=draft.fiat?'USD':draft.ticker;
    const tokenNum=amountValue();
    const digits=['1','2','3','4','5','6','7','8','9',',','0','⌫'];
    return heading(incoming?'Пополнение':'Перевод',exitButton())+'<div class="cx-party">'+party.mark+'<span><b>'+esc(party.name)+'</b><small>'+esc(party.sub)+'</small></span></div>'+
      '<div class="cx-amount-block"><label for="cx-amount">'+(incoming?'Сумма пополнения':'Вы отправляете')+'</label><div class="cx-amount-entry"><input id="cx-amount" data-cx-field="amount" inputmode="none" autocomplete="off" maxlength="20" placeholder="0" value="'+esc(draft.amount)+'" style="width:'+Math.min(11,Math.max(1,draft.amount.length))+'ch">'+bt(esc(unit)+glyph('down'),act('change-token'),'cx-unit')+'</div>'+
      bt('<span data-cx-equivalent>'+esc(draft.fiat?display(tokenNum):usd(tokenNum*asset().price))+'</span> '+glyph('exchange'),act('fiat'),'cx-equivalent')+
      (incoming?'':'<p class="cx-note">Доступно '+esc(display(available()))+' '+bt('Макс',act('percent','100'),'cx-text')+'</p>')+'</div>'+
      (incoming?'':'<div class="cx-chips">'+[25,50,75,100].map(n=>bt(n+'%',act('percent',n),'')).join('')+'</div>')+
      (draft.kind==='garden'?'<label class="cx-field">Комментарий<input data-cx-field="comment" maxlength="120" placeholder="Добавить комментарий" value="'+esc(draft.comment)+'"></label>':'')+
      '<div class="cx-lines">'+line(incoming?'Сеть':'Комиссия'+(draft.kind==='external'?' сети':''),incoming?draft.network:fee()?display(fee()):'Бесплатно')+'<div class="cx-line"><span>'+(incoming?'Будет зачислено':'Всего спишется')+'</span><strong data-cx-total>'+esc(display(tokenNum+fee()))+'</strong></div></div>'+
      errorBox+'<div class="cx-pad" role="group" aria-label="Цифровая клавиатура">'+digits.map(k=>bt(k==='⌫'?glyph('delete'):k,act('key',k)+' aria-label="'+(k==='⌫'?'Стереть цифру':k)+'"','')).join('')+'</div>'+cta('Продолжить','amount-next');
  }
  function reviewPage() {
    const incoming=draft.kind==='deposit', external=draft.kind==='external', total=amountValue()+fee(), party=recipient();
    return heading('Подтверждение',exitButton())+'<div class="cx-center cx-review-marks">'+tokenMark(draft.ticker)+glyph('send')+party.mark+'</div>'+lead(incoming?'Вы получаете':'Вы отправляете',display(amountValue()),'≈ '+usd(amountValue()*asset().price))+
      '<div class="cx-card cx-summary">'+line(incoming?'Счёт':'Получатель',incoming?'Криптосчёт':party.name)+(external?line('Адрес',draft.address):'')+
      (draft.kind==='garden'?line('Пользователь',draft.handle)+(draft.comment?line('Комментарий',draft.comment):''):line('Сеть',draft.network))+
      line('Комиссия',fee()?display(fee()):'Бесплатно')+line(incoming?'Будет зачислено':'Всего спишется',display(total))+'</div>'+
      (external?'<p class="cx-note cx-info">'+glyph('shield')+'Проверьте адрес и сеть получателя перед подтверждением.</p>':'')+errorBox+
      '<div class="cx-bottom">'+cta(incoming?'Подтвердить пополнение':'Подтвердить перевод','commit')+'</div>';
  }
  function addressPage() {
    const token=asset(), address=demoAddress(draft.network);
    return heading('Получить',exitButton())+'<div class="cx-receive-token">'+tokenMark(token.ticker)+'<h2>'+esc(token.name)+'</h2><small>'+esc(token.ticker)+'</small></div>'+
      '<div class="cx-qr"><img src="assets/crypto-qr/'+slug(draft.network)+'.svg" width="176" height="176" alt="QR-код демо-адреса '+esc(draft.network)+'"></div>'+
      '<div class="cx-card">'+row(badge('bridge'),'Сеть',draft.network+' · '+protocol(draft.network),act('networks'))+'</div>'+
      '<div class="cx-card cx-address-info"><small>Демонстрационный адрес</small><strong>'+esc(address)+'</strong></div>'+
      '<p class="cx-note cx-info">'+glyph('info')+'Этот адрес предназначен для проверки прототипа. Реальные средства на него отправлять нельзя.</p>'+
      '<div class="cx-pair">'+bt(glyph('copy')+'Копировать',act('copy',address))+bt(glyph('share')+'Поделиться',act('share',address),'cx-secondary cx-lighter')+'</div>'+
      errorBox+bt('Смоделировать пополнение',act('deposit'),'cx-text cx-wide');
  }
  function assetDetail(ticker) {
    const a=safeAsset(ticker);
    if (!a) return missing();
    const entries=bank.entries.filter(e=>(e.kind!=='own'||e.from==='crypto'||e.to==='crypto') && (e.ticker===ticker || e.targetTicker===ticker || (ticker==='USDT'&&e.accountId==='crypto'&&!e.ticker)));
    const opRow=e=>{
      const delta=e.assetChanges?.[ticker] ?? (e.ticker?(e.kind==='receive'?1:-1)*e.quantity:e.amount/100);
      return row(badge(delta>0?'receive':'send'),operationNames[e.kind]||e.name,time(e.date),goto('operation/'+e.id),'<b class="'+(delta>0?'cx-positive':'')+'">'+esc((delta>0?'+':'')+display(delta,ticker))+'</b>');
    };
    const mini=(label,iconName,attrs)=>'<button type="button" '+attrs+'><i>'+glyph(iconName)+'</i><span>'+label+'</span></button>';
    return heading(a.name,round('more','Дополнительные действия',goto('more/'+ticker)))+
      '<div class="cx-asset-art" aria-hidden="true"><div>'+tokenMark(ticker)+'</div></div>'+
      lead('Ваш баланс',display(a.balance,ticker),'≈ '+usd(a.balance*a.price))+
      '<div class="cx-actions">'+mini('Пополнить','plus',goto('receive/'+ticker))+mini('Перевести','send',goto('hub/'+ticker))+mini('Обменять','exchange',goto('exchange/'+ticker))+mini('Ещё','more',goto('more/'+ticker))+'</div>'+
      (ticker==='USDT'?'<div class="cx-card cx-stake">'+row(badge('stake'),'Разместить в стейкинге','Узнать доступные условия','data-bank="products/new/stake/USDT"')+'</div>':'')+
      '<h2>История операций</h2>'+(entries.length?stack(entries.map(opRow)):'<p class="cx-note">По этому активу пока нет операций.</p>');
  }
  function more(ticker) {
    return heading('Ещё')+stack([
      row(badge('request'),'Запросить платёж','Создать ссылку на оплату',goto('request/'+ticker)),
      row(badge('link'),'Перевод по ссылке','Отправить без адреса кошелька',goto('link/'+ticker)),
      ...(networks(ticker).length>1?[row(badge('bridge'),'Межсетевой перевод','Перевести между сетями',goto('bridge/'+ticker))]:[])
    ]);
  }
  const missing = () => heading('Операция недоступна')+'<p class="cx-note">Откройте сценарий заново из раздела переводов.</p>'+bt('К переводам',goto('hub'),'cx-primary');
  function entryFacts(e) {
    const ticker=e.ticker||'USDT', qty=e.quantity??Math.abs(e.amount/100), feeValue=e.fee||0, incoming=e.kind==='receive' || (e.kind==='topup' && e.amount>0);
    const details=[['Получатель',e.meta?.recipient || (e.kind==='garden'||e.kind==='external'?e.name:'')],['Адрес',e.meta?.address],['Сеть',e.network],['Целевая сеть',e.targetNetwork],
      ['Пользователь',e.meta?.handle], ['Комментарий',e.meta?.comment],['Назначение',e.meta?.purpose]];
    const accNames={main:'Основной счёт',savings:'Накопления',crypto:'Криптосчёт'};
    if(e.kind==='own') details.push(['Откуда',accNames[e.from]],['Куда',accNames[e.to]],['Зачислено',e.to==='crypto'?display(qty,ticker):usd(qty)]);
    if(e.received!==undefined && e.received!==null) details.push(['Будет получено',display(e.received,e.targetTicker||ticker)]);
    details.push(['Комиссия',feeValue?display(feeValue,ticker):'Бесплатно']);
    const qtyTotal = e.kind==='bridge'?qty:(e.meta?.gross??(qty+feeValue));
    if(e.kind!=='request') details.push([incoming?'Зачислено':e.kind==='link'?'Зарезервировано':'Всего списано',e.kind==='own'&&e.from!=='crypto'?usd(qtyTotal):display(qtyTotal,ticker)]);
    return {ticker,qty,feeValue,incoming,details};
  }
  function resultPage(e) {
    if(!e) return missing();
    const f=entryFacts(e), title=f.incoming?'Пополнение выполнено':e.kind==='exchange'?'Обмен выполнен':'Перевод выполнен';
    return '<div class="cx-result">'+fundingBackdrop('crypto',f.incoming?'topup':'transfer')+
      '<div class="cx-result-inner"><div class="cx-success">'+glyph('check')+'</div><h1 tabindex="-1">'+esc(title)+'</h1><strong>'+esc(e.kind==='own'&&e.from!=='crypto'?usd(f.qty):display(f.qty,f.ticker))+'</strong><p>'+esc(e.meta?.recipient||e.name)+'</p></div>'+
      '<div class="cx-result-actions">'+bt('Детали операции',goto('operation/'+e.id),'cx-primary')+bt('К счёту',act('home'),'cx-secondary')+'</div></div>';
  }
  function operationPage(e) {
    if (!e) return missing();
    const f=entryFacts(e), linked=['request','link'].includes(e.kind);
    const name=operationNames[e.kind]||e.name;
    const total = (f.incoming?'+':linked&&e.kind==='request'?'':'−')+(e.kind==='own'&&e.from!=='crypto'?usd(f.qty):display(f.qty,f.ticker));
    const linkStatus={active:'Активна',claimed:'Получено',paid:'Оплачено',cancelled:'Отменено',expired:'Срок истёк'}[e.status]||'Создано';
    const statuses=e.kind==='external'?['Перевод создан','Отправлен в демосеть','Подтверждён в демосети']:linked?['Создано']:[f.incoming?'Пополнение создано':'Операция создана','Выполнено'];
    const actions=[['Повторить','repeat','repeat'],['Поделиться','share','receipt-share'],['Поддержка','support','help']];
    return heading('Операция')+'<div class="cx-operation-icon">'+badge(f.incoming?'receive':e.kind==='exchange'?'exchange':'send')+'</div>'+lead(name,total,new Date(e.date).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}))+
      '<span class="cx-status">'+glyph('check')+(linked?linkStatus:'Выполнено')+'</span>'+
      '<div class="cx-actions">'+actions.map(([label,mark,action])=>'<button type="button" '+act(action)+'><i>'+glyph(mark)+'</i><span>'+label+'</span></button>').join('')+'</div>'+
      '<div class="cx-card cx-summary">'+f.details.filter(([,v])=>v).map(([k,v])=>line(k,v)).join('')+(e.kind==='external'?line('TXID · демосеть',e.id)+bt('Открыть в блокчейн-эксплорере '+glyph('send'),goto('explorer/'+e.id),'cx-text cx-wide'):'')+'</div>'+
      (linked?bt('Открыть ссылку',goto('link-view/'+e.id),'cx-secondary cx-wide'):'')+errorBox+
      '<h2>Статус операции</h2><ol class="cx-timeline">'+statuses.map(s=>'<li>'+glyph('check')+'<div><b>'+s+'</b><small>'+time(e.date)+'</small></div></li>').join('')+'</ol>';
  }
  function amountError() {
    const a=asset(), v=amountValue(), decimal=draft.fiat?2:a.precision;
    const pattern=new RegExp('^\\d{1,12}(?:[.,]\\d{1,'+decimal+'})?$');
    if (!pattern.test(draft.amount) || !v) return 'Введите сумму больше нуля. Знаков после запятой — до '+decimal+'.';
    if (draft.kind!=='deposit' && v+fee()>available()+Math.min(1e-10,.1/10**a.precision)) return 'Недостаточно средств с учётом комиссии.';
    return '';
  }
  function commit() {
    const already=bank.entries.find(e=>e.requestId===draft.requestId);
    if(already) return go('crypto/result/'+already.id,true);
    const issue=amountError();
    if(issue) return hint(issue);
    if (draft.kind==='external' && !isAddress(draft.address,draft.network)) return hint('Проверьте адрес и сеть.');
    const incoming=draft.kind==='deposit';
    const meta={recipient:draft.recipient,address:draft.kind==='external'?draft.address:'',comment:draft.comment,handle:draft.handle};
    try {
      const entry=recordAssetOperation({kind:incoming?'receive':draft.kind,name:incoming?'Пополнение криптосчёта':(draft.recipient||'Внешний кошелёк'),ticker:draft.ticker,amount:amountValue(),fee:fee(),from:incoming?null:'crypto',to:incoming?'crypto':null,network:draft.kind==='garden'?undefined:draft.network,meta,requestId:draft.requestId});
      go('crypto/result/'+entry.id,true);
    } catch (err) {hint(err.message);}
  }
  function validRecipient() {
    const valid=isAddress(draft.address,draft.network), feedback=page.querySelector('.cx-validation');
    if(feedback) {
      feedback.textContent=!draft.address?'':valid?(draft.address.startsWith('GARDEN-DEMO-')?'Демонстрационный адрес':'Формат адреса корректен'):addressHint(draft.network);
      feedback.classList.toggle('is-valid',valid);
    }
    const next=page.querySelector('[data-cx="wallet-next"]');
    if(next) next.disabled=!valid;
  }
  function syncAmount() {
    const num=amountValue(), input=page.querySelector('#cx-amount');
    if(!input) return;
    if(input.value!==draft.amount) input.value=draft.amount;
    input.style.width=Math.max(1,Math.min(11,draft.amount.length))+'ch';
    page.querySelector('[data-cx-equivalent]').textContent=draft.fiat?display(num):usd(num*asset().price);
    page.querySelector('[data-cx-total]').textContent=display(num+fee());
    hint('');
  }
  async function share(text,preferShare=false) {
    if(preferShare && navigator.share) {
      try {await navigator.share({text}); return;} catch (err) {if(err.name==='AbortError')return;}
    }
    try {await navigator.clipboard.writeText(text);hint('Скопировано');}
    catch {
      const box=page.querySelector('.cx-error');
      if(!box)return;
      box.innerHTML='<label class="cx-field">Скопируйте текст<input readonly value="'+esc(text)+'"></label>';
      box.querySelector('input').select();
    }
  }
  function repeat(e) {
    if(e.kind==='external') return begin('external',e.ticker,{recipient:e.meta?.recipient||e.name,network:e.network,address:e.meta?.address||'',amount:plain(e.quantity)});
    if(e.kind==='garden') {
      draft={...fresh(),kind:'garden',ticker:e.ticker,handle:e.meta?.handle||'',recipient:e.meta?.recipient||e.name,amount:plain(e.quantity),comment:e.meta?.comment||''};
      return nav((draft.handle?'amount':'people')+'/'+e.ticker);
    }
    if(e.kind==='receive'||e.kind==='topup') return nav('receive/'+(e.ticker||'USDT'));
    if(extraRoutes.has(e.kind)) return nav(e.kind+'/'+(e.ticker||'USDT'));
    nav('hub');
  }
  let returning = null;
  function onceBack(patch) {
    if(history.state?.gardenBank && lastActive) { returning={route:lastActive,patch};back(); }
    else { Object.assign(draft,patch);nav((draft.kind==='receive'?'address':'recipient')+'/'+draft.ticker); }
  }
  function searchUpdated(input, key, value) {
    filter=value;
    const container=page.querySelector('[data-cx-list]');
    if(container) container.innerHTML=key==='hub'?recentRows(value,flow==='recent'):key==='tokens'?tokenRows(value):personRows(value);
  }
  page.addEventListener('input',event=>{
    const el=event.target, key=el.dataset.cxField;
    if(!key) return;
    if(['hub','tokens','people'].includes(key)) return searchUpdated(el,key,el.value);
    if(key==='address') {setDraft({address:el.value.trim(), recipient:''});validRecipient();hint('');}
    if(key==='comment') setDraft({comment:el.value});
    if(key==='amount') {setDraft({amount:el.value});syncAmount();}
  });
  page.addEventListener('change',async event=>{
    const input=event.target;
    if(!input.matches('[data-cx-file]') || !input.files?.length) return;
    const current=route;
    try {
      const address=await scanFile(input.files[0]);
      if(route!==current) return;
      if(flow==='recipient') {
        const network=detectNetwork(address,networks(draft.ticker));
        if(!network) return hint('QR-код не содержит адрес для выбранного актива.');
        setDraft({address,network:isAddress(address,draft.network)?draft.network:network,recipient:''});redraw();
      } else {
        const a=pageTicker?safeAsset(pageTicker):getAssets().find(a=>detectNetwork(address,networks(a.ticker)));
        if(!a || !detectNetwork(address,networks(a.ticker))) return hint('В QR-коде нет поддерживаемого адреса.');
        begin('external',a.ticker,{address,network:detectNetwork(address,networks(a.ticker))});
      }
    } catch (e) {if(route===current) hint(e.message?.includes('QR')?e.message:'Не удалось прочитать изображение.');}
    input.value='';
  });
  page.addEventListener('pointerdown', e=>{if(e.target.closest('[data-cx="key"]')) e.preventDefault();});
  page.addEventListener('click',async event=>{
    const b=event.target.closest('[data-cx]');
    if(!b) return;
    const {cx:key,value=''}=b.dataset;
    if(key==='begin') return begin(value,pageTicker);
    if(key==='scan') return page.querySelector('[data-cx-file]')?.click();
    if(key==='token') return chooseToken(value);
    if(key==='search-address') {const [ticker,network]=value.split('|');return begin('external',ticker,{address:filter.trim(),network});}
    if(key==='saved') {
      const [address,network]=value.split('|');
      const w=recentList().find(c=>c.address===address&&c.network===network);
      if(w)return begin('external',w.ticker,{network:w.network,address:w.address,recipient:w.name});
    }
    if(key==='person') {
      const p=people.find(c=>c.handle===value)||recentList().find(c=>c.handle===value);
      if(!p) return;
      if(flow==='people'&&draft.ticker) {Object.assign(draft,{handle:p.handle,recipient:p.name,kind:'garden'});return nav('amount/'+draft.ticker);}
      draft={...fresh(),kind:'garden',ticker:pageTicker,handle:p.handle,recipient:p.name};
      return nav(pageTicker?'amount/'+pageTicker:'pick/garden');
    }
    if(key==='fill-wallet') {
      const w=wallets.find(c=>c.address===value);
      if(w){setDraft({address:w.address,recipient:w.name});redraw();}
      return;
    }
    if(key==='paste') {
      try {const address=(await navigator.clipboard.readText()).trim(); if(flow!=='recipient')return;if(!address) return hint('Буфер обмена пуст');setDraft({address,recipient:''});redraw();}
      catch {hint('Вставьте адрес в поле из буфера обмена.');page.querySelector('#cx-address')?.focus();}
      return;
    }
    if(key==='networks') {lastActive=route;draft.networkChoice=draft.network;return nav('networks/'+draft.ticker);}
    if(key==='network'&&networks(draft.ticker).includes(value)) {setDraft({networkChoice:value});redraw();return;}
    if(key==='confirm-network') {const network=draft.networkChoice||draft.network;return onceBack({network,networkChoice:'',recipient:draft.network===network?draft.recipient:''});}
    if(key==='wallet-next' && isAddress(draft.address,draft.network)) {if(!draft.recipient) draft.recipient='Внешний кошелёк';return nav('amount/'+draft.ticker);}
    if(key==='deposit') {draft={...fresh(),kind:'deposit',ticker:draft.ticker,network:draft.network};return nav('amount/'+draft.ticker);}
    if(key==='copy'||key==='share') return share(value,key==='share');
    if(key==='change-token') return nav('pick/'+draft.kind);
    if(key==='fiat') {
      const native=amountValue();
      const next = draft.fiat?Number(native.toFixed(asset().precision)):Number((native*asset().price).toFixed(2));
      setDraft({fiat:!draft.fiat,amount:next?plain(next):''});redraw();return;
    }
    if(key==='percent') {
      const scale=10**asset().precision;
      const n=Math.floor(Math.max(0,available()-fee())*Number(value)/100*scale+1e-8)/scale;
      setDraft({fiat:false,amount:plain(n)});redraw();return;
    }
    if(key==='key') {
      const field=page.querySelector('#cx-amount');
      let start=field.selectionStart??field.value.length;
      const end=field.selectionEnd??start;
      if(value==='⌫' && start===end) start=Math.max(0,start-1);
      const next=field.value.slice(0,start)+(value==='⌫'?'':value)+field.value.slice(end);
      if(!/^\d{0,12}([,.]\d{0,12})?$/.test(next)) return;
      field.setRangeText(value==='⌫'?'':value,start,end,'end');
      setDraft({amount:field.value});syncAmount();field.focus({preventScroll:true});return;
    }
    if(key==='amount-next') {const issue=amountError();if(issue)return hint(issue);return nav('review/'+draft.ticker);}
    if(key==='commit') return commit();
    if(key==='home') {
      go('',true);
      document.dispatchEvent(new CustomEvent('garden:selectaccount',{detail:{id:'crypto'}}));
      return;
    }
    if(key==='repeat' && currentEntry()) return repeat(currentEntry());
    if(key==='receipt-share' && currentEntry()) {
      const e=currentEntry(), f=entryFacts(e);return share('GARDEN · '+(operationNames[e.kind]||e.name)+' · '+display(f.qty,f.ticker)+' · '+time(e.date)+' · Демооперация '+e.id,true);
    }
    if(key==='help' && currentEntry()) return nav('help/'+currentEntry().id);
  });
  page.addEventListener('keydown',e=>{
    if(e.key==='Enter'&& e.target.id==='cx-amount'){e.preventDefault();page.querySelector('[data-cx="amount-next"]')?.click();}
  });
  function render(next,local=false) {
    const prev=route;
    route=next;
    const parts=route.split('/').slice(1);
    [flow]=parts;
    pageTicker=safeAsset(parts[1])?.ticker||'';
    const cached=history.state?.cxDraft;
    if(!local){
      filter='';
      if(cached) draft={...fresh(),...cached};
      if(returning?.route===route) {Object.assign(draft,returning.patch);returning=null;}
    }
    let html, sheetMode=false;
    if(extraRoutes.has(flow)) {
      html=extras.render(parts);
    } else if (flow==='hub'||flow==='recent'||!flow) {
      html=hub(flow==='recent');
    } else if (flow==='asset') html=assetDetail(pageTicker);
    else if (flow==='more') html=more(pageTicker);
    else if (['send','receive'].includes(flow)) {
      const kind=flow==='send'?'external':'receive';
      if(!cached&&!local){draft={...fresh(),kind,ticker:pageTicker,network:pageTicker?networks(pageTicker)[0]:''};}
      flow=pageTicker?(kind==='external'?'recipient':'address'):'pick';
    }
    if(flow==='pick'&&!html) {
      let kind=parts[0]==='pick'?parts[1]:draft.kind;
      if(!['external','garden','receive','deposit'].includes(kind)) kind='external';
      draft.kind=kind;
      html=picker();sheetMode=true;
    }
    if(!html && ['recipient','address','people','amount','review','networks'].includes(flow) && !pageTicker && !(parts[0]==='receive' || parts[0]==='send')) html=missing();
    if(!html) {
      if(pageTicker && draft.ticker!==pageTicker) {
        draft.ticker=pageTicker;
        draft.network=networks(pageTicker)[0];
      }
      switch(flow){
        case 'recipient': draft.kind='external';html=walletPage();break;
        case 'address':draft.kind='receive';html=addressPage();break;
        case 'networks':html=networkPage();sheetMode=true;break;
        case 'people': draft.kind='garden';html=peoplePage();break;
        case 'amount':case 'review':{
          const ready=draft.ticker && (draft.kind==='deposit' || (draft.kind==='garden'&&draft.handle) || (draft.kind==='external'&&isAddress(draft.address,draft.network)));
          html=ready?(flow==='amount'?amountPage():reviewPage()):missing();break;
        }
        case 'result': html=resultPage(currentEntry());break;
        case 'operation': html=operationPage(currentEntry());break;
        case 'explorer': {
          const e=currentEntry();
          html=e?.kind==='external'?heading('Блокчейн-эксплорер')+'<div class="cx-center">'+badge('bridge')+'</div>'+lead(e.network,'Транзакция','Демонстрационная сеть GARDEN')+'<div class="cx-card cx-summary">'+line('TXID',e.id)+line('Адрес назначения',e.meta?.address)+line('Сумма',display(e.quantity,e.ticker))+line('Комиссия',display(e.fee,e.ticker))+line('Статус','Подтверждена')+'</div>'+bt('Скопировать TXID',act('copy',e.id),'cx-secondary cx-wide')+errorBox:missing();
          break;
        }
        case 'help': html=heading('Поддержка')+'<h2>Сведения для обращения</h2><p class="cx-note">Приложите номер операции при обращении в поддержку GARDEN.</p><div class="cx-card cx-summary">'+line('Номер операции',currentEntry()?.id || '')+'</div>'+bt('Скопировать номер',act('copy',currentEntry()?.id || ''),'cx-primary')+errorBox;break;
        default: html=missing();
      }
    }
    if (flow === 'amount' && draft.kind === 'deposit') html = fundingBackdrop('crypto','entryClip') + html;
    if(!local) setDraft({});
    if(flow==='networks'&&!local&&prev && !cached)lastActive=prev;
    if(sheetMode && !local && !cached) {
      const currentScreen=page.querySelector('.bank-scroll:not(.cx-sheet-mode) > .cx-screen');
      pickerBackground=currentScreen?.cloneNode(true) || null;
      if(pickerBackground){
        // This is a visual snapshot; interactive nodes and document IDs are omitted.
        pickerBackground.querySelectorAll('input,textarea,button,select,a').forEach(el=>{
          const visual=document.createElement('span');
          visual.className=el.className;
          if(el.matches('input,textarea,select'))visual.textContent=el.value || el.placeholder || '';
          else visual.append(...Array.from(el.childNodes));
          el.replaceWith(visual);
        });
        pickerBackground.querySelectorAll('*').forEach(el=>{
          for(const attribute of Array.from(el.attributes)){
            if(attribute.name==='id'||attribute.name==='tabindex'||attribute.name.startsWith('data-')) el.removeAttribute(attribute.name);
          }
        });
      }
    }
    const sheetBackground=sheetMode?'<div class="cx-sheet-base" inert aria-hidden="true"><div class="cx-base-balance"><small>Криптовалютные активы</small><strong>'+esc(usd(getAssets().reduce((s,a)=>s+a.price*a.balance,0)))+'</strong></div></div>':'';
    requestAnimationFrame(()=>{
      if(route!==next || !location.hash.startsWith('#crypto/'))return;
      const base=page.querySelector('.cx-sheet-base');
      if(base && pickerBackground && !base.shadowRoot){
        // A separate tree keeps the underlying layout independent of the sheet's form.
        const layer=base.attachShadow({mode:'open'});
        document.querySelectorAll('link[rel="stylesheet"]').forEach(link=>layer.append(link.cloneNode()));
        const style=document.createElement('style');
        style.textContent=':host{position:relative;overflow:hidden} .crypto-scroll{position:absolute;inset:0;overflow:hidden;pointer-events:none;background:#17151e}.cx-screen{min-height:0}';
        const scroll=document.createElement('div');
        scroll.className='bank-scroll crypto-scroll';
        scroll.append(pickerBackground.cloneNode(true));
        layer.append(style,scroll);
        base.dataset.preview='true';
      }
      if(flow==='recipient')validRecipient();
      if(flow==='amount'){const input=page.querySelector('#cx-amount');input?.focus({preventScroll:true});input?.setSelectionRange(input.value.length,input.value.length);}
    });
    return '<div class="bank-scroll crypto-scroll'+(sheetMode?' cx-sheet-mode':'')+(flow==='result'?' cx-result-scroll':'')+'">'+sheetBackground+'<div class="cx-screen" data-cx-view="'+esc(flow)+'">'+html+'</div></div>';
  }
  return {render};
}
