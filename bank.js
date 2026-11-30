const palette = { rose: 'Розовый хром', graphite: 'Графит', iris: 'Ирис' };
const contacts = ['Анна К.', 'Илья М.', 'София В.', 'Марк А.'];
const money = cents => (cents / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const esc = s => String(s).replace(/[<>&"']/g, ch => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;' })[ch]);
const storeKey = 'garden.demo.bank.v1';
function initialState() {
  const now = new Date();
  const amounts = [-4500, 12000, -2750, -8000];
  return { balance: 1200032, cards: [{ id: '5312', tone: 'rose', frozen: false }], entries: contacts.map((name, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - Math.floor(i / 2)); date.setHours(13-i, 42-i*7, 0, 0);
    if (date > now) date.setTime(now.getTime() - (i+1)*3600000);
    return { id: 'sample-' + i, name, amount: amounts[i], date: date.toISOString(), card: '5312', kind: 'transfer' };
  }).sort((a,b)=>b.date.localeCompare(a.date)) };
}
function readState() {
  try { const data = JSON.parse(localStorage.getItem(storeKey)); if (data?.cards?.[0]?.id === '5312' && Array.isArray(data.entries) && Number.isSafeInteger(data.balance)) return data; } catch {}
  return initialState();
}
export const bank = readState();
function save() { try { localStorage.setItem(storeKey, JSON.stringify(bank)); } catch {} }
export const recipients = contacts;
export function recordOperation(kind, amount, recipient, cardId = '5312') {
  const signed = kind === 'topup' ? amount : -amount;
  bank.balance += signed;
  bank.entries.unshift({ id:crypto.randomUUID(), name:kind==='topup'?'Пополнение счёта':recipient, amount:signed,date:new Date().toISOString(),card:cardId,kind });
  save(); renderHome();
}
function day(date) {
  const d = new Date(date), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate()-1);
  if(d.toDateString()===today.toDateString()) return 'Сегодня';
  if(d.toDateString()===yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
}
const time = date => new Date(date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const signed = e => (e.amount>0?'+':'−')+money(Math.abs(e.amount))+' $';
function entryRow(e) {
  const subtitle = e.kind==='topup'?'Пополнение':e.amount>0?'Входящий перевод':'Исходящий перевод';
  const initials=e.kind==='topup'?'＋':e.name.split(' ').map(part=>part[0]).slice(0,2).join('');
  return '<button class="entry-row" data-bank="receipt/'+esc(e.id)+'"><i class="monogram tint-'+(e.name.charCodeAt(0)%4)+'">'+esc(initials)+'</i><span><b>'+esc(e.name)+'</b><small>'+subtitle+' · '+time(e.date)+'</small></span><strong class="'+(e.amount>0?'income':'')+'">'+signed(e)+'</strong></button>';
}
function renderHome() {
  document.querySelector('#home-rows').innerHTML = bank.entries.filter(e=>e.kind==='transfer').slice(0,3).map(entryRow).join('');
  document.querySelector('#balance').textContent=money(bank.balance);
}
const art = (card, mini=false) => '<div aria-hidden="true" class="plastic '+card.tone+(mini?' miniature':'')+'"><div class="silk"></div><div class="plastic-head"><b>GARDEN</b><span>✳</span></div><div class="plastic-foot"><span>Virtual debit</span><b>•• '+(card.id||'••••')+'</b></div></div>';
const line=(label,value)=>'<div class="bank-line"><span>'+label+'</span><b>'+value+'</b></div>';
const action=(route,label,primary=true)=>'<button class="'+(primary?'bank-primary':'bank-link')+'" data-bank="'+route+'">'+label+'</button>';
const listButton=(route,label,sub='')=>'<button class="menu-row" data-bank="'+route+'"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><i>›</i></button>';
const title=(name)=>'<h1 tabindex="-1">'+name+'</h1>';
let chosen = 'rose', filter = 'all', revealed = false;
export function installBank() {
  const page=document.querySelector('.bank-page'), screen=document.querySelector('.screen'), dashboard=document.querySelector('.dashboard');
  const home=document.querySelector('.home-scroll');
  let route='', lastTrigger;
  function go(next, replace=false) {
    if (next === route) return;
    const url=location.pathname+location.search+(next?'#'+next:'');
    history[replace?'replaceState':'pushState']({ gardenBank:true, fromIssue:route.startsWith('issued/') },'',url); sync();
  }
  function back() {
    if (route.startsWith('issued/') || (route.startsWith('card/') && history.state?.fromIssue)) go('cards',true);
    else if(history.state?.gardenBank) history.back();
    else go('',true);
  }
  function dock() {
    return '<nav class="bank-dock" aria-label="Навигация">'+[['','home','Главная'],['cards','cards','Карты'],['history','history','История']].map(([key,id,label])=>'<button data-bank="'+key+'" '+(route===key?'aria-current="page"':'')+'>'+icon(id)+label+'</button>').join('')+'</nav>';
  }
  function draw() {
    const [section,id]=route.split('/');
    const card=bank.cards.find(c=>c.id===id);
    const root=section==='cards'||section==='history';
    let html='';
    if(section==='cards') {
      html=title('Мои карты')+'<div class="shared-balance"><small>Общий счёт</small><strong>'+money(bank.balance)+' <em>$</em></strong></div><div class="card-list">'+bank.cards.map((c,index)=> index===0 ? '<button class="featured-card" data-bank="card/'+c.id+'">'+art(c)+'<span><b>'+palette[c.tone]+'</b><small>'+(c.frozen?'Заморожена':'Основная карта')+' ›</small></span></button>' : '<button class="card-item" data-bank="card/'+c.id+'">'+art(c,true)+'<span><b>'+palette[c.tone]+'</b><small>•• '+c.id+' · '+(c.frozen?'Заморожена':'Виртуальная')+'</small></span><i>›</i></button>').join('')+'</div>'+action('issue','＋ Новая карта');
    } else if(section==='issue'||section==='review') {
      const review=section==='review';
      html=title(review?'Выпуск карты':'Новая карта')+art({tone:chosen})+'<div class="design-name">'+palette[chosen]+'</div>';
      if(!review) html+='<div class="swatches" role="group" aria-label="Оформление">'+Object.entries(palette).map(([k,v])=>'<button class="swatch '+k+'" aria-label="'+v+'" aria-pressed="'+(chosen===k)+'" data-tone="'+k+'"></button>').join('')+'</div>';
      html+='<div class="bank-lines">'+line('Тип','Виртуальная дебетовая')+line('Счёт','Основной · USD')+line('Выпуск и обслуживание','Бесплатно')+'</div>'+ (review?'<p class="bank-note">Демонстрационная карта появится в разделе «Карты» сразу после выпуска.</p><button class="bank-primary" data-issue>Выпустить карту</button>':action('review','Продолжить'));
    } else if(section==='issued'&&card) {
      html=title('Карта готова')+art(card)+'<p class="bank-note centered">Виртуальная карта •• '+id+' привязана к основному счёту.</p>'+action('card/'+id,'Открыть карту');
    } else if(section==='card'&&card) {
      html=title(palette[card.tone])+art(card)+'<div class="card-status">'+(card.frozen?'◌ Заморожена':'● Активна')+'</div><div class="bank-lines">'+line('Общий баланс',money(bank.balance)+' $')+listButton('details/'+id,'Реквизиты карты','Номер, срок и код')+'<button class="menu-row" data-freeze><span>'+ (card.frozen?'Разморозить карту':'Заморозить карту')+'</span><i>'+ (card.frozen?'↺':'❄')+'</i></button></div><h2>Операции по карте</h2>'+(bank.entries.filter(e=>e.card===id).map(entryRow).join('')||'<p class="bank-note">По этой карте пока нет операций.</p>');
    } else if(section==='details'&&card) {
      html=title('Реквизиты')+art(card)+'<div class="bank-lines">'+line('Номер',revealed?'0000 0000 0000 '+id:'•••• •••• •••• '+id)+line('Срок','12 / 30')+line('Код',revealed?'000':'•••')+'</div><button class="bank-primary" data-reveal>'+ (revealed?'Скрыть реквизиты':'Показать реквизиты')+'</button><p class="bank-note centered">Демо-реквизиты для просмотра прототипа.</p>';
    } else if(section==='history') {
      const entries=bank.entries.filter(e=>filter==='all'||(filter==='in'?e.amount>0:e.amount<0));
      html=title('История операций')+'<div class="history-tabs">'+[['all','Все'],['out','Списания'],['in','Поступления']].map(([k,v])=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+v+'</button>').join('')+'</div>';
      let previous='';
      for(const e of entries){const d=day(e.date);if(d!==previous){html+='<h2>'+d+'</h2>';previous=d;}html+=entryRow(e);}
      if(!entries.length)html+='<p class="bank-note">Операций пока нет.</p>';
    } else if(section==='receipt') {
      const e=bank.entries.find(e=>e.id===id); if(!e){go('history',true);return;}
      html=title('Детали операции')+'<div class="receipt-hero"><i>✓</i><strong>'+signed(e)+'</strong><span>'+esc(e.name)+'</span></div><div class="bank-lines">'+line('Статус','Выполнено')+line('Операция',e.kind==='topup'?'Пополнение':e.amount<0?'Исходящий перевод':'Входящий перевод')+line('Дата',new Date(e.date).toLocaleDateString('ru-RU')+' · '+time(e.date))+line('Карта','•• '+e.card)+line('Комиссия','0,00 $')+'</div>';
    } else {go('cards',true);return;}
    const backButton='<button class="bank-back" data-back aria-label="Назад">‹</button>';
    page.innerHTML='<div class="bank-scroll">'+(root?'':backButton)+html+'</div>'+(root?dock():'');
  }
  function sync() {
    const hash=location.hash.slice(1);
    const next=hash==='card-5312'?'card/5312':/^(cards|card|issue|review|issued|details|receipt|history)(\/|$)/.test(hash)?hash:'';
    if(!next){if(route){page.hidden=true;screen.classList.remove('bank-open');dashboard.inert=false;lastTrigger?.focus({preventScroll:true});}route='';return;}
    if(next===route)return;
    if(!route)lastTrigger=document.activeElement;
    if(next==='issue'&&route!=='review')chosen='rose';
    if(next==='history'&&!route.startsWith('receipt/'))filter='all';
    route=next;revealed=false;page.hidden=false;screen.classList.add('bank-open');dashboard.inert=true;
    draw(); page.querySelector('h1')?.focus({preventScroll:true});
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-bank]');if(!b)return;
    go(b.dataset.bank);
  });
  page.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-back')){back();return;}
    if(b.hasAttribute('data-issue')&&route==='review'){
      let id; do{id=String(Math.floor(1000+Math.random()*9000));}while(bank.cards.some(c=>c.id===id));
      bank.cards.push({id,tone:chosen,frozen:false});save();go('issued/'+id,true);return;
    }
    if(b.dataset.tone){chosen=b.dataset.tone;draw();page.querySelector('[data-tone="'+chosen+'"]').focus();return;}
    if(b.dataset.filter){filter=b.dataset.filter;draw();page.querySelector('[data-filter="'+filter+'"]').focus();return;}
    if(b.hasAttribute('data-reveal')){revealed=!revealed;draw();page.querySelector('[data-reveal]').focus();return;}
    if(b.hasAttribute('data-freeze')){const c=bank.cards.find(c=>route==='card/'+c.id);c.frozen=!c.frozen;save();draw();page.querySelector('[data-freeze]').focus();}
  });
  window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&route){e.preventDefault();back();}});
  home.addEventListener('scroll',()=>{screen.style.setProperty('--home-scroll',String(home.scrollTop)+'px');screen.classList.toggle('home-scrolled',home.scrollTop>4);},{passive:true});
  renderHome();sync();
  return go;
}
