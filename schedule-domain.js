export const DAYS=['Пн','Вт','Ср','Чт','Пт'];
export const time=n=>`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
export function minutes(s){if(!/^\d{2}:\d{2}$/.test(s))return NaN;const [h,m]=s.split(':').map(Number);return h<24&&m<60?h*60+m:NaN;}
export const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
export const canonical=s=>String(s??'').trim().toLocaleLowerCase('ru');
export const gradesOf=value=>value==='all'?[5,6,7,8]:value.split('-').map(Number);
export const LESSON_COLORS=['auto','rose','coral','amber','lemon','mint','teal','sky','periwinkle','lilac','stone'];
export function splitLesson(lesson,makeId=()=>crypto.randomUUID()){
 if(lesson.kind!=='lesson'||lesson.end-lesson.start!==90)throw new Error('Разделить можно обычный урок ровно на 90 минут.');
 const splitGroupId=`split-${lesson.id}`;
 return [
  {...lesson,end:lesson.start+40,split_group_id:splitGroupId},
  {...lesson,id:makeId(),start:lesson.start+40,end:lesson.start+50,subject:'Перемена',teacher_name:'',room:'',kind:'common',color_key:'stone',split_group_id:splitGroupId},
  {...lesson,id:makeId(),start:lesson.start+50,split_group_id:splitGroupId},
 ];
}
export function splitGroupsFor(rows){
 const groups=new Map(),children=new Set();
 for(const first of rows.filter(l=>l.kind==='lesson'&&l.end-l.start===40)){
  const sameGroup=l=>first.split_group_id?l.split_group_id===first.split_group_id:!l.split_group_id;
  const pause=rows.find(l=>sameGroup(l)&&l.kind==='common'&&l.subject==='Перемена'&&l.week===first.week&&l.day===first.day&&l.start===first.end&&l.end-l.start===10);
  const second=pause&&rows.find(l=>sameGroup(l)&&l.kind==='lesson'&&l.id!==first.id&&l.week===first.week&&l.day===first.day&&l.start===pause.end&&l.end-l.start===40&&l.grades.join(',')===first.grades.join(','));
  if(pause&&second){groups.set(first.id,[first,pause,second]);children.add(pause.id);children.add(second.id);}
 }
 return {groups,children};
}
export function shapeErrors(doc){
 const errors=[];
 if(!doc||!Array.isArray(doc.lessons)||!Array.isArray(doc.teachers)||!Array.isArray(doc.rooms))return ['Неверный формат расписания.'];
 if(typeof doc.source!=='string'||doc.source.length>500||!/^\d{4}-\d{2}-\d{2}$/.test(doc.cycle_start)||!Number.isFinite(Date.parse(doc.cycle_start))||new Date(`${doc.cycle_start}T12:00:00Z`).getUTCDay()!==1)errors.push('Укажите источник и корректную дату понедельника начала недели А.');
 const unique=(values)=>new Set(values).size===values.length;
 if(doc.lessons.length>2000||doc.teachers.length>200||doc.rooms.length>200)errors.push('Превышен размер расписания.');
 if(!unique(doc.lessons.map(l=>l.id)))errors.push('Повторяются идентификаторы занятий.');
 if(!unique(doc.teachers.map(t=>canonical(t.name)))||!unique(doc.rooms.map(canonical)))errors.push('Повторяются учителя или кабинеты.');
 const interval=x=>Number.isInteger(x.start)&&Number.isInteger(x.end)&&x.start>=0&&x.end<=1440&&x.start<x.end;
 for(const t of doc.teachers){if(typeof t.name!=='string'||!t.name.trim()||t.name.length>160||!Array.isArray(t.windows)||t.windows.some(w=>!DAYS.includes(w.day)||!interval(w)))errors.push('Некорректные окна учителя.');}
 if(doc.rooms.some(r=>typeof r!=='string'||!r.trim()||r.length>80))errors.push('Некорректный кабинет.');
  for(const l of doc.lessons){if(typeof l.id!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(l.id)||!['A','B'].includes(l.week)||!DAYS.includes(l.day)||!interval(l)||!Array.isArray(l.grades)||!l.grades.length||!unique(l.grades)||l.grades.some(g=>![5,6,7,8].includes(g))||!['lesson','self','common','activity'].includes(l.kind)||typeof l.subject!=='string'||!l.subject.trim()||l.subject.length>120||typeof l.teacher_name!=='string'||l.teacher_name.length>160||typeof l.room!=='string'||l.room.length>80||l.color_key!==undefined&&!LESSON_COLORS.includes(l.color_key))errors.push(`Некорректное занятие ${l.id||''}.`);}
 return [...new Set(errors)];
}
export function validateSchedule(doc){
 const issues=shapeErrors(doc).map(message=>({code:'format',ids:[],message}));if(issues.length)return issues;
 const add=(code,ids,message)=>issues.push({code,ids,message});
 for(const l of doc.lessons){
  const label=`${l.week==='A'?'А':'Б'} · ${l.day} ${time(l.start)} · ${l.grades.join('+')} кл. · ${l.subject}`;
  const teacher=doc.teachers.find(t=>canonical(t.name)===canonical(l.teacher_name));
  if(l.teacher_name&&!teacher)add('teacher',[l.id],`${label}: учитель «${l.teacher_name}» отсутствует в справочнике.`);
  else if(teacher&&!teacher.windows.some(w=>w.day===l.day&&w.start<=l.start&&w.end>=l.end))add('availability',[l.id],`${label}: вне доступного времени ${teacher.name}.`);
  if(l.kind!=='common'&&!l.teacher_name.trim())add('missing-teacher',[l.id],`${label}: не назначен ответственный.`);
  if(l.kind!=='common'&&!l.room.trim())add('missing-room',[l.id],`${label}: не назначен кабинет.`);
  if(l.room&&!doc.rooms.some(r=>canonical(r)===canonical(l.room)))add('room',[l.id],`${label}: кабинет «${l.room}» отсутствует в справочнике.`);
 }
 for(let i=0;i<doc.lessons.length;i++)for(let j=i+1;j<doc.lessons.length;j++){
  const a=doc.lessons[i],b=doc.lessons[j];if(a.week!==b.week||a.day!==b.day||!overlaps(a,b))continue;
  const label=`${a.week==='A'?'А':'Б'} · ${a.day} ${time(Math.max(a.start,b.start))}: «${a.subject}» (${a.grades.join('+')}) и «${b.subject}» (${b.grades.join('+')})`;
  if(a.teacher_name.trim()&&canonical(a.teacher_name)===canonical(b.teacher_name))add('teacher-overlap',[a.id,b.id],`${label} — занят учитель ${a.teacher_name}.`);
  if(a.room.trim()&&canonical(a.room)===canonical(b.room))add('room-overlap',[a.id,b.id],`${label} — занят кабинет ${a.room}.`);
  if(a.grades.some(g=>b.grades.includes(g)))add('class-overlap',[a.id,b.id],`${label} — пересечение у класса.`);
 }
 return issues;
}
export function relatedAssignments(lesson,rows){return rows.filter(r=>lesson.grades.includes(r.grade)&&(lesson.kind==='self'||canonical(r.subject)===canonical(lesson.subject)));}
