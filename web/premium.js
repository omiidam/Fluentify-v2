/* Fluentify Premium و بازارچه، در صفحه.
 * سرور مرجع است. این ماژول قفل‌ها، شمار توکن، دکمهٔ «+» و بازارچه را می‌کشد.
 * هیچ‌وقت قفل باز نمی‌کند و توکن نمی‌دهد.
 * رایگان: دو دامنهٔ اول واژگان، دو درس اول هر سطح گرامر، فقط موضوع سفر در شنیدن، اولین راهبرد خواندن، اولین درس هر کتاب.
 * گفتگو: روزی ۵ برای رایگان، ۲۵ برای پریمیوم.
 * بازارچه داخل تنظیمات است و همهٔ متن آن فارسی است. اول دو بلوک دیده می‌شود:
 * خرید اشتراک و خرید توکن. کاربر پریمیوم فقط بلوک خرید توکن را می‌بیند.
 */
const Premium = (() => {
  const KEY = 'fluentify.entitlement.v1';
  const API = '/api/v1/me/entitlement';
  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/></svg>';
  const LOCK_BADGE = '<span class="lockbadge" aria-hidden="true">' + LOCK_SVG + '<span>Premium</span></span>';
  /* One drawn mark per option - never a photograph. A token pack carries
     its tokens as coins (one coin, two coins, a row, a pile, a stack), and
     a subscription carries its length (a clock for a month, a calendar for
     longer spans, the award for the subscription itself). The number on
     the row already says how many; the mark only has to differ. */
  function tokenIcon(n){
    const m={25:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7.6"/><path d="M12 8.5v7M9.4 9.8h3.4M9.4 14.2h3.4"/></svg>',50:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="10" r="6"/><circle cx="15.5" cy="14.5" r="6"/><path d="M9.5 7.4h.01M15.5 11.9h.01"/></svg>',100:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="12" r="4.6"/><circle cx="12" cy="12" r="4.6"/><circle cx="16.5" cy="12" r="4.6"/></svg>',500:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="9" r="4.4"/><circle cx="12" cy="9" r="4.4"/><circle cx="17.5" cy="9" r="4.4"/><circle cx="9.2" cy="15.5" r="4.4"/><circle cx="14.8" cy="15.5" r="4.4"/></svg>',1000:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 20 7.5v9L12 20.5 4 16.5v-9Z"/><path d="M12 3.5v17M4 7.5l8 4 8-4M12 11.5v9"/></svg>'};
    return m[n]||'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="5.2"/><circle cx="15" cy="9" r="5.2"/></svg>';
  }
  function subIcon(days){
    const m={30:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.2"/><path d="M12 8.2V12l2.6 1.7"/></svg>',90:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2.6"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/><path d="M7.5 14.5h3M13.5 14.5h3"/></svg>',180:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2.6"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/><path d="M7 14.5h10M7 17.5h6"/></svg>',365:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="15" rx="2.6"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/><path d="M7 14.5l2.2 2L14 12.5M17 14.5l-1.8 2"/></svg>'};
    return m[days]||'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M12 6.2v2.8l1.9 1.2"/><path d="M8.8 13.5 7 20l5-2.6L17 20l-1.8-6.5"/></svg>';
  }
  const PREMIUM_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="9" r="5"/><path d="M12 6.2v2.8l1.9 1.2"/><path d="M8.8 13.5 7 20l5-2.6L17 20l-1.8-6.5"/><path d="M9.8 19.6a2.2 2.2 0 0 0 4.4 0"/></svg>';
  const TOKEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="9" r="5.2"/><circle cx="15" cy="9" r="5.2"/><path d="M9 6.2h.01M15 6.2h.01M6.8 9h.01M13.2 9h.01"/></svg>';
  const mktIcon=(svg,big)=>'<span class="mkt-ico'+(big?' big':'')+'" aria-hidden="true">'+svg+'</span>';
  const PACK_FA_PRICE = {
    25:'۲۰ هزار تومان',
    50:'۳۸ هزار تومان',
    100:'۷۵ هزار تومان',
    500:'۳۵۰ هزار تومان',
    1000:'۶۷۰ هزار تومان'};
  const SUB_FA_PRICE = {
    30:'۲۵۰٬۰۰۰ تومان',
    90:'۷۳۰ هزار تومان',
    180:'۱٬۴۰۰٬۰۰۰ تومان',
    365:'۲٬۴۰۰٬۰۰۰ تومان'};
  const SUB_FA_LABEL = {
    30:'ماهیانه',
    90:'۳ ماهه',
    180:'۶ ماهه',
    365:'۱ ساله'};
  let ent = null;

  function readCache(){try{const r=localStorage.getItem(KEY);return r?JSON.parse(r):null}catch(e){return null}}
  function writeCache(v){try{localStorage.setItem(KEY,JSON.stringify(v))}catch(e){}}
  function freeShape(){return{tier:'free',premium:false,developer:false,sections:{vocabulary:'limited',grammar:'limited',listening:'limited',bbc:'premium',reading:'limited',books:'limited'},free_open_per_group:2,chat:{allowance:5,daily_allowance:5,bought:0,used:0,remaining:5,daily_remaining:5,exhausted:false},market:{token_packs:[{tokens:25,price_toman:20000},{tokens:50,price_toman:38000},{tokens:100,price_toman:75000},{tokens:500,price_toman:350000},{tokens:1000,price_toman:670000}],subscriptions:[{days:30,months:1,price_toman:250000},{days:90,months:3,price_toman:730000},{days:180,months:6,price_toman:1400000},{days:365,months:12,price_toman:2400000}],subscription:{price_toman:250000,days:30},payment_open:false,payment_provider:'zibal'}}}
  async function fetchEntitlement(){
    try{if(window.Cloud&&Cloud.enabled&&Cloud.request){const d=await Cloud.request('/me/entitlement',{});if(d&&d.entitlement)return d.entitlement}}catch(e){}
    try{const r=await fetch(API,{credentials:'include',headers:{'Accept':'application/json'}});if(!r.ok)return null;const d=await r.json();return(d&&d.data&&d.data.entitlement)||null}catch(e){return null}
  }
  function tierOf(e){if(!e)return'free';return e.tier||(e.premium?'premium':'free')}
  function isPremium(){const t=tierOf(ent);return !!(ent&&(ent.premium||t==='premium'||t==='developer'))}
  function isKids(){return document.body&&document.body.classList.contains('kids')}
  function faNum(n){return String(n).replace(/[0-9]/g,d=>'۰۱۲۳۴۵۶۷۸۹'[+d])}
  function faMoney(n){const s=Math.round(Number(n)||0).toLocaleString('en-US');return faNum(s).replace(/,/g,'٬')+' تومان'}
  /* The chat draft survives a trip to the market (and a payment round
     trip): kept in session storage, restored into the box, never sent. */
  const DRAFT_KEY='fluentify.chatdraft.v1';
  function saveDraft(t){try{if(String(t||'').trim())sessionStorage.setItem(DRAFT_KEY,String(t));else sessionStorage.removeItem(DRAFT_KEY)}catch(e){}}
  function readDraft(){try{return sessionStorage.getItem(DRAFT_KEY)||''}catch(e){return ''}}
  function clearDraft(){try{sessionStorage.removeItem(DRAFT_KEY)}catch(e){}}

  function paintVocabLocks(){
    if(isKids())return;
    if(isPremium()){
      document.querySelectorAll('#vpanel .vldom.is-locked').forEach((card)=>{
        card.classList.remove('is-locked');card.removeAttribute('data-locked');
        card.querySelectorAll('.lockbadge').forEach(n=>n.remove());
        const l=card.getAttribute('aria-label');if(l&&l.endsWith(' \u2014 Premium'))card.setAttribute('aria-label',l.slice(0,-10));
      });
      return;
    }
    document.querySelectorAll('#vpanel .vldom[data-locked="true"]').forEach((card)=>{
      if(card.querySelector('.lockbadge'))return;
      const b=document.createElement('span');b.innerHTML=LOCK_BADGE;const n=b.firstChild;if(n)card.appendChild(n);
      card.setAttribute('aria-label',(card.querySelector('.vldomt')?.textContent||'بخش')+' — Premium');
    });
  }
  function paintGrammarLocks(){
    if(isKids())return;
    if(isPremium()){
      document.querySelectorAll('#gpanel .gbtn.is-locked').forEach((card)=>{
        card.classList.remove('is-locked');card.removeAttribute('data-locked');
        card.querySelectorAll('[aria-label]').forEach(a=>{const l=a.getAttribute('aria-label');if(l&&l.endsWith(' \u2014 Premium'))a.setAttribute('aria-label',l.slice(0,-10))});
        const top=card.querySelector('.gb-top');
        if(top){top.querySelectorAll('.lockbadge').forEach(n=>n.remove());if(!top.querySelector('.gb-open')){const s=document.createElement('span');s.className='gb-open';s.setAttribute('aria-hidden','true');s.textContent='\u203a';top.appendChild(s)}}
        card.querySelectorAll('.gmain .fa').forEach(f=>{if((f.textContent||'').includes('قفل است'))f.remove()});
      });
      return;
    }
    document.querySelectorAll('#gpanel [data-locked="true"]').forEach((card)=>{
      if(card.querySelector('.lockbadge'))return;
      const main=card.querySelector('.gmain');if(!main)return;
      const top=main.querySelector('.gb-top');if(!top)return;
      const b=document.createElement('span');b.innerHTML=LOCK_BADGE;const n=b.firstChild;if(n)top.appendChild(n);
      const open=main.querySelector('.gb-open');if(open)open.remove();
    });
  }
  function onLockedClick(ev){
    if(isKids()||isPremium())return;
    const v=ev.target.closest&&ev.target.closest('#vpanel .vldom[data-locked="true"]');
    const g=ev.target.closest&&ev.target.closest('#gpanel [data-locked="true"]');
    if(!v&&!g)return;
    ev.preventDefault();ev.stopPropagation();
    open(g?'grammar':'vocabulary');
  }

  function paintChat(){
    const chat=ent&&ent.chat;if(!chat)return;
    if(typeof Seed!=='undefined'&&Seed.sync)Seed.sync(chat);
    document.documentElement.dataset.chatTokens=String(chat.allowance);
    paintReturn(chat);
    restoreDraft();
    paintPlus();
  }
  function paintReturn(chat){
    const el=document.getElementById('prem-return');if(!el)return;
    if(isPremium()||isKids()){el.hidden=true;el.textContent='';return}
    const left=chat.remaining!=null?chat.remaining:chat.daily_remaining;
    const bought=chat.bought||0;
    const reset=chat.reset_at||'';
    let when='';
    if(reset){const d=new Date(reset);if(!isNaN(d)){const hh=String(d.getHours()).padStart(2,'0');const mm=String(d.getMinutes()).padStart(2,'0');when=hh+':'+mm}}
    if(left==null||!when&&!chat.exhausted){el.hidden=true;return}
    const parts=[];
    if(bought>0)parts.push('توکن خریده‌شده: '+faNum(bought));
    if(when&&chat.daily_remaining!=null&&chat.daily_remaining<=0&&bought<=0)parts.push('توکن رایگان در '+faNum(when)+' برمی‌گردد');
    else if(when)parts.push('توکن رایگان در '+faNum(when)+' تازه می‌شود');
    if(!parts.length){el.hidden=true;return}
    el.innerHTML=parts.map((p,i)=>i===parts.length-1?('<b>'+p+'</b>'):p).join(' · ');
    el.hidden=false;
  }
  function restoreDraft(){
    if(isKids())return;
    const box=document.getElementById('input');if(!box)return;
    const d=readDraft();
    if(d&&!String(box.value||'').trim())box.value=d;
  }
  function paintPlus(){
    if(isKids())return;
    let meter=document.getElementById('seedmeter');if(!meter)return;
    let wrap=meter.parentElement;
    if(!wrap||!wrap.classList.contains('seedwrap')){
      wrap=document.createElement('span');wrap.className='seedwrap';
      meter.parentNode.insertBefore(wrap,meter);wrap.appendChild(meter);
    }
    if(!wrap.querySelector('.seedplus')){
      const b=document.createElement('button');b.type='button';b.className='seedplus';b.textContent='+';
      b.setAttribute('aria-label','بازکردن بازارچه');
      b.title='بازارچه';
      b.addEventListener('click',(e)=>{e.preventDefault();e.stopPropagation();openMarket('plus')});
      wrap.appendChild(b);
    }
  }
  function paint(){if(!ent)return;document.documentElement.dataset.tier=tierOf(ent);document.documentElement.dataset.premium=isPremium()?'1':'0';
    /* Offline (APK): the free gates ran at boot, so a tier flip has to re-gate.
       The full copies stay on window.Fluentify*Full / __offlineGrammarFullAll;
       flipping the flag and reloading the panels re-derives the shelf. On the
       web the server already gates, so there is nothing to flip. */
    try{
      const off = (typeof window!=='undefined') && (window.__offlineListenOpen!==undefined || window.FluentifyOfflineVocabFull!==undefined || window.__offlineGrammarFullAll!==undefined);
      if(off){
        const want = isPremium() || (document.body&&document.body.classList.contains('kids'));
        if(window.FluentifyOfflinePremium!==want){
          window.FluentifyOfflinePremium=want;
          if(!want){window.__offlineListenOpen=window.__offlineListenOpen||{};}
          try{if(window.Grammar&&Grammar.load)Grammar.load()}catch(e){}
          try{if(window.AdultsUI&&AdultsUI.vocab&&AdultsUI.vocab.reload)AdultsUI.vocab.reload()}catch(e){}
          try{if(typeof Listen!=='undefined'&&Listen.open)Listen.open()}catch(e){}
        }
      }
    }catch(e){}
paintChat();paintVocabLocks();paintGrammarLocks();try{const rd=window.AdultsUI&&AdultsUI.reading&&AdultsUI.reading.reading;if(rd&&rd.reload)rd.reload()}catch(e){}try{const bk=window.Books;if(bk&&bk.reload)bk.reload()}catch(e){}const r=document.getElementById('mkt-root');if(r)paintStore(r,r.dataset.view||'root');document.dispatchEvent(new CustomEvent('fluentify:entitlement',{detail:{tier:tierOf(ent),entitlement:ent}}))}
  function apply(next,cached){if(!next)return;ent=next;if(!cached)writeCache({at:Date.now(),entitlement:next});paint()}
  async function load(){
    const fresh=await fetchEntitlement();
    if(fresh){apply(fresh,false);return ent}
    const c=readCache();
    if(c&&c.entitlement){const e=c.entitlement;const until=e.expires_at?Date.parse(e.expires_at):0;if(!e.premium||!until||until>Date.now()){apply(e,true);return ent}}
    apply(freeShape(),false);return ent
  }

  function packs(){const m=(ent&&ent.market)||{};const list=m.token_packs||freeShape().market.token_packs;return list.slice().sort((a,b)=>a.tokens-b.tokens)}
  function bestTokens(){let best=25,bp=Infinity;packs().forEach(p=>{const per=p.price_toman/p.tokens;if(per<bp){bp=per;best=p.tokens}});return best}
  function chatNow(){return (ent&&ent.chat)||{}}

  /* ---- بازارچه ---------------------------------------------------------- */
  function balanceChips(){
    const chat=chatNow();
    const daily=chat.daily_allowance!=null?chat.daily_allowance:(isPremium()?25:5);
    const bought=chat.bought||0;
    const left=chat.remaining!=null?chat.remaining:daily;
    let h='<section class="mkt-wallet" aria-label="کیف توکن">';
    h+='<div class="mkt-wallet-head"><span class="mkt-wallet-kicker">کیف توکن</span><b>'+faNum(left)+'</b><small>توکن آماده برای گفتگو</small></div>';
    h+='<div class="mkt-wallet-grid">';
    h+='<div class="mkt-wallet-cell"><span>توکن امروز</span><b>'+faNum(daily)+'</b></div>';
    h+='<div class="mkt-wallet-cell"><span>توکن خریده‌شده</span><b>'+faNum(bought)+'</b></div>';
    h+='<div class="mkt-wallet-cell"><span>ماندهٔ اکنون</span><b>'+faNum(left)+'</b></div>';
    h+='</div>';
    if(!isPremium()&&chat.reset_at){const d=new Date(chat.reset_at);if(!isNaN(d)){const hh=String(d.getHours()).padStart(2,'0');const mm=String(d.getMinutes()).padStart(2,'0');h+='<p class="mkt-wallet-note">توکن رایگان در <b>'+faNum(hh+':'+mm)+'</b> برمی‌گردد.</p>'}}
    h+='</section>';
    return h;
  }

  /* First screen inside بازارچه: exactly two blocks. A paid account gets
     only خرید توکن; خرید اشتراک exists for free accounts only. */
  function storeHomeMarkup(){
    let h='<div class="mkt-home" dir="rtl" lang="fa">';
    h+=balanceChips();
    if(!isPremium()){
      h+='<button type="button" class="mkt-block mkt-block-premium" data-mkt-view="subscription">'+mktIcon(PREMIUM_SVG,true)+'<span class="mkt-blockt"><span class="mkt-eyebrow">اشتراک ویژه</span><b>اشتراک Premium</b><small>همهٔ واژگان، همهٔ درس‌های گرامر، همهٔ موضوع‌های شنیدن، همهٔ راهبردهای خواندن و همهٔ درس‌های کتاب‌ها باز می‌شوند. گفتگو روزی ۲۵ توکن می‌شود.</small><span class="mkt-feats"><span>دسترسی کامل</span><span>۲۵ توکن روزانه</span><span>بدون قفل</span></span></span><span class="mkt-chev" aria-hidden="true">‹</span></button>';
    }
    h+='<button type="button" class="mkt-block mkt-block-tokens" data-mkt-view="tokens">'+mktIcon(TOKEN_SVG,true)+'<span class="mkt-blockt"><span class="mkt-eyebrow">شارژ گفتگو</span><b>خرید توکن</b><small>توکن بیشتر برای گفتگو. توکن‌های خریده‌شده هیچ‌وقت تمام نمی‌شوند.</small><span class="mkt-feats"><span>شروع از ۲۰ هزار تومان</span><span>بدون تاریخ انقضا</span></span></span><span class="mkt-chev" aria-hidden="true">‹</span></button>';
    h+='<p class="mkt-trust">پرداخت امن • فعال‌سازی خودکار پس از پرداخت</p>';
    h+='</div>';
    return h;
  }

  function subscriptionMarkup(){
    const m=(ent&&ent.market)||{};
    const list=(m.subscriptions&&m.subscriptions.length?m.subscriptions:freeShape().market.subscriptions).slice().sort((a,b)=>a.days-b.days);
    let bestSub=list.length?list[0].days:365,bp=Infinity;
    list.forEach(p=>{const per=p.price_toman/(p.days||30);if(per<bp){bp=per;bestSub=p.days}});
    const monthly=list.find(p=>p.days===30);
    const monthlyPrice=monthly?monthly.price_toman:250000;
    let h='<div class="mkt-page" dir="rtl" lang="fa">';
    h+='<div class="mkt-hero mkt-hero-premium">'+mktIcon(PREMIUM_SVG,true)+'<div class="mkt-hero-copy"><span class="mkt-eyebrow">اشتراک ویژه</span><b>Premium</b><small>همهٔ بخش‌های واژگان، گرامر، شنیدن، خواندن و کتاب‌ها را باز کن و هر روز ۲۵ توکن گفتگو بگیر.</small></div></div>';
    h+='<ul class="mkt-perks"><li>همهٔ دامنه‌های واژگان و همهٔ درس‌های گرامر</li><li>همهٔ موضوع‌های شنیدن و BBC Learning English</li><li>همهٔ راهبردهای خواندن و همهٔ درس‌های کتاب‌ها</li><li>۲۵ توکن گفتگو در هر روز</li></ul>';
    h+='<div class="mkt-section-title"><b>طول اشتراک</b><small>هر چه بلندتر، ماهانه ارزان‌تر</small></div>';
    h+='<div class="mkt-grid mkt-grid-sub">';
    list.forEach(p=>{
      const label=SUB_FA_LABEL[p.days]||faNum(p.months||1)+' ماهه';
      const price=SUB_FA_PRICE[p.days]||faMoney(p.price_toman);
      const per=Math.round(p.price_toman/(p.days/30));
      const save=monthlyPrice>0?Math.round((1-(per/monthlyPrice))*100):0;
      const best=p.days===bestSub;
      h+='<button type="button" class="mkt-plan'+(best?' is-best':'')+'" data-kind="subscription" data-days="'+p.days+'">';
      h+='<span class="mkt-plan-top">'+mktIcon(subIcon(p.days))+'<span class="mkt-plan-name"><b>اشتراک '+label+'</b><small>'+faNum(p.months||Math.round(p.days/30))+' ماه</small></span>'+(best?'<span class="mkt-best">به صرفه‌ترین</span>':'')+'</span>';
      h+='<span class="mkt-plan-price"><b>'+price+'</b><small>ماهی '+faMoney(per)+'</small></span>';
      if(save>0)h+='<span class="mkt-save">'+faNum(save)+'٪ صرفه‌جویی نسبت به ماهانه</span>';
      h+='<span class="mkt-plan-cta">انتخاب و پرداخت <span aria-hidden="true">←</span></span>';
      h+='</button>';
    });
    h+='</div>';
    h+='<p class="mkt-note">پس از پرداخت، اشتراک خودکار فعال می‌شود. اگر پرداخت آنلاین روی این سرور فعال نباشد، سفارش ثبت می‌شود و مبلغی کم نمی‌شود.</p>';
    h+='</div>';
    return h;
  }

  function tokensMarkup(){
    let h='<div class="mkt-page" dir="rtl" lang="fa">';
    h+=balanceChips();
    h+='<div class="mkt-hero mkt-hero-tokens">'+mktIcon(TOKEN_SVG,true)+'<div class="mkt-hero-copy"><span class="mkt-eyebrow">شارژ گفتگو</span><b>خرید توکن</b><small>توکن‌های خریده‌شده هیچ‌وقت تمام نمی‌شوند و به توکن‌های روزانه اضافه می‌شوند.</small></div></div>';
    h+='<div class="mkt-section-title"><b>بسته‌های توکن</b><small>قیمت هر توکن با بسته‌های بزرگ‌تر کمتر می‌شود</small></div>';
    h+='<div class="mkt-grid mkt-grid-pack">';
    const best=bestTokens();
    packs().forEach(p=>{
      const bestPack=p.tokens===best;
      const per=Math.round(p.price_toman/p.tokens);
      const price=PACK_FA_PRICE[p.tokens]||faMoney(p.price_toman);
      h+='<button type="button" class="mkt-pack'+(bestPack?' is-best':'')+'" data-kind="token_pack" data-tokens="'+p.tokens+'">';
      h+='<span class="mkt-pack-top">'+mktIcon(tokenIcon(p.tokens))+(bestPack?'<span class="mkt-best">به صرفه‌ترین</span>':'')+'</span>';
      h+='<span class="mkt-pack-amount"><b>'+faNum(p.tokens)+'</b><small>توکن</small></span>';
      h+='<span class="mkt-pack-price"><b>'+price+'</b><small>هر توکن '+faMoney(per)+'</small></span>';
      h+='<span class="mkt-plan-cta">خرید <span aria-hidden="true">←</span></span>';
      h+='</button>';
    });
    h+='</div>';
    h+='<p class="mkt-note">توکن‌ها فقط برای گفتگو هستند. توکن‌های روزانه در نیمه‌شب به وقت تهران تازه می‌شوند.</p>';
    h+='</div>';
    return h;
  }

  /* The one painter of بازارچه. Auth gives it #mkt-root and the view name;
     it fills the room and wires every button inside. */
  function paintStore(root,view){
    if(!root)return;
    const v=view==='subscription'&&!isPremium()?'subscription':(view==='tokens'?'tokens':'root');
    root.dataset.view=v;
    root.innerHTML=v==='subscription'?subscriptionMarkup():(v==='tokens'?tokensMarkup():storeHomeMarkup());
    root.querySelectorAll('[data-mkt-view]').forEach(btn=>{
      btn.addEventListener('click',()=>goStore(btn.dataset.mktView));
    });
    root.querySelectorAll('[data-kind]').forEach(btn=>{
      btn.addEventListener('click',()=>buy(btn.dataset.kind,btn.dataset.tokens?Number(btn.dataset.tokens):0,btn,root,btn.dataset.days?Number(btn.dataset.days):0));
    });
    const canReturn=!!(window.Auth&&window.Auth.hasStoreReturn&&window.Auth.hasStoreReturn());
    const back=document.createElement('button');
    back.type='button';back.className='mkt-back';
    back.textContent=canReturn?'بازگشت':'بازگشت به بازارچه';
    back.setAttribute('aria-label',canReturn?'بازگشت به صفحهٔ قبل':'بازگشت به بازارچه');
    back.addEventListener('click',()=>{
      if(canReturn&&window.Auth&&window.Auth.backFromStore&&window.Auth.backFromStore())return;
      goStore('root');
    });
    root.prepend(back);
    if(v==='root'&&!canReturn)back.hidden=true;
  }

  function goStore(view){
    try{
      if(window.Auth&&window.Auth.openStore){window.Auth.openStore(view);return}
    }catch(e){}
    const r=document.getElementById('mkt-root');if(r)paintStore(r,view);
  }

  /* The + button and locked cards land inside بازارچه, never in a sheet. */
  function openMarket(reason,view){
    try{const box=document.getElementById('input');if(box)saveDraft(box.value)}catch(e){}
    const v=view==='subscription'||view==='tokens'?view:'root';
    if(window.Auth&&window.Auth.openStore){
      window.Auth.openStore(v);
      const ac=document.getElementById('actoggle');
      const panel=document.getElementById('acpanel');
      if(panel&&!panel.classList.contains('open')&&ac)ac.click();
      return;
    }
    const ac=document.getElementById('actoggle');if(ac)ac.click();
  }
  function open(reason){
    if(reason==='chat')openMarket('chat','tokens');
    else openMarket(reason||'market','subscription');
  }

  async function buy(kind,tokens,btn,root,days){
    if(!root)return;
    const host=root.querySelector('.mkt-page')||root;
    let line=root.querySelector('[data-role="status"]');
    if(!line){
      line=document.createElement('p');
      line.className='prem-note-line';line.dataset.role='status';
      line.setAttribute('role','status');
      host.appendChild(line);
    }
    const signed=typeof Cloud!=='undefined'&&Cloud.enabled&&Cloud.signedIn&&Cloud.signedIn();
    if(!signed){
      line.dataset.tone='err';line.textContent='اول وارد حساب شو، بعد دوباره انتخاب کن.';
      return;
    }
    if(btn)btn.setAttribute('aria-disabled','true');
    line.dataset.tone='';line.textContent='در حال آماده‌سازی پرداخت…';
    try{
      const body=kind==='subscription'?{kind:'subscription',subscription_days:days||30}:{kind:'token_pack',tokens:tokens};
      const data=await Cloud.request('/me/market/order',{method:'POST',body:body});
      const payUrl=data&&data.pay_url;
      if(payUrl){
        line.dataset.tone='ok';
        line.textContent='دارى به صفحهٔ پرداخت می‌روی. بعد از پرداخت، توکن یا اشتراکت خودکار اضافه می‌شود.';
        window.location.href=payUrl;
        return;
      }
      // No gateway session (payment not configured on this server): the
      // order stays pending and nothing is granted. Say so plainly.
      line.dataset.tone='';
      line.textContent='سفارش ثبت شد، ولی پرداخت آنلاین روی این سرور هنوز فعال نیست. هیچ مبلغی کم نشد و چیزی اضافه نمی‌شود.';
      load();
    }catch(e){
      line.dataset.tone='err';
      if(e&&e.code==='not_configured')line.textContent='پرداخت آنلاین روی این سرور فعال نیست. سفارش ثبت شد و مبلغی کم نشد.';
      else if(e&&e.code==='network')line.textContent='به سرور وصل نشد. وقتی اینترنت وصل شد، دوباره تلاش کن.';
      else line.textContent='سفارش ذخیره نشد. کمی بعد دوباره تلاش کن.';
    }finally{if(btn)btn.removeAttribute('aria-disabled')}
  }

  async function init(){
    apply(freeShape(),true);
    document.addEventListener('click',onLockedClick,true);
    ['vpanel','gpanel'].forEach(id=>{
      const host=document.getElementById(id);
      if(host&&window.MutationObserver)new MutationObserver(()=>{paintVocabLocks();paintGrammarLocks()}).observe(host,{childList:true,subtree:true});
    });
    const chatBox=document.getElementById('input');
    if(chatBox)chatBox.addEventListener('input',()=>saveDraft(chatBox.value));
    const ac=document.getElementById('acbody');
    if(ac&&window.MutationObserver)new MutationObserver(()=>{
      const r=document.getElementById('mkt-root');
      if(r&&!r.innerHTML.trim())paintStore(r,r.dataset.view||'root');
    }).observe(ac,{childList:true,subtree:true});
    await load();
    paintPlus();paintVocabLocks();paintGrammarLocks();
    const reloadPanels=()=>{try{if(typeof clearLessonCaches==='function')clearLessonCaches()}catch(e){}try{if(window.Grammar&&Grammar.load)Grammar.load()}catch(e){}try{if(window.AdultsUI&&AdultsUI.vocab&&AdultsUI.vocab.reload)AdultsUI.vocab.reload()}catch(e){}};
    document.addEventListener('fluentify:cloud-signed-in',()=>{load();reloadPanels()});
    document.addEventListener('fluentify:cloud-ready',()=>{load();reloadPanels()});
    document.addEventListener('fluentify:cloud-signed-out',()=>{reloadPanels()});
    document.addEventListener('fluentify:cloud-signed-out',()=>{apply(freeShape(),false);paintVocabLocks();paintGrammarLocks()});
    window.addEventListener('online',()=>{load()});
  }
  return{init,load,open,openMarket,paintStore,isPremium,tier:()=>tierOf(ent),entitlement:()=>ent,refresh:load,paintVocabLocks,paintGrammarLocks,clearDraft,saveDraft,readDraft};
})();
window.Premium = Premium;
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',()=>{Premium.init()},{once:true})}else{setTimeout(()=>{Premium.init()},0)}
