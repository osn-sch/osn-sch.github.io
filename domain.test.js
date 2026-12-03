import test from 'node:test';
import assert from 'node:assert/strict';
import {monday,weekNumber,aggregate,statusOf} from './domain.js';
test('Неделя начинается в понедельник, включая переход года',()=>{
  assert.equal(monday('2027-01-03'),'2026-12-28');
  assert.equal(monday('2027-01-04'),'2027-01-04');
  assert.equal(weekNumber('2026-09-07','2026-09-01'),2);
  assert.equal(weekNumber('2026-08-31','2026-09-01'),1);
});
test('Нагрузка суммируется по классу и сроку, не смешивая классы',()=>{
  const result=aggregate([{grade:5,due_date:'2026-12-04',minutes:20},{grade:5,due_date:'2026-12-04',minutes:30},{grade:6,due_date:'2026-12-04',minutes:15},{grade:5,due_date:'2026-12-05',minutes:10}]);
  assert.deepEqual(result,[{date:'2026-12-04',grade:5,minutes:50,count:2},{date:'2026-12-04',grade:6,minutes:15,count:1},{date:'2026-12-05',grade:5,minutes:10,count:1}]);
});
test('Завершённое задание не становится просроченным',()=>{
  assert.equal(statusOf({status:'done',due_date:'2000-01-01'}),'done');
  assert.equal(statusOf({status:'partial',due_date:'2000-01-01'}),'overdue');
  assert.equal(statusOf({status:'planned',due_date:'2099-01-01'}),'planned');
});
