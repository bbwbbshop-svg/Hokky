const test=require('node:test'),a=require('node:assert/strict'),m=require('./model.js');
test('new event contains seven sections and checklist',()=>{let e=m.make('Forum');a.equal(e.tabs.length,7);a.equal(e.tabs.at(-1).name,'Задачи');a.equal(e.tabs.at(-1).blocks[0].type,'check')});
test('migration preserves existing content and adds tasks',()=>{let e=m.normalize({name:'Old',date:'2026-01-01',tabs:[{name:'Обзор',blocks:[{title:'x',body:'hello',type:'text'}]}]});a.equal(e.tabs[0].blocks[0].body,'hello');a.equal(e.tabs.at(-1).name,'Задачи')});
test('moving out of bounds keeps position',()=>a.deepEqual(m.move([1,2],0,-1),[1,2]));
test('snapshot independent of draft',()=>{let e=m.make('A'),p=m.clone(e);e.tabs[0].name='B';a.equal(p.tabs[0].name,'Обзор')});
test('safe links reject executable protocols',()=>{a.equal(m.safeLink('javascript:alert(1)'),null);a.equal(m.safeLink('https://example.com/'),'https://example.com/')});
test('task audit marks and reverses completion',()=>{let q=m.task('Check');m.toggle(q,'operator');a.equal(q.done,true);a.equal(q.history[0].actor,'operator');m.toggle(q,'operator');a.equal(q.done,false);a.equal(q.history.length,2)});
