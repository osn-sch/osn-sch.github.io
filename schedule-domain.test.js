import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSchedule,shapeErrors,relatedAssignments,splitLesson,splitGroupsFor,LESSON_COLORS} from './schedule-domain.js';
import {seedSchedule} from './schedule-seed.js';
const fixture=()=>({source:'Test',cycle_start:'2026-11-09',rooms:['101','102'],teachers:[{name:'Первый',windows:[{day:'Пн',start:500,end:1080}]},{name:'Второй',windows:[{day:'Пн',start:500,end:1080}]}],lessons:[{id:'first',week:'A',day:'Пн',start:570,end:660,grades:[5,6],subject:'Математика',teacher_name:'Первый',room:'101',kind:'lesson'}]});
test('Пересечения учителя, кабинета и объединённого класса проверяются независимо',()=>{
 for(const [code,fields] of [['teacher-overlap',{teacher_name:'Первый',room:'102',grades:[7]}],['room-overlap',{teacher_name:'Второй',room:'101',grades:[7]}],['class-overlap',{teacher_name:'Второй',room:'102',grades:[6]}]]){
  const d=fixture();d.lessons.push({...d.lessons[0],id:'second',start:650,end:700,...fields});
  assert.deepEqual(validateSchedule(d).map(i=>i.code),[code]);
 }
});
test('Смежные интервалы и разные недели не конфликтуют',()=>{
 const d=fixture();d.lessons.push({...d.lessons[0],id:'adjacent',start:660,end:700},{...d.lessons[0],id:'other-week',week:'B'});
 assert.deepEqual(validateSchedule(d),[]);
});
test('Урок должен целиком помещаться в одно разрешённое окно',()=>{
 const d=fixture();d.teachers[0].windows=[{day:'Пн',start:500,end:600},{day:'Пн',start:620,end:1080}];
 assert.equal(validateSchedule(d)[0].code,'availability');
});
test('Неполные назначения блокируют публикацию, но имеют корректный формат черновика',()=>{
 const d=fixture();d.lessons[0].teacher_name='';d.lessons[0].room='';
 assert.deepEqual(shapeErrors(d),[]);
 assert.deepEqual(validateSchedule(d).map(i=>i.code),['missing-teacher','missing-room']);
});
test('Опорный PDF: объединённый первый блок Пн и история 5 класса Б в четверг',()=>{
 const d=seedSchedule();assert.deepEqual(shapeErrors(d),[]);
 const monday=d.lessons.find(l=>l.id==='pdf-5-A-0-0');assert.equal(monday.start,570);assert.equal(monday.end,660);
 const history=d.lessons.find(l=>l.week==='B'&&l.grades.includes(5)&&l.subject==='История'&&l.start===825);
 assert.equal(history.day,'Чт');
 assert.equal(validateSchedule(d).filter(i=>i.code.endsWith('-overlap')).length,0);
});
test('Самоподготовка связывается со всеми предметами группы, урок — со своим предметом',()=>{
 const lesson=fixture().lessons[0],rows=[{grade:5,subject:'Математика'},{grade:6,subject:'История'},{grade:7,subject:'Математика'}];
 assert.equal(relatedAssignments(lesson,rows).length,1);
 assert.equal(relatedAssignments({...lesson,kind:'self'},rows).length,2);
});
test('90-минутный урок делится на 40 минут, перемену 10 минут и ещё 40 минут',()=>{
 const parts=splitLesson({...fixture().lessons[0],start:570,end:660},(()=>{let n=0;return()=>`split-${++n}`})());
 assert.deepEqual(parts.map(l=>[l.kind,l.start,l.end]),[['lesson',570,610],['common',610,620],['lesson',620,660]]);
 assert.deepEqual(parts.map(l=>l.id),['first','split-1','split-2']);
 assert.equal(parts[1].subject,'Перемена');
 assert.equal(new Set(parts.map(l=>l.split_group_id)).size,1);
});
test('Разделённые части остаются сгруппированы после изменения названия урока',()=>{
 const parts=splitLesson({...fixture().lessons[0],start:570,end:660},(()=>{let n=0;return()=>`split-${++n}`})());
 parts[2].subject='Математика 2';
 const {groups,children}=splitGroupsFor(parts);
 assert.deepEqual(groups.get(parts[0].id),parts);
 assert.deepEqual([...children],parts.slice(1).map(l=>l.id));
});
test('Разделение ограничено 90-минутными обычными уроками, палитра содержит 10 цветов',()=>{
 assert.throws(()=>splitLesson({...fixture().lessons[0],kind:'self'}),/90 минут/);
 assert.equal(LESSON_COLORS.filter(c=>c!=='auto').length,10);
 const d=fixture();d.lessons[0].color_key='unknown';assert.match(shapeErrors(d)[0],/Некорректное занятие/);
});
