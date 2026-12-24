(function(g){
const clone=x=>JSON.parse(JSON.stringify(x)), id=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const task=(title='Новая задача')=>({id:id(),title,assignee:'',due:'',priority:'Обычный',done:false,history:[],files:[]});
const block=(title,body='',type='text')=>({id:id(),title,body,type,files:[],layout:'grid',width:'full',tasks:type==='check'?[task()]:[]});
const tab=(name,blocks=[])=>({id:id(),name,blocks,hidden:false});
function make(name='Новое мероприятие',date='',place=''){return {name,date,place,tabs:[
tab('Обзор',[block('Ключевые этапы','08:00 — Начало монтажа\n18:00 — Начало мероприятия\n22:00 — Окончание мероприятия\n03:00 — Окончание демонтажа','time'),block('Адреса','Основная площадка\nЗона разгрузки\nПарковка','address'),block('Контакты','Организатор\nТехнический директор','contact')]),
tab('Тайминг',[block('Монтаж','08:00 — Заезд подрядчиков\n09:00 — Монтаж\n15:00 — Репетиция','time')]),
tab('Сценарий',[block('Открытие','18:00 | 5 мин | Ведущий\nПриветствие гостей, программа вечера.\nВидео: заставка форума.','script'),block('Пленарное выступление','18:05 | 20 мин | Спикер\nПрезентация итогов.','script'),block('Интерактив','18:25 | 25 мин | Ведущий\nВикторина и голосование участников.','script')]),
tab('Трансляция',[block('Технические параметры','1080p50 · H.264\nПлатформа: уточнить','text'),block('Эфирный тайминг','17:30 — Тестовый эфир\n17:55 — Старт трансляции\n22:05 — Завершение','time'),block('Камерный план','CAM 01 — Общий план\nCAM 02 — Спикер','text')]),
tab('Схемы',[block('План застройки','','photo'),block('Документы','','file')]),
tab('Памятки',[block('Инструкции','Добавьте регламент площадки')]),
tab('Задачи',[{...block('Подготовка','','check'),tasks:['Утвердить сценарий','Согласовать схему застройки','Подтвердить подрядчиков'].map(task)},{...block('Монтаж','','check'),tasks:['Установить конструкции','Проверить звук и свет','Проверить видеосигнал'].map(task)}])
]}}
function normalize(x){if(!x||!Array.isArray(x.tabs))throw Error('Неверный формат мероприятия');const e={name:String(x.name||'Мероприятие'),date:String(x.date||''),place:String(x.place||''),tabs:x.tabs.map(t=>({...tab(String(t.name||'Раздел')),hidden:!!t.hidden,blocks:(Array.isArray(t.blocks)?t.blocks:[]).map(b=>({...block(String(b.title||'Блок'),String(b.body||''),String(b.type||'text')),files:Array.isArray(b.files)?b.files:[],layout:b.layout||'grid',width:b.width||'full',tasks:Array.isArray(b.tasks)?b.tasks.map(q=>({...task(),...q})):b.type==='check'?[task()]:[]}))}))};if(!e.tabs.some(t=>t.name==='Задачи'))e.tabs.push(make().tabs.at(-1));return e}
function move(a,i,j){a=[...a];if(i>=0&&i<a.length&&j>=0&&j<a.length)a.splice(j,0,a.splice(i,1)[0]);return a}
function safeLink(s){try{let u=new URL(s);return ['http:','https:'].includes(u.protocol)?u.href:null}catch{return null}}
function toggle(q,actor){q.done=!q.done;q.history=[...(q.history||[]),{done:q.done,actor,at:new Date().toISOString()}]}
const api={clone,id,task,block,tab,make,normalize,move,safeLink,toggle};if(typeof module!=='undefined')module.exports=api;else g.H=api;
})(globalThis);
