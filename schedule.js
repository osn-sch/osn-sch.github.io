import {DAYS,splitLesson,time,minutes,gradesOf,shapeErrors,validateSchedule,relatedAssignments} from './schedule-domain.js';
import {seedSchedule} from './schedule-seed.js';
import {monday,iso} from './domain.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(values,empty)=>`<option value="">${empty}</option>`+values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');
const key='school-schedule-demo-v1';
const hard=new Set(['format','teacher','availability','room','teacher-overlap','room-overlap','class-overlap']);
export function createSchedule(getContext){
 let state=null,doc=null,issues=[],week='A',grade='5',teacher='',room='',mode='draft',busy=false,loadError='',taskWeek='2026-11-09',epoch=0;
 const admin=()=>!!getContext().profile?.is_admin;
 const editable=()=>admin()&&mode==='draft'&&!busy&&!!doc;
 const message=text=>{$('#schedule-message').textContent=text;};
 function reset(){epoch++;state=doc=null;loadError='';$('#lesson-editor').close();$('#rules-editor').close();$('#schedule-view').replaceChildren();}
 async function load(){
  const generation=++epoch;const {demo,client}=getContext();loadError='';
  try{
   let result;
   if(demo){const saved=localStorage.getItem(key);result=saved?JSON.parse(saved):{id:1,revision:0,draft:seedSchedule(),published:null,published_at:null};}
   else{const {data,error}=await client.from('school_schedule').select('*').eq('id',1).maybeSingle();if(error)throw error;result=data;}
   if(generation!==epoch)return;
   state=result;mode=admin()?mode:'published';chooseDoc();
  }catch(error){if(generation!==epoch)return;state=doc=null;loadError=`Не удалось загрузить расписание: ${error.message}. Для первой настройки выполните schedule.sql по инструкции SCHEDULE.md.`;}
  render();
 }
 function chooseDoc(){doc=state?.[mode]||null;issues=doc?validateSchedule(doc):[];}
 function assignments(l){const end=new Date(`${taskWeek}T12:00:00`);end.setDate(end.getDate()+6);return relatedAssignments(l,getContext().rows).filter(r=>r.week_start<=iso(end)&&r.due_date>=taskWeek);}
 function render(){
  const can=editable(),published=state?.published_at?new Date(state.published_at).toLocaleString('ru-RU'):'ещё нет';
   $('#schedule-view').innerHTML=`<div class="schedule-controls"><fieldset class="week-switch"><legend>Неделя</legend><button type="button" data-week="A" aria-pressed="${week==='A'}">А</button><button type="button" data-week="B" aria-pressed="${week==='B'}">Б</button></fieldset><label>Класс<select id="schedule-grade"><option value="">Все классы</option>${[5,6,7,8].map(g=>`<option>${g}</option>`).join('')}</select></label><label>Учитель<select id="schedule-teacher">${options(doc?.teachers.map(t=>t.name)||[],'Все учителя')}</select></label><label>Кабинет<select id="schedule-room">${options(doc?.rooms||[],'Все кабинеты')}</select></label><label>Задания недели с<input id="schedule-date" type="date" value="${taskWeek}"></label>${admin()?'<label>Версия<select id="schedule-mode"><option value="draft">Черновик</option><option value="published">Опубликовано</option></select></label>':''}</div>
   <div class="schedule-status"><b>${mode==='draft'?'Черновик администратора':'Опубликованное расписание'}</b> · версия ${state?.revision??0} · публикация: ${published}<p>${esc(doc?.source||'Расписание не загружено')}</p>${mode==='draft'?'<p>Черновик виден только администраторам. Публикация доступна после устранения всех ошибок и заполнения кабинетов и ответственных.</p>':''}</div>
    <div class="schedule-tools">${admin()?`<button id="schedule-add" ${can?'':'disabled'}>＋ Занятие</button><button id="schedule-rules" ${can?'':'disabled'}>Справочники: кабинеты и учителя</button><button id="schedule-publish" class="primary" ${can&&!issues.length?'':'disabled'}>Опубликовать</button>${!state?'<button id="schedule-seed">Загрузить опорный PDF в черновик</button>':''}`:''}<button id="schedule-reload">Обновить</button><button id="schedule-export" ${doc?'':'disabled'}>Скачать JSON</button></div>
   <p id="schedule-message" class="schedule-message" role="alert">${esc(loadError)}</p>
    ${doc?`<p class="schedule-help">${can?'Нажмите занятие для редактирования или перетащите в другой день. Длительность сохраняется.':'Нажмите занятие, чтобы посмотреть детали и задания.'} Цвет обозначает тип занятия, значок ! — замечание. Общая полоса содержит отдельную кнопку для каждого дня.</p>${issues.length?`<details class="issues"><summary>Требуют внимания: ${issues.length} · обе недели, все классы</summary><div class="issue-list">${issues.map(i=>`<button class="issue-item" data-issue-id="${esc(i.ids[0]||'')}">${esc(i.message)}</button>`).join('')}</div></details>`:'<p class="schedule-help">Проверка пройдена: конфликтов и незаполненных назначений нет.</p>'}<div id="schedule-grid" class="scroll"></div>`:'<div class="empty">'+(loadError?'Исправьте подключение и нажмите «Обновить».':admin()?'Загрузите опорное расписание и заполните назначения.':'Администратор ещё не опубликовал расписание.')+'</div>'}`;
   for(const b of document.querySelectorAll('.week-switch [data-week]')){b.onclick=()=>{week=b.dataset.week;render();};b.ondragover=e=>{if(editable()){e.preventDefault();b.classList.add('drop-target');}};b.ondragleave=()=>b.classList.remove('drop-target');b.ondrop=async e=>{e.preventDefault();b.classList.remove('drop-target');if(!editable())return;const l=doc.lessons.find(x=>x.id===e.dataTransfer.getData('text/plain'));if(!l||l.week===b.dataset.week)return;try{await saveLesson({...l,week:b.dataset.week});}catch(error){message(error.message);}};}
   for(const [id,value]of [['grade',grade],['teacher',teacher],['room',room],['mode',mode]]){const el=$('#schedule-'+id);if(el){el.value=value;el.onchange=()=>{if(id==='grade')grade=el.value;if(id==='teacher')teacher=el.value;if(id==='room')room=el.value;if(id==='mode'){mode=el.value;chooseDoc();}render();};}}
  $('#schedule-date').onchange=e=>{if(!e.target.value)return;taskWeek=monday(e.target.value);if(doc?.cycle_start){const n=Math.round((Date.parse(taskWeek)-Date.parse(doc.cycle_start))/604800000);week=((n%2)+2)%2?'B':'A';}render();};
  $('#schedule-reload').onclick=()=>load();
  $('#schedule-add')?.addEventListener('click',()=>open());$('#schedule-rules')?.addEventListener('click',openRules);
  $('#schedule-seed')?.addEventListener('click',()=>save(seedSchedule()).catch(e=>message(e.message)));
  $('#schedule-publish')?.addEventListener('click',()=>{if(confirm('Опубликовать проверенный черновик для всех учителей?'))save(doc,true).catch(e=>message(e.message));});
  $('#schedule-export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`schedule-${mode}-v${state.revision}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  for(const b of document.querySelectorAll('[data-issue-id]'))b.onclick=()=>open(doc.lessons.find(l=>l.id===b.dataset.issueId));
  if(doc)renderGrid();
 }
  function renderGrid(){
   const rows=doc.lessons.filter(l=>l.week===week&&(!grade||l.grades.includes(Number(grade)))&&(!teacher||l.teacher_name===teacher)&&(!room||l.room===room));
   const band=l=>l.day==='Пн'&&l.start===570&&l.end<=660?525:l.start;
   const splitGroups=new Map(),splitChildren=new Set();
   for(const first of rows.filter(l=>l.kind==='lesson'&&l.end-l.start===40)){
    const pause=rows.find(l=>l.kind==='common'&&l.subject==='Перемена'&&l.day===first.day&&l.start===first.end&&l.end-l.start===10);
    const second=pause&&rows.find(l=>l.kind==='lesson'&&l.id!==first.id&&l.day===first.day&&l.start===pause.end&&l.end-l.start===40&&l.subject===first.subject&&l.teacher_name===first.teacher_name&&l.room===first.room&&l.grades.join(',')===first.grades.join(','));
    if(pause&&second){splitGroups.set(first.id,[first,pause,second]);splitChildren.add(pause.id);splitChildren.add(second.id);}
   }
   const visibleRows=rows.filter(l=>!splitChildren.has(l.id));
   const starts=[...new Set([510,525,620,660,680,780,825,870,890,930,1020,1035,1095,...visibleRows.map(band)])].sort((a,b)=>a-b);
  const labels={510:'Построение',525:'Блок 1',620:'Урок',660:'Завтрак',680:'Блок 2',780:'Урок',825:'Урок / самоподг.',870:'Обед',890:'Отдых',930:'Блок 3',1020:'Полдник',1035:'Вечер',1095:'Уборка'};
  const ends={510:525,525:615,620:660,660:680,680:770,780:820,825:870,870:890,890:930,930:1020,1020:1035,1035:1095,1095:1110};
   const color=l=>l.color_key&&l.color_key!=='auto'?l.color_key:l.kind==='self'?'study':/инкубац|отдых/i.test(l.subject)?'rest':l.kind==='common'?'common':/история|физика/i.test(l.subject)?'history':/славяно|разбор фильма/i.test(l.subject)?'slavic':/музыка|изо|каллиграф/i.test(l.subject)?'arts':/мастерск|физкультур|офп|рукопаш|хореограф/i.test(l.subject)?'movement':/игров|информат/i.test(l.subject)?'play':'academic';
   const flagged=new Set(issues.flatMap(i=>i.ids));
   const card=(l,showTime=false)=>{
     if(l.subject==='Перемена')return `<button type="button" class="break-card" data-id="${esc(l.id)}" aria-label="Редактировать перемену ${time(l.start)}–${time(l.end)}">Перемена</button>`;
    const tasks=l.kind==='self'||l.kind==='lesson'?assignments(l).length:0;
     const unusual=showTime||l.start!==band(l)||l.end!==(ends[band(l)]??l.end);
   const detail=[l.teacher_name,l.room?'каб. '+l.room:'',!grade?l.grades.join('+')+' кл.':''].filter(Boolean).join(' · ');
    return `<button class="lesson-card ${flagged.has(l.id)?'conflict':''}" draggable="${editable()}" data-id="${esc(l.id)}" data-color="${color(l)}" title="${esc(`${l.day} ${time(l.start)}–${time(l.end)} · ${l.subject}${flagged.has(l.id)?' · Есть замечания':''}`)}">${unusual?`<span class="lesson-time">${time(l.start)}–${time(l.end)}</span>`:''}<strong>${esc(l.subject)}</strong>${detail?`<small>${esc(detail)}</small>`:l.kind==='self'?'<small>по всем предметам</small>':''}${flagged.has(l.id)?'<span class="conflict-dot" aria-label="Есть замечания">!</span>':''}${tasks?`<small class="task-count">Заданий: ${tasks}</small>`:''}</button>`;
  };
  const covered=new Set();
  const body=starts.map((start,index)=>{
    const common=DAYS.map(day=>visibleRows.filter(l=>l.day===day&&band(l)===start));
    const rowItems=visibleRows.filter(l=>band(l)===start);
    const durationClass=start===780&&rowItems.length&&rowItems.every(l=>l.kind!=='common'&&l.end-l.start>=35&&l.end-l.start<=45&&!splitGroups.has(l.id))?'duration-40-row':'';
    const ribbon=common.every(ls=>ls.length===1&&ls[0].kind==='common'&&ls[0].subject===common[0][0]?.subject&&ls[0].start===start&&ls[0].end===common[0][0]?.end)&&start!==510;
   const cells=DAYS.map((day,d)=>{
    if(covered.has(`${day}-${start}`))return '';
    const items=common[d];let span=1;
    // Span only when the following bands contain no other event in this day.
     if(items.length===1&&items[0].kind!=='common'){while(index+span<starts.length&&starts[index+span]<items[0].end&&!visibleRows.some(l=>l.day===day&&band(l)>=starts[index+span]&&band(l)<(starts[index+span+1]??1440)))span++;}
     else if(!items.length&&day==='Пн'&&start===525&&!visibleRows.some(l=>l.day===day&&band(l)===620))span=starts[index+1]===620?2:1;
    for(let j=1;j<span;j++)covered.add(`${day}-${starts[index+j]}`);
     const cellStart=day==='Пн'&&start===525?570:start;
       const empty=!labels[start]?'':`<button type="button" class="empty-slot ${start===780?'duration-40-slot':''}" data-add-day="${day}" data-add-start="${cellStart}" ${editable()?'':'disabled'} aria-label="Добавить занятие: ${day}, ${time(cellStart)}" title="Добавить занятие">+</button>`;
      const content=items.map(l=>splitGroups.has(l.id)?`<div class="split-stack">${splitGroups.get(l.id).map(part=>card(part,true)).join('')}</div>`:card(l)).join('');
         const shortLessonCell=items.length?items.every(l=>l.kind!=='common'&&l.end-l.start>=35&&l.end-l.start<=45&&!splitGroups.has(l.id)):start===780;
         return `<td rowspan="${span}" data-day="${day}" data-start="${cellStart}" class="${ribbon?'ribbon-cell':''} ${items.some(l=>l.subject==='Перемена')?'break-cell':''} ${shortLessonCell?'duration-40-cell':''}">${content||empty}</td>`;
   }).join('');
   const bandCells=ribbon?`<td colspan="5" class="ribbon-cell"><div class="ribbon-bar" data-color="${color(common[0][0])}"><span class="ribbon-label" aria-hidden="true">${esc(common[0][0].subject)}</span><div class="ribbon-targets">${common.map((ls,d)=>`<div data-day="${DAYS[d]}" data-start="${start}">${card(ls[0])}</div>`).join('')}</div></div></td>`:cells;
     return `<tr class="${ribbon?'ribbon-row':''} ${[510,1020,1035,1095].includes(start)?'compact-row':''} ${durationClass}"><th scope="row" class="time-cell">${labels[start]?`<b>${labels[start]}</b><span>${time(start)}–${time(ends[start]??(starts[index+1]||1440))}</span>`:''}</th>${bandCells}</tr>`;
  }).join('');
  $('#schedule-grid').innerHTML=`<section class="schedule-poster" data-week="${week}"><div class="poster-heading"><h2>${grade?`${grade} класс`:'Все классы'}</h2><span class="week-badge">неделя ${week==='A'?'А':'Б'}</span><div class="poster-subtitle">Расписание занятий<br>Цикл А/Б с ${new Date(`${doc.cycle_start}T12:00:00`).toLocaleDateString('ru-RU')}</div><span class="poster-version">${mode==='draft'?'ЧЕРНОВИК':'ОПУБЛИКОВАНО'}</span></div><table class="schedule-grid"><caption class="sr-only">${grade?grade+' класс':'Все классы'}, неделя ${week==='A'?'А':'Б'}</caption><thead><tr><th aria-label="Время"></th>${['Понедельник','Вторник','Среда','Четверг','Пятница'].map(d=>`<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table><div class="schedule-legend">${[['history','История, физика'],['slavic','Славяноведение'],['arts','Музыка, ИЗО, каллиграфия'],['movement','Мастерская, физкультура, вечер'],['play','Игровой блок, информатика'],['study','Общая самоподготовка']].map(([c,text])=>`<span><i data-color="${c}"></i>${text}</span>`).join('')}</div><p class="poster-note">«—» — нет занятия · ! — требуется внимание</p></section>`;
     for(const b of document.querySelectorAll('.lesson-card,.break-card')){b.onclick=()=>open(doc.lessons.find(l=>l.id===b.dataset.id));if(b.classList.contains('lesson-card'))b.ondragstart=e=>{if(!editable()){e.preventDefault();return;}e.dataTransfer.setData('text/plain',b.dataset.id);e.dataTransfer.effectAllowed='move';};}
    for(const b of document.querySelectorAll('.empty-slot[data-add-day]'))b.onclick=()=>open(null,{day:b.dataset.addDay,start:Number(b.dataset.addStart)});
   for(const cell of document.querySelectorAll('#schedule-grid [data-day][data-start]')){
   cell.ondragover=e=>{if(editable()){e.preventDefault();cell.classList.add('drop-target');}};cell.ondragleave=()=>cell.classList.remove('drop-target');
   cell.ondrop=async e=>{e.preventDefault();cell.classList.remove('drop-target');if(!editable())return;const l=doc.lessons.find(l=>l.id===e.dataTransfer.getData('text/plain'));if(!l)return;const start=Number(cell.dataset.start);try{await saveLesson({...l,week,day:cell.dataset.day,start,end:start+l.end-l.start});}catch(error){message(error.message);}};
  }
 }
 async function save(next,publish=false){
  if(!admin()||busy)throw new Error('Редактирование доступно только администратору.');
  const shape=shapeErrors(next);if(shape.length)throw new Error(shape.join('\n'));
  if(publish){const errors=validateSchedule(next);if(errors.length)throw new Error(errors.map(i=>i.message).join('\n'));}
  busy=true;const generation=epoch;
  try{
   const {demo,client}=getContext();let result;
   if(demo){const stored=localStorage.getItem(key);if(stored&&JSON.parse(stored).revision!==(state?.revision||0))throw new Error('Расписание изменено в другой вкладке. Нажмите «Обновить».');result={id:1,revision:(state?.revision||0)+1,draft:next,published:publish?structuredClone(next):state?.published||null,published_at:publish?new Date().toISOString():state?.published_at||null};localStorage.setItem(key,JSON.stringify(result));}
   else{const {data,error}=await client.rpc('save_school_schedule',{p_document:next,p_revision:state?.revision||0,p_publish:publish});if(error)throw error;result=data;}
   if(generation===epoch){state=result;chooseDoc();}
  }finally{busy=false;if(generation===epoch)render();}
 }
 async function saveLesson(lesson){
  if(!editable())throw new Error('Откройте черновик под учётной записью администратора.');
  const next=structuredClone(doc),index=next.lessons.findIndex(l=>l.id===lesson.id);if(index<0)next.lessons.push(lesson);else next.lessons[index]=lesson;
  const errors=validateSchedule(next).filter(i=>(i.ids.includes(lesson.id)||i.code==='format')&&hard.has(i.code));
  if(errors.length)throw new Error(errors.map(i=>i.message).join('\n'));
  await save(next);
 }
  function open(l,slot=null){
  if(!doc||(!l&&!editable()))return;
   const form=$('#lesson-form');form.reset();const can=editable();
  form.elements.room.innerHTML=options(doc.rooms,'Не назначен');form.elements.teacher_name.innerHTML=options(doc.teachers.map(t=>t.name),'Не назначен');
   const start=slot?.start??570;
   const data=l?{...l,color_key:l.color_key||'auto',grade:l.grades.length===4?'all':l.grades.join('-'),starts_at:time(l.start),ends_at:time(l.end)}:{id:'',week,day:slot?.day||'Пн',grade:grade||'5',kind:'lesson',color_key:'auto',starts_at:time(start),ends_at:time(Math.min(start+40,1440))};
  for(const [k,v]of Object.entries(data)){const el=form.elements.namedItem(k);if(el)el.value=v;}
  for(const el of form.querySelectorAll('input,select'))el.disabled=!can;
  form.querySelector('[type=submit]').hidden=!can;
  $('#lesson-title').textContent=l?l.subject:'Новое занятие';$('#lesson-error').textContent=l?issues.filter(i=>i.ids.includes(l.id)).map(i=>i.message).join('\n'):'';
   $('#lesson-delete').hidden=!can||!l;$('#lesson-replace').hidden=!can||!l;$('#lesson-split').hidden=!can||!l||l.kind!=='lesson'||l.end-l.start!==90;
  const tasks=l?assignments(l):[];
  $('#lesson-assignments').innerHTML=l?`<h3>Самостоятельная работа · неделя с ${taskWeek}</h3>${tasks.length?tasks.map(r=>`<div class="task-preview"><b>${r.grade} кл. · ${esc(r.subject)} · ${esc(r.title)}</b><p>${esc(r.description)}</p><small>Срок ${r.due_date} · ${r.minutes} мин · ${esc({planned:'Не отмечено',partial:'Частично',done:'Выполнено'}[r.status]||r.status)}</small></div>`).join(''):'<p>Подходящих заданий на эту неделе нет.</p>'}`:'';
  $('#lesson-editor').showModal();
 }
  $('#lesson-form').onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector('[type=submit]');button.disabled=true;try{const f=Object.fromEntries(new FormData(e.target));await saveLesson({id:f.id||crypto.randomUUID(),week:f.week,day:f.day,start:minutes(f.starts_at),end:minutes(f.ends_at),grades:gradesOf(f.grade),kind:f.kind,subject:f.subject.trim(),teacher_name:f.teacher_name,room:f.room,color_key:f.color_key||'auto'});$('#lesson-editor').close();}catch(error){$('#lesson-error').textContent=error.message;}finally{button.disabled=false;}};
 $('#lesson-close').onclick=$('#lesson-cancel').onclick=()=>$('#lesson-editor').close();
  $('#lesson-delete').onclick=async()=>{if(!editable()||!confirm('Удалить занятие из черновика?'))return;try{const next=structuredClone(doc);next.lessons=next.lessons.filter(l=>l.id!==$('#lesson-form').elements.id.value);await save(next);$('#lesson-editor').close();}catch(error){$('#lesson-error').textContent=error.message;}};
  $('#lesson-replace').onclick=async()=>{if(!editable())return;const form=$('#lesson-form'),f=Object.fromEntries(new FormData(form));const slot={week:f.week,day:f.day,start:minutes(f.starts_at),end:minutes(f.ends_at),grades:gradesOf(f.grade)};if(!confirm('Удалить этот блок и открыть форму нового занятия в той же ячейке?'))return;try{const next=structuredClone(doc);next.lessons=next.lessons.filter(l=>l.id!==f.id);await save(next);$('#lesson-editor').close();open(null);const replacement=$('#lesson-form');replacement.elements.week.value=slot.week;replacement.elements.day.value=slot.day;replacement.elements.starts_at.value=time(slot.start);replacement.elements.ends_at.value=time(slot.end);replacement.elements.grade.value=slot.grades.length===4?'all':slot.grades.join('-');replacement.elements.subject.value='';replacement.elements.teacher_name.value='';replacement.elements.room.value='';$('#lesson-title').textContent='Новое занятие на месте удалённого';}catch(error){$('#lesson-error').textContent=error.message;}};
  $('#lesson-split').onclick=async()=>{if(!editable())return;const f=Object.fromEntries(new FormData($('#lesson-form'))),lesson=doc.lessons.find(l=>l.id===f.id);if(!lesson)return;try{const parts=splitLesson(lesson),next=structuredClone(doc),index=next.lessons.findIndex(l=>l.id===lesson.id);next.lessons.splice(index,1,...parts);const ids=parts.map(l=>l.id);const errors=validateSchedule(next).filter(i=>(i.ids.some(id=>ids.includes(id))||i.code==='format')&&hard.has(i.code));if(errors.length)throw new Error(errors.map(i=>i.message).join('\n'));await save(next);$('#lesson-editor').close();}catch(error){$('#lesson-error').textContent=error.message;}};
 function teacherRow(t={name:'',windows:[]}){const row=document.createElement('div');row.className='teacher-rule';row.innerHTML=`<label>Учитель<input class="teacher-name" maxlength="160" value="${esc(t.name)}" required></label><label>Дни и время<input class="teacher-windows" value="${esc(t.windows.map(w=>`${w.day} ${time(w.start)}-${time(w.end)}`).join('; '))}" placeholder="Пн 08:30-18:00; Ср 08:30-18:00"></label><button type="button" aria-label="Удалить учителя">×</button>`;row.querySelector('button').onclick=()=>row.remove();$('#teacher-rules').append(row);}
 function openRules(){if(!editable())return;$('#teacher-rules').replaceChildren();doc.teachers.forEach(teacherRow);$('#rules-form').elements.rooms.value=doc.rooms.join('\n');$('#rules-form').elements.cycle_start.value=doc.cycle_start;$('#rules-error').textContent='';$('#rules-editor').showModal();}
 $('#new-teacher').onclick=()=>teacherRow();$('#rules-close').onclick=$('#rules-cancel').onclick=()=>$('#rules-editor').close();
 $('#rules-form').onsubmit=async e=>{e.preventDefault();if(!editable())return;const button=e.target.querySelector('button.primary');button.disabled=true;try{const next=structuredClone(doc);next.rooms=e.target.elements.rooms.value.split('\n').map(s=>s.trim()).filter(Boolean);next.cycle_start=e.target.elements.cycle_start.value;if(monday(next.cycle_start)!==next.cycle_start)throw new Error('Начало недели А должно быть понедельником.');next.teachers=[...document.querySelectorAll('.teacher-rule')].map(row=>({name:row.querySelector('.teacher-name').value.trim(),windows:row.querySelector('.teacher-windows').value.split(';').filter(s=>s.trim()).map(s=>{const match=s.trim().match(/^(Пн|Вт|Ср|Чт|Пт)\s+(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/);if(!match)throw new Error('Неверное окно: '+s);return {day:match[1],start:minutes(match[2]),end:minutes(match[3])};})}));await save(next);$('#rules-editor').close();}catch(error){$('#rules-error').textContent=error.message;}finally{button.disabled=false;}};
 return {load,render,reset};
}
