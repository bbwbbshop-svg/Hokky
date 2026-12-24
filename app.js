'use strict';
const app=document.querySelector('#app'), header=document.querySelector('#header-actions'), modal=document.querySelector('#dialog'), toast=document.querySelector('#toast');
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(text,action,cls='',attrs='')=>`<button type="button" class="${cls}" data-action="${action}" ${attrs}>${E(text)}</button>`;
const input=(label,field,value,type='text')=>`<label>${E(label)}<input type="${type}" data-field="${field}" value="${E(value)}"></label>`;
const types={text:'Текст',time:'Тайминг',script:'Сценарий',contact:'Контакты',address:'Адреса',notice:'Объявление',photo:'Фотографии / схемы',file:'Документы',check:'Чек-лист',link:'Ссылка'};
let me=null,events=[],record=null,doc=null,screen='list',edit=false,dirty=false,active=0,selected=-1,filter='all',guestToken=null,guestPassword=null,demo=false,busy=false,mediaCache=new Map(),toastTimer;
const demoEvents=new Map(),demoMedia=new Map();
function notify(s){clearTimeout(toastTimer);toast.textContent=s;toast.style.display='block';toastTimer=setTimeout(()=>toast.style.display='none',6500)}
function err(e){notify(e?.message||String(e))}
function show(html){app.innerHTML=html}
function drawHeader(){
 header.innerHTML=guestToken?(API.hasSession()?button('Выйти','logout','header-action ghost'):button('Вход','login','header-action ghost')):(me?`<div class="row"><small>${demo?'ДЕМО · локально':E(me.email)}</small>${button('Выйти','logout','header-action ghost')}</div>`:'');
}
function guestLink(token){return location.href.split('#')[0]+'#event='+encodeURIComponent(token)}
function changed(){dirty=true;const el=document.querySelector('#save-state');if(el)el.textContent='Есть несохранённые изменения'}
function canLeave(){return !dirty||confirm('Есть несохранённые правки. Покинуть мероприятие?')}
function setLoading(){show('<div class="loading">Загрузка…</div>')}
function copyDoc(x){const c=H.clone(x);for(const t of c.tabs)for(const b of t.blocks){b.files=[];for(const q of b.tasks||[])q.files=[]}return c}
async function rpc(name,args={}){
 if(!demo)return API.rpc(name,args);
 const a=args,e=demoEvents.get(a.p_id);
 switch(name){
 case 'hk_me':return {owner:true,email:'Демонстрация'};
 case 'hk_list':return [...demoEvents.values()].map(x=>({id:x.id,token:x.token,...x.draft,published:!!x.published,mode:x.mode}));
 case 'hk_create':{const id=H.id();demoEvents.set(id,{id,token:H.id(),draft:H.clone(a.p_doc),published:null,rev:1,mode:'link'});return id}
 case 'hk_get':return H.clone(e);
 case 'hk_save':if(e.rev!==a.p_rev)throw Error('Конфликт версий');e.draft=H.clone(a.p_doc);return ++e.rev;
 case 'hk_publish':e.published=H.clone(e.draft);e.published.tabs=e.published.tabs.filter(t=>!t.hidden);e.mode=a.p_mode||e.mode;return ++e.rev;
 case 'hk_unpublish':e.published=null;return ++e.rev;
 case 'hk_delete':demoEvents.delete(a.p_id);return null;
 case 'hk_members':return [];
 case 'hk_upload':{const id=H.id();demoMedia.set(id,{mime:a.p_mime,name:a.p_name,data:a.p_data});return id}
 case 'hk_media':return demoMedia.get(a.p_media);
 default:throw Error('Доступно только после подключения Supabase');
 }
}
async function loadList(){if(!canLeave())return;dirty=false;record=null;doc=null;edit=false;guestToken=null;screen='list';drawHeader();setLoading();events=await rpc('hk_list');render()}
function renderSetup(){
 drawHeader();show(`<section class="panel setup stack"><span class="eyebrow">HOKKY / WORKSPACE</span><h1>Подключение платформы</h1><p class="muted">Облачная база ещё не настроена. Чтобы публиковать мероприятия и выдавать доступ редакторам, выполни инструкцию в архиве: запусти <code>supabase.sql</code> и заполни <code>config.js</code>.</p><div class="login-note">Демонстрация позволяет испытать конструктор, фотографии и задачи. Данные в демо временные и не доступны другим людям.</div>${button('Открыть демонстрацию','demo','primary')}${button('Выбрать локальный шрифт','font','ghost')}</section>`)
}
function renderLogin(message=''){
 drawHeader();show(`<section class="panel auth stack"><span class="eyebrow">HOKKY / ACCESS</span><h1>Вход</h1><p class="muted">Для владельца и приглашённых сотрудников.</p>${message?`<p class="error">${E(message)}</p>`:''}<form id="login-form"><label>Электронная почта<input type="email" name="email" autocomplete="username" required></label><label>Пароль<input type="password" name="password" autocomplete="current-password" required></label><button class="primary">Войти</button></form>${guestToken?button('Вернуться к мероприятию','guest','ghost'):''}</section>`)
}
function renderList(){
 drawHeader();show(`<div class="row spread topbar"><div class="stack"><span class="eyebrow">HOKKY / PRODUCTION</span><h1>Мероприятия</h1></div><div class="row">${me.owner?button('Локальный шрифт','font','ghost')+button('Импорт 0.1','import','ghost')+button('+ Создать мероприятие','create','primary'):''}</div></div>${demo?'<p class="login-note">Демонстрационный режим: без реальной авторизации и облачного хранения.</p>':''}<div class="grid" style="margin-top:20px">${events.map(x=>`<article class="project"><div class="row spread"><span class="badge ${x.published?'ok':''}">${x.published?'Опубликовано':'Черновик'}</span><small>${E(x.date||'Дата не указана')}</small></div><h2>${E(x.name)}</h2><p class="muted">${E(x.place||'Площадка не указана')}</p><div class="row">${button('Открыть','open','primary',`data-id="${E(x.id)}"`)}${me.owner?button('Копия','duplicate','ghost',`data-id="${E(x.id)}"`)+button('Удалить','delete','danger ghost',`data-id="${E(x.id)}"`):''}</div></article>`).join('')||'<div class="panel muted">Нет доступных мероприятий. Владелец может создать новое или выдать доступ к существующему.</div>'}</div>`)
}
async function openEvent(id){record=await rpc('hk_get',{p_id:id});doc=H.clone(record.draft);active=0;selected=-1;filter='all';screen='event';edit=true;dirty=false;render()}
function shownTabs(){return screen==='guest'?doc.tabs:edit?doc.tabs:doc.tabs.filter(t=>!t.hidden)}
function current(){return doc.tabs[active]}
function setActive(i){active=i;selected=-1;filter='all';render()}
function editBlock(b,i){
 return `<div class="stack"><div class="field-grid">${input('Заголовок','title',b.title)}<label>Ширина<select data-field="width"><option value="full" ${b.width!=='half'?'selected':''}>На всю ширину</option><option value="half" ${b.width==='half'?'selected':''}>Половина</option></select></label></div>${b.type==='check'?'':`<label>${b.type==='link'?'Адрес ссылки':'Содержание'}<textarea data-field="body">${E(b.body)}</textarea></label>`}${b.type==='photo'?'<label>Отображение<select data-field="layout">'+[['single','Одиночное'],['grid','Галерея'],['carousel','Карусель'],['plan','Техническая схема']].map(([v,n])=>`<option value="${v}" ${b.layout===v?'selected':''}>${n}</option>`).join('')+'</select></label>':''}</div>`
}
function fileHtml(files=[],bIndex,qIndex=-1,photo=false,layout='grid'){
 return `<div class="${photo?'gallery '+(['single','grid','carousel','plan'].includes(layout)?layout:'grid'):'stack'}">${files.map((f,j)=>photo&&String(f.mime).startsWith('image/')?`<figure><img alt="${E(f.caption||f.name)}" data-media="${E(f.id)}" data-action="lightbox" data-bi="${bIndex}" data-qi="${qIndex}" data-fi="${j}" loading="lazy"><figcaption>${E(f.caption||f.name)}</figcaption>${edit&&selected===bIndex?fileTools(f,bIndex,qIndex,j):''}</figure>`:`<div class="file-row"><strong>${E(f.caption||f.name)}</strong>${button('Скачать','download','ghost',`data-bi="${bIndex}" data-qi="${qIndex}" data-fi="${j}"`)}${edit&&selected===bIndex?fileTools(f,bIndex,qIndex,j):''}</div>`).join('')}</div>`
}
function fileTools(f,b,q,j){return `<div class="row tools"><input aria-label="Подпись файла" data-field="caption" data-bi="${b}" data-qi="${q}" data-fi="${j}" value="${E(f.caption||'')}" placeholder="Подпись">${button('↑','file-up','ghost',`data-bi="${b}" data-qi="${q}" data-fi="${j}"`)}${button('↓','file-down','ghost',`data-bi="${b}" data-qi="${q}" data-fi="${j}"`)}${button('Удалить','file-remove','danger ghost',`data-bi="${b}" data-qi="${q}" data-fi="${j}"`)}</div>`}
function uploadControl(b,q=-1,photo=false){return `<label>${photo?'Добавить фотографии':'Прикрепить файлы'}<input type="file" data-upload="1" data-bi="${b}" data-qi="${q}" multiple accept="${photo?'image/jpeg,image/png,image/webp,image/gif':'image/jpeg,image/png,image/webp,image/gif,application/pdf,.xlsx,.docx,.txt'}"></label>`}
function taskHtml(b,i){const tasks=b.tasks||[];return `<div class="stack">${tasks.map((q,j)=>{
 const late=q.due&&!q.done&&q.due<new Date().toISOString().slice(0,10);
 if(!edit&&((filter==='done'&&!q.done)||(filter==='active'&&q.done)||(filter==='late'&&!late)))return '';
 const at=`data-bi="${i}" data-qi="${j}"`;
 return `<div class="task ${q.done?'done':''}"><div class="taskhead"><input type="checkbox" aria-label="Выполнено" data-action="toggle-task" ${at} ${q.done?'checked':''} ${edit?'':'disabled'}><div><div class="task-title">${E(q.title)}</div><div class="muted">${E(q.assignee||'')}${q.due?' · '+E(q.due):''}${q.priority==='Высокий'?' · Высокий приоритет':''}${late?' · Просрочено':''}</div></div></div>
 ${edit&&selected===i?`<div class="task-fields"><label>Задача<input data-field="task-title" ${at} value="${E(q.title)}"></label><label>Ответственный<input data-field="task-assignee" ${at} value="${E(q.assignee)}"></label><label>Срок<input type="date" data-field="task-due" ${at} value="${E(q.due)}"></label><label>Приоритет<select data-field="task-priority" ${at}><option ${q.priority!=='Высокий'?'selected':''}>Обычный</option><option ${q.priority==='Высокий'?'selected':''}>Высокий</option></select></label></div>${uploadControl(i,j)}${button('Удалить задачу','task-remove','danger ghost',at)}`:''}
 ${fileHtml(q.files||[],i,j)}
 ${q.history?.length?`<details class="task-meta"><summary>История выполнения</summary>${q.history.map(h=>`<div>${E(new Date(h.at).toLocaleString('ru-RU'))} · ${E(h.actor)} · ${h.done?'Выполнено':'Возвращено'}</div>`).join('')}</details>`:''}</div>`
 }).join('')||'<p class="muted">Нет задач в этом фильтре</p>'}${edit&&selected===i?button('+ Задача','task-add','ghost',`data-bi="${i}"`):''}</div>`}
function blockContent(b,i){
 let html='';
 if(b.type==='time')html=(b.body||'').split('\n').filter(Boolean).map(l=>{let [a,...r]=l.split(' — ');return r.length?`<div class="time-row"><strong>${E(a)}</strong><span>${E(r.join(' — '))}</span></div>`:`<div class="body">${E(l)}</div>`}).join('');
 else if(b.type==='script'){const [meta,...rest]=(b.body||'').split('\n');html=`<div class="script-meta">${E(meta)}</div><p class="body">${E(rest.join('\n'))}</p>`}
 else if(b.type==='link'){const link=H.safeLink(b.body);html=link?`<a href="${E(link)}" target="_blank" rel="noopener noreferrer">Открыть ссылку</a>`:`<p class="muted">${E(b.body||'Ссылка не указана')}</p>`}
 else if(b.type==='check')html=taskHtml(b,i);
 else html=b.body?`<p class="body">${E(b.body)}</p>`:'';
 if(b.type!=='check')html+=fileHtml(b.files||[],i,-1,b.type==='photo',b.layout)+(edit&&selected===i?uploadControl(i,-1,b.type==='photo'):'');
 return html
}
function renderBlocks(tab){
 if(!tab)return '<div class="empty">Нет видимых вкладок</div>';
 return tab.blocks.map((b,i)=>`<section class="block ${b.type==='notice'?'notice':''} ${b.width==='half'?'half':''}" data-block="${i}" ${edit&&selected!==i?'draggable="true"':''}><div class="row spread"><h2>${E(b.title||types[b.type]||'Блок')}</h2>${edit?button(selected===i?'Готово':'Править','select-block',selected===i?'primary':'ghost',`data-bi="${i}"`):''}</div>${edit&&selected===i?editBlock(b,i):''}${blockContent(b,i)}${edit?`<div class="row block-tools tools">${button('↑','block-up','ghost',`data-bi="${i}"`)}${button('↓','block-down','ghost',`data-bi="${i}"`)}${button('Копия','block-copy','ghost',`data-bi="${i}"`)}${button('Удалить','block-remove','danger ghost',`data-bi="${i}"`)}</div>`:''}</section>`).join('')||'<div class="empty">Вкладка пока пуста</div>'
}
function eventHtml(){
 let tabs=shownTabs();let tab=edit?current():tabs[active];if(!tab){active=0;tab=tabs[0]}
 const nav=tabs.map((t,i)=>button(t.name+(edit&&t.hidden?' · скрыта':''),'tab',i===active?'active':'ghost',`data-index="${i}"`)).join('');
 const checks=tab?.blocks?.some(b=>b.type==='check');return `<div class="hero"><span class="eyebrow">HOKKY / EVENT</span><h1>${E(doc.name)}</h1><p>${E(doc.date||'')}${doc.place?' · '+E(doc.place):''}</p></div><nav class="nav">${nav}${edit?button('+ Вкладка','tab-add','ghost'):''}</nav>${edit?`<div class="row tools topbar">${button('Название и дата','meta','ghost')}${button('Переименовать вкладку','tab-rename','ghost')}${button('←','tab-left','ghost')}${button('→','tab-right','ghost')}${button(tab?.hidden?'Показать':'Скрыть','tab-hide','ghost')}${button('Дублировать','tab-copy','ghost')}${button('Удалить вкладку','tab-remove','danger ghost')}</div>`:''}${checks&&!edit?`<div class="row topbar">${[['all','Все'],['active','Активные'],['done','Выполненные'],['late','Просроченные']].map(([v,n])=>button(n,'filter',filter===v?'active':'ghost',`data-value="${v}"`)).join('')}</div>`:''}<div class="workspace ${edit?'builder':''}">${edit?`<aside class="panel palette"><h3>Компоненты</h3>${Object.keys(types).map(k=>button('+ '+types[k],'block-add','ghost',`data-type="${k}"`)).join('')}<small>Перетащи карточки мышью или используй стрелки.</small></aside>`:''}<div class="canvas">${renderBlocks(tab)}</div></div>`
}
function renderEvent(){drawHeader();show(`<div class="row spread topbar">${button('← Мероприятия','list','ghost')}<div class="row">${button(edit?'Предпросмотр':'Редактор','edit','ghost')}${button('Сохранить черновик','save','ghost')}${button('Поделиться / публикация','publish','primary')}${me.owner?button('Доступ','members','ghost'):''}</div></div><div class="row spread"><small id="save-state">${dirty?'Есть несохранённые изменения':'Черновик сохранён'}</small><span class="badge ${record.published?'ok':''}">${record.published?'Опубликовано':'Черновик'}</span></div>${edit?'': '<p class="login-note">Предпросмотр черновика — так его будут видеть подрядчики после публикации.</p>'}${eventHtml()}`);hydrateImages()}
function renderGuest(){drawHeader();show(`<div class="row spread"><small>Опубликованное мероприятие · только просмотр</small>${button('Обновить','guest','ghost')}</div>${eventHtml()}`);hydrateImages()}
function render(){if(screen==='list')renderList();else if(screen==='event')renderEvent();else if(screen==='guest')renderGuest()}
function showModal(html,cls=''){modal.className=cls;modal.innerHTML=html;if(!modal.open)modal.showModal()}
function dismiss(){modal.close();modal.innerHTML=''}
function titleDialog(title,body,action,label='Сохранить'){showModal(`<form data-form="${action}"><h2>${E(title)}</h2>${body}<div class="row">${button('Отмена','close','ghost')}<button class="primary">${E(label)}</button></div></form>`)}
function openMeta(isNew){titleDialog(isNew?'Новое мероприятие':'Данные мероприятия',`<label>Название<input name="name" maxlength="200" required value="${isNew?'':E(doc.name)}"></label><label>Дата / период<input name="date" placeholder="12–14 декабря 2026" value="${isNew?'':E(doc.date)}"></label><label>Площадка<input name="place" value="${isNew?'':E(doc.place)}"></label>`,isNew?'create':'meta',isNew?'Создать':'Сохранить')}
async function saveDraft(){if(!dirty)return;record.rev=await rpc('hk_save',{p_id:record.id,p_doc:doc,p_rev:record.rev});record.draft=H.clone(doc);dirty=false;render();notify('Черновик сохранён')}
async function publishDialog(){
 const link=guestLink(record.token);showModal(`<form data-form="publish"><h2>Публикация мероприятия</h2><p class="muted">Изменения попадут в опубликованную версию. Адрес останется прежним.</p>${demo?'<p class="login-note">Демо: реальная ссылка появится после подключения Supabase.</p>':`<label>Ссылка для подрядчиков<input class="link-input" readonly value="${E(link)}"></label>${button('Копировать ссылку','copy-link','ghost')}`}
 ${me.owner?`<label>Доступ<select name="mode"><option value="link" ${record.mode==='link'?'selected':''}>У кого есть ссылка</option><option value="password" ${record.mode==='password'?'selected':''}>Ссылка и пароль</option><option value="private" ${record.mode==='private'?'selected':''}>Только приглашённые аккаунты</option></select></label><label>Пароль (только для режима «Ссылка и пароль»)<input name="password" type="password" autocomplete="new-password" placeholder="12+ символов; пусто — сохранить прежний"></label>`:''}
 <div class="row"><button class="primary">Опубликовать</button>${record.published?button('Снять с публикации','unpublish','danger ghost'):''}${button('Закрыть','close','ghost')}</div></form>`)
}
async function members(){let users=await rpc('hk_members',{p_id:record.id});showModal(`<div class="stack"><h2>Доступ сотрудников</h2><p class="muted">Создай подтверждённую учётную запись в Supabase → Authentication → Users, затем назначь ей роль ниже. Редактор может менять только это мероприятие.</p>${users.map(u=>`<div class="row spread"><div>${E(u.email)} <span class="badge">${u.role==='editor'?'Редактор':'Гость с аккаунтом'}</span></div>${button('Отозвать','member-remove','danger ghost',`data-email="${E(u.email)}"`)}</div>`).join('')}<form data-form="member"><label>Email<input name="email" type="email" required></label><label>Роль<select name="role"><option value="editor">Редактор</option><option value="viewer">Только просмотр по ссылке</option></select></label><div class="row"><button class="primary">Выдать доступ</button>${button('Закрыть','close','ghost')}</div></form></div>`)}
async function loadGuest(){
 edit=false;dirty=false;record=null;screen='guest';drawHeader();setLoading();
 let result=await API.rpc('hk_guest',{p_token:guestToken,p_password:guestPassword});
 if(result.status==='ok'){doc=result.doc;active=Math.min(active,doc.tabs.length-1);render();return}
 doc=null;if(result.status==='password')show(`<section class="panel auth stack"><h1>Защищённое мероприятие</h1><p class="muted">Введи пароль, полученный от организатора.</p><form data-form="guest-password"><label>Пароль<input name="password" type="password" required autofocus></label><button class="primary">Открыть</button></form>${guestPassword?'<p class="error">Пароль не подходит.</p>':''}</section>`);
 else if(result.status==='private')show(`<section class="panel auth stack"><h1>Закрытый доступ</h1><p>Для просмотра войди в приглашённую учётную запись.</p>${button('Войти','login','primary')}</section>`);
 else show('<section class="panel auth stack"><h1>Мероприятие недоступно</h1><p class="muted">Ссылка неверна или организатор снял мероприятие с публикации.</p></section>');
}
function fileArray(b,q){let target=current().blocks[b];return q>=0?target.tasks[q].files:target.files}
function viewFile(b,q,f){let tab=edit?current():shownTabs()[active];return (q>=0?tab.blocks[b].tasks[q].files:tab.blocks[b].files)[f]}
async function media(id){if(mediaCache.has(id))return mediaCache.get(id);const p=rpc('hk_media',{p_media:id,p_token:guestToken,p_password:guestPassword}).then(m=>{if(!m||!m.data)throw Error('Файл недоступен');const raw=atob(m.data),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),blob=new Blob([bytes],{type:m.mime});return {...m,url:URL.createObjectURL(blob)}}).catch(e=>{mediaCache.delete(id);throw e});mediaCache.set(id,p);return p}
function clearMedia(){for(const p of mediaCache.values())p.then(m=>URL.revokeObjectURL(m.url)).catch(()=>{});mediaCache.clear()}
function hydrateImages(){for(const img of app.querySelectorAll('img[data-media]'))media(img.dataset.media).then(m=>{if(img.isConnected&&m.mime.startsWith('image/'))img.src=m.url}).catch(()=>{if(img.isConnected)img.alt='Файл недоступен'})}
async function filePayload(file,photo){
 let f=file,mime=file.type||({xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pdf:'application/pdf',txt:'text/plain'}[file.name.split('.').at(-1).toLowerCase()]);
 const allowed=['image/jpeg','image/png','image/webp','image/gif','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'];
 if(!allowed.includes(mime)||photo&&!mime.startsWith('image/'))throw Error('Неподдерживаемый тип: '+file.name);
 if(mime.startsWith('image/')&&mime!=='image/gif'&&file.size>500000){const img=await createImageBitmap(file);try{const scale=Math.min(1,2200/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));c.getContext('2d').drawImage(img,0,0,c.width,c.height);const blob=await new Promise(r=>c.toBlob(r,'image/webp',.85));if(blob&&blob.size<file.size){f=blob;mime=blob.type}}finally{img.close()}}
 if(f.size>5*1024*1024)throw Error('Файл больше 5 МБ: '+file.name);
 const data=await new Promise((res,rej)=>{const reader=new FileReader();reader.onload=()=>res(String(reader.result).split(',')[1]);reader.onerror=rej;reader.readAsDataURL(f)});
 return {mime,data,name:file.name.slice(0,200)}
}
async function upload(el){let b=+el.dataset.bi,q=+el.dataset.qi,files=[...el.files],target=fileArray(b,q),eventId=record.id;el.disabled=true;let n=0;for(const f of files){try{let p=await filePayload(f,current().blocks[b].type==='photo'&&q<0);let id=await rpc('hk_upload',{p_id:eventId,p_name:p.name,p_mime:p.mime,p_data:p.data});target.push({id,name:p.name,mime:p.mime,caption:''});changed();n++}catch(e){err(e)}}render();if(n)notify('Загружено файлов: '+n+'. Сохрани и опубликуй изменения.')}
async function loadDemo(){demo=true;me={owner:true,email:'Демо'};const e=H.make('WINTER FORUM 2026','12 декабря 2026','Москва · Конгресс-холл');await rpc('hk_create',{p_doc:e});await loadList()}
async function initialize(){
 const hash=new URLSearchParams(location.hash.slice(1));guestToken=hash.get('event');if(guestToken&&!/^[0-9a-f-]{36}$/i.test(guestToken)){show('<div class="panel">Некорректная ссылка.</div>');return}
 if(!API.configured){renderSetup();return}
 try{if(guestToken){await loadGuest();return}if(API.hasSession()){await API.refresh();me=await rpc('hk_me');await loadList()}else renderLogin()}catch(e){renderLogin(e.message)}
}
const mutate=()=>{changed();render()};
async function action(btn){let a=btn.dataset.action,i=+btn.dataset.bi,j=+btn.dataset.qi,k=+btn.dataset.fi,tab=screen==='event'&&doc?current():null;
 switch(a){
 case 'demo':await loadDemo();break;
 case 'font':showModal('<div class="stack"><h2>Локальный шрифт HOKKY</h2><p class="muted">Для личного тестирования выбери присланный TTF. Файл не загружается на сервер и применяется только в этой вкладке.</p><label>Файл шрифта<input type="file" id="font-file" accept=".ttf,.otf,.woff,.woff2"></label>'+button('Закрыть','close','ghost')+'</div>');break;
 case 'login':renderLogin();break;
 case 'guest':clearMedia();await loadGuest();break;
 case 'logout':if(!canLeave())break;dirty=false;clearMedia();await API.logout();me=null;demo=false;record=null;doc=null;guestToken=null;location.hash='';API.configured?renderLogin():renderSetup();break;
 case 'list':await loadList();break;
 case 'open':await openEvent(btn.dataset.id);break;
 case 'create':openMeta(true);break;
 case 'meta':openMeta(false);break;
 case 'close':dismiss();break;
 case 'delete':if(confirm('Удалить мероприятие и его файлы навсегда?')){await rpc('hk_delete',{p_id:btn.dataset.id});await loadList()}break;
 case 'duplicate':if(confirm('Создать копию? Файлы нужно будет прикрепить заново.')){const r=await rpc('hk_get',{p_id:btn.dataset.id}),c=copyDoc(r.draft);c.name+=' — копия';await openEvent(await rpc('hk_create',{p_doc:c}))}break;
 case 'import':showModal(`<div class="stack"><h2>Импорт мероприятий v0.1</h2><p>Импорт создаёт новые облачные черновики. Данные старого сайта доступны только в том же браузере и на том же адресе.</p>${button('Импортировать из браузера','import-local','primary')}<label>Или загрузить JSON<input type="file" id="import-json" accept=".json,application/json"></label>${button('Закрыть','close','ghost')}</div>`);break;
 case 'import-local':{let data=JSON.parse(localStorage.getItem('hokky-v1')||'[]');await importDocs(data);break}
 case 'tab':setActive(+btn.dataset.index);break;
 case 'filter':filter=btn.dataset.value;render();break;
 case 'edit':edit=!edit;active=0;selected=-1;render();break;
 case 'tab-add':titleDialog('Новая вкладка','<label>Название<input name="name" required></label>','tab-add','Создать');break;
 case 'tab-rename':titleDialog('Название вкладки',`<label>Название<input name="name" required value="${E(tab.name)}"></label>`,'tab-rename');break;
 case 'tab-left':if(active>0){doc.tabs=H.move(doc.tabs,active,active-1);active--;mutate()}break;
 case 'tab-right':if(active<doc.tabs.length-1){doc.tabs=H.move(doc.tabs,active,active+1);active++;mutate()}break;
 case 'tab-hide':tab.hidden=!tab.hidden;mutate();break;
 case 'tab-copy':doc.tabs.splice(active+1,0,{...H.clone(tab),id:H.id(),name:tab.name+' — копия'});active++;selected=-1;mutate();break;
 case 'tab-remove':if(doc.tabs.length>1&&confirm('Удалить вкладку и все блоки?')){doc.tabs.splice(active,1);active=0;selected=-1;mutate()}else if(doc.tabs.length===1)notify('Нужна хотя бы одна вкладка');break;
 case 'block-add':{let type=btn.dataset.type;tab.blocks.push(H.block(types[type],'',type));selected=tab.blocks.length-1;mutate();break}
 case 'select-block':selected=selected===i?-1:i;render();break;
 case 'block-up':case 'block-down':tab.blocks=H.move(tab.blocks,i,i+(a==='block-up'?-1:1));selected=-1;mutate();break;
 case 'block-copy':tab.blocks.splice(i+1,0,{...H.clone(tab.blocks[i]),id:H.id()});selected=-1;mutate();break;
 case 'block-remove':if(confirm('Удалить блок?')){tab.blocks.splice(i,1);selected=-1;mutate()}break;
 case 'toggle-task':if(edit){H.toggle(tab.blocks[i].tasks[j],me.email);mutate()}break;
 case 'task-add':tab.blocks[i].tasks.push(H.task());mutate();break;
 case 'task-remove':if(confirm('Удалить задачу?')){tab.blocks[i].tasks.splice(j,1);mutate()}break;
 case 'file-up':case 'file-down':{let arr=fileArray(i,j),to=k+(a==='file-up'?-1:1);if(to>=0&&to<arr.length){let f=arr.splice(k,1)[0];arr.splice(to,0,f);mutate()}break}
 case 'file-remove':if(confirm('Убрать файл из блока?')){fileArray(i,j).splice(k,1);mutate()}break;
 case 'lightbox':{let f=viewFile(i,j,k),m=await media(f.id);showModal(`<div class="row spread"><h3>${E(f.caption||f.name)}</h3>${button('Закрыть','close','ghost')}</div><img src="${E(m.url)}" alt="${E(f.name)}" data-action="zoom">`,'lightbox');break}
 case 'zoom':btn.classList.toggle('zoom');break;
 case 'download':{let f=viewFile(i,j,k),m=await media(f.id);const link=document.createElement('a');link.href=m.url;link.download=m.name;link.click();break}
 case 'save':await saveDraft();break;
 case 'publish':await publishDialog();break;
 case 'copy-link':try{await navigator.clipboard.writeText(guestLink(record.token));notify('Ссылка скопирована')}catch{notify('Выдели и скопируй ссылку из поля.')}break;
 case 'unpublish':if(confirm('Подрядчики больше не смогут открыть мероприятие по ссылке. Продолжить?')){record.rev=await rpc('hk_unpublish',{p_id:record.id,p_rev:record.rev});record.published=null;clearMedia();dismiss();render();notify('Снято с публикации')}break;
 case 'members':await members();break;
 case 'member-remove':if(confirm('Отозвать доступ?')){await rpc('hk_set_member',{p_id:record.id,p_email:btn.dataset.email,p_role:'remove'});await members()}break;
 }
}
async function importDocs(data){if(!Array.isArray(data))data=[data];if(!data.length)throw Error('Не найдены мероприятия. Открой старый сайт на исходном адресе.');if(!confirm('Создать облачные черновики: '+data.length+'?'))return;for(const d of data)await rpc('hk_create',{p_doc:copyDoc(H.normalize(d))});dismiss();await loadList();notify('Импорт завершён. Проверь черновики перед публикацией.')}
document.addEventListener('click',async ev=>{const el=ev.target.closest('[data-action]');if(!el||busy)return;busy=true;try{await action(el)}catch(e){err(e)}finally{busy=false}});
document.addEventListener('submit',async ev=>{ev.preventDefault();if(busy)return;busy=true;const f=ev.target,d=Object.fromEntries(new FormData(f)),a=f.dataset.form;try{
 if(f.id==='login-form'){await API.login(d.email,d.password);if(guestToken){await loadGuest()}else{me=await rpc('hk_me');await loadList()}return}
 if(a==='guest-password'){guestPassword=d.password;clearMedia();await loadGuest();return}
 if(a==='create'){const p=H.make(d.name.trim(),d.date,d.place);dismiss();await openEvent(await rpc('hk_create',{p_doc:p}));return}
 if(a==='meta'){Object.assign(doc,{name:d.name.trim(),date:d.date,place:d.place});dismiss();mutate()}
 if(a==='tab-add'){doc.tabs.push(H.tab(d.name.trim()));active=doc.tabs.length-1;selected=-1;dismiss();mutate()}
 if(a==='tab-rename'){current().name=d.name.trim();dismiss();mutate()}
 if(a==='publish'){await saveDraft();record.rev=await rpc('hk_publish',{p_id:record.id,p_rev:record.rev,p_mode:me.owner?d.mode:null,p_password:me.owner?d.password:null});record.mode=me.owner?d.mode:record.mode;record.published=H.clone(doc);dismiss();render();notify(demo?'Локальная демо-публикация':'Опубликовано. Ссылка не изменилась.')}
 if(a==='member'){await rpc('hk_set_member',{p_id:record.id,p_email:d.email,p_role:d.role});await members();notify('Доступ обновлён')}
 }catch(e){err(e)}finally{busy=false}});
document.addEventListener('input',ev=>{const el=ev.target;if(!el.dataset.field||!edit||!record)return;const b=current().blocks[el.dataset.bi!==undefined?+el.dataset.bi:selected];if(!b)return;let field=el.dataset.field;
 if(field==='caption'){fileArray(+el.dataset.bi,+el.dataset.qi)[+el.dataset.fi].caption=el.value}
 else if(field.startsWith('task-')){const q=b.tasks[+el.dataset.qi];q[field.slice(5)]=el.value}
 else b[field]=el.value;
 changed();
});
document.addEventListener('change',async ev=>{const el=ev.target;if(el.dataset.upload&&edit&&!busy){busy=true;try{await upload(el)}catch(e){err(e)}finally{busy=false}}else if(el.id==='font-file'&&el.files.length&&!busy){busy=true;try{const file=el.files[0];if(file.size>5*1024*1024)throw Error('Файл шрифта слишком большой');const face=await new FontFace('HokkyLocal',await file.arrayBuffer(),{weight:'700'}).load();document.fonts.add(face);document.documentElement.style.setProperty('--brand-font','HokkyLocal');dismiss();notify('Шрифт применён локально до закрытия страницы')}catch(e){err(e)}finally{busy=false}}else if(el.id==='import-json'&&el.files.length&&!busy){busy=true;try{await importDocs(JSON.parse(await el.files[0].text()))}catch(e){err(e)}finally{busy=false}}});
let dragIndex=-1;app.addEventListener('dragstart',e=>{const b=e.target.closest('[data-block]');if(edit&&b){dragIndex=+b.dataset.block;e.dataTransfer.setData('text/plain',String(dragIndex));e.dataTransfer.effectAllowed='move'}});app.addEventListener('dragover',e=>{if(edit&&dragIndex>=0&&e.target.closest('[data-block]'))e.preventDefault()});app.addEventListener('drop',e=>{const b=e.target.closest('[data-block]');if(edit&&dragIndex>=0&&b){e.preventDefault();current().blocks=H.move(current().blocks,dragIndex,+b.dataset.block);dragIndex=-1;selected=-1;mutate()}});app.addEventListener('dragend',()=>dragIndex=-1);
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
window.addEventListener('hashchange',()=>{if(canLeave()){clearMedia();guestPassword=null;dirty=false;initialize()}});
initialize().catch(err);
setInterval(async()=>{if(screen!=='guest'||!guestToken||!doc||busy||modal.open||document.hidden)return;busy=true;try{const r=await API.rpc('hk_guest',{p_token:guestToken,p_password:guestPassword});if(r.status!=='ok'){doc=null;clearMedia();await loadGuest()}else if(JSON.stringify(r.doc)!==JSON.stringify(doc)){const old=doc.tabs[active]?.id;clearMedia();doc=r.doc;active=Math.max(0,doc.tabs.findIndex(t=>t.id===old));render()}}catch(e){console.warn('Автообновление недоступно')}finally{busy=false}},30000);
