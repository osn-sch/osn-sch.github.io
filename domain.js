export const iso = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const today = () => iso(new Date());
export function monday(value){const d=new Date(`${value}T12:00:00`);d.setDate(d.getDate()-(d.getDay()+6)%7);return iso(d);}
export function weekNumber(value,start){return Math.round((Date.parse(monday(value))-Date.parse(monday(start)))/604800000)+1;}
export function statusOf(row){return row.status!=='done'&&row.due_date<today()?'overdue':row.status;}
export function aggregate(rows){const groups=new Map();for(const row of rows){const key=`${row.due_date}|${row.grade}`;const item=groups.get(key)||{date:row.due_date,grade:row.grade,minutes:0,count:0};item.minutes+=row.minutes;item.count++;groups.set(key,item);}return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.grade-b.grade);}
