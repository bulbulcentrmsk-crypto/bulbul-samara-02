import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { GoCRM, options, VK, verifyCommunity } from './clients.mjs';
import { Desk } from './service.mjs';
import { decide, initial } from './dialogue.mjs';
import { handler } from './server.mjs';
import { survey } from './history.mjs';

const hour={id:48,version:3,duration:30,datetime:'2099-12-15 18:30:00',isSigned:false,center:{id:31},schedule:{id:7,name:'Ванны'},service:{id:5,name:'Ванны'},instructors:[{id:2,displayName:'Тестовый инструктор'}],checkIndividual:true};
const sess={card:4,token:'fixture'};
const fakeNow=new Date('2026-12-13T10:00:00Z');
function message(n,text,peer=12,type='message_new'){return {type,group_id:3,object:{message:{peer_id:peer,from_id:peer,conversation_message_id:n,text}}};}
function desk(crm={},path=':memory:'){
  const sent=[];const vk={send:async(peer,text,rid)=>{sent.push({peer,text,rid});return 10;}};
  const d=new Desk(path,{group:3,crm,vk,wayId:1,now:()=>+fakeNow});d.sent=sent;return d;
}
async function say(d,n,text){d.receive(message(n,text));while(await d.work());return d.sent.at(-1)?.text;}
function backend(){
  const rows=[];const writes=[], schedule=[structuredClone(hour)];
  const transport=async(url,request)=>{
    assert.equal(url.host,'bbc.bulbulcentr.ru');
    const api=url.pathname.split('/').pop(),method=request.method;
    let data;
    if(api==='leads'){const body=JSON.parse(request.body);writes.push({api,body});data={...body,id:27};}
    else{
      assert.equal(request.headers.Authorization,'Bearer fixture');assert.equal(request.headers['APP-TOKEN'],'test-app');
      if(api==='profile')data={type:'client',id:4,centerId:31,family:[]};
      else if(api==='hours')data=schedule;
      else if(api==='client-hours'&&method==='GET')data=rows;
      else if(api==='client-hours'&&method==='POST'){
        const b=JSON.parse(request.body);writes.push({api,method,body:b});
        rows.push({id:62,individual:true,split:false,trial:false,visited:false,missed:false,checkUnsubscribe:true,hour:structuredClone(hour)});
        data={id:62};
      }else if(api==='client-hours'&&method==='DELETE'){
        const b=JSON.parse(request.body);assert.deepEqual(b,{clientHourId:62,hourId:48,version:3});writes.push({api,method,body:b});
        rows.splice(0);data={result:true};
      }else throw Error('unexpected path');
    }
    return Response.json({status:'success',data});
  };
  return {crm:new GoCRM('test-app',transport),writes,schedule,rows};
}
test('first-visit lead is confirmed by parent, recorded once, never reported as a booking',async()=>{
  const {crm,writes}=backend(),d=desk(crm);
  await say(d,1,'Хочу на первое занятие');await say(d,2,'Пушкина');await say(d,3,'Тест');await say(d,4,'+7 000 000 00 00');
  assert.equal(writes.length,0);const reply=await say(d,5,'подтверждаю');await say(d,5,'подтверждаю');
  assert.match(reply,/согласует/);assert.equal(writes.length,1);assert.equal(writes[0].body.center_id,82);assert.equal(writes[0].body.way_id,1);
  assert.equal(d.db.prepare("SELECT count(*) n FROM journal WHERE kind='crm_confirmed_lead'").get().n,1);
  d.db.close();
});
test('verified booking, callback replay, and cancellation reconcile against client calendar',async()=>{
  const {crm,writes,rows}=backend(),d=desk(crm);d.sessions.set(12,{...sess,until:+fakeNow+300000});
  await say(d,1,'Запишите на Лукачёва 2099-12-15');assert.match(d.sent[0].text,/18:30/);
  await say(d,2,'1');assert.equal(writes.length,0);assert.match(await say(d,3,'да'),/Запись подтверждена/);
  await say(d,3,'да');await say(d,4,'Отмените занятие');await say(d,5,'1');assert.match(await say(d,6,'подтверждаю'),/Запись отменена/);
  assert.deepEqual(writes.map(x=>x.method),['POST','DELETE']);assert.equal(rows.length,0);d.db.close();
});
test('changed slot and mismatching family are stopped before mutation',async()=>{
  const {crm,writes,schedule}=backend();const [slot]=await crm.slots(sess,31,'2099-12-15');schedule[0].version++;
  await assert.rejects(crm.book(sess,slot),/SLOT_CHANGED/);await assert.rejects(crm.profile({...sess,card:5}),/CARD_REVIEW/);assert.equal(writes.length,0);
  assert.deepEqual(options([hour],92),[]);assert.deepEqual(options([{...hour,isSigned:true}],31),[]);
});
test('medical question, ambiguous change, negative reply and requested time',async()=>{
  const ctx={now:fakeNow,crm:{slots:async()=>options([hour],31)},session:sess};
  assert.equal((await decide(initial(),{text:'У нас температура'},ctx)).state.stage,'human');
  assert.equal((await decide(initial(),{text:'Перенести запись на завтра'},ctx)).queue,'move');
  assert.equal((await decide({stage:'book_confirm'},{text:'не записывайте'},ctx)).operation,undefined);
  const a=await decide(initial(),{text:'Запишите завтра после 20'},ctx);assert.equal(a.state.after,'20:00');
  const b=await decide(a.state,{text:'Лукачева'},ctx);assert.match(b.reply,/не нашла/);
  const c=await decide(initial(),{text:'Сколько стоит пробное и как записаться?'},ctx);assert.match(c.reply,/0 ₽/);assert.match(c.reply,/адрес/);
});
test('no repeat CRM mutation after uncertain receipt or process interruption',async()=>{
  let posts=0;const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'desk-test-')),file=path.join(tmp,'state');
  try{
    const d=desk({lead:async()=>{posts++;throw Error('network');}},file);
    d.set(12,1,{center:31,stage:'lead_confirm',intent:'first',name:'Тест',phone:'70000000000'});await say(d,2,'да');
    await say(d,2,'да');assert.equal(posts,1);assert.equal(d.state(12).stage,'human');
    d.receive(message(3,'да',15));d.db.prepare("UPDATE inbox SET status='writing' WHERE peer=15").run();d.db.close();
    const restarted=desk({},file);restarted.recover();assert.equal(restarted.state(15).stage,'human');assert.equal(await restarted.work(),false);restarted.db.close();
  }finally{await fs.rm(tmp,{recursive:true});}
});
test('operator takeover and stop suppress pending replies, failed delivery does not block another parent',async()=>{
  const d=desk(),send=d.vk.send;d.vk.send=async(peer,...rest)=>{if(peer===12)throw Error('VK_6');return send(peer,...rest);};
  d.receive(message(1,'Здравствуйте'));await d.work();await d.work();d.receive(message(1,'Привет',14));await d.work();await d.work();assert.equal(d.sent[0].peer,14);
  d.receive(message(2,'не пишите'));d.receive(message(3,'здравствуйте'));d.receive(message(4,'ответ сотрудника',12,'message_reply'));while(await d.work());
  assert.equal(d.state(12).stage,'stopped');assert.equal(d.sent.length,1);
  d.receive(message(2,'Текст',14,'message_reply'));assert.equal(d.state(14).stage,'human');d.db.close();
});
test('CRM event acknowledged only with matching persistent reference',async()=>{
  const d=desk();d.receive(message(1,'Привет'));
  await assert.rejects(d.sync(async()=>({ok:true})),/UNVERIFIED/);let key;
  await d.sync(async e=>{key=e.event_key;return {event_key:key,crm_ref:'fixture'}});assert.ok(key);assert.equal(await d.sync(async()=>{}),false);d.db.close();
});
test('VK callback authenticates group and secret; binding needs verified CRM card',async()=>{
  const {crm}=backend(),d=desk(crm);const server=http.createServer(handler(d,{secret:'s',confirmation:'c',bindKey:'k'}));server.listen(0,'127.0.0.1');await once(server,'listening');
  const call=(url,x,key)=>fetch('http://127.0.0.1:'+server.address().port+url,{method:'POST',headers:{Authorization:'Bearer '+(key||'')},body:JSON.stringify(x)});
  try{assert.equal((await call('/vk',{type:'confirmation',group_id:4,secret:'s'})).status,403);
    assert.equal((await call('/vk',{type:'confirmation',group_id:3,secret:'x'})).status,403);
    assert.equal(await (await call('/vk',{type:'confirmation',group_id:3,secret:'s'})).text(),'c');
    const b={group_id:3,verified_vk_user_id:12,active_card_id:4,crm_access_token:'fixture',consent:true,expires_at:+fakeNow+100000};
    assert.equal((await call('/internal/session',b)).status,403);assert.equal((await call('/internal/session',b,'k')).status,204);
    assert.equal(d.session(12).card,4);assert.equal((await call('/internal/session',{...b,active_card_id:7},'k')).status,503);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));d.db.close();}
});
test('VK receipt uses stable random id and community ownership is checked',async()=>{
  const seen=[];const vk=new VK('fixture',async(url,r)=>{seen.push(r.body.get('random_id'));return Response.json({response:19});});
  await vk.send(12,'text',31);await vk.send(12,'text',31);assert.deepEqual(seen,['31','31']);
  await assert.rejects(verifyCommunity({call:async()=>({groups:[{id:4,screen_name:'other'}]})},3));
});
test('survey goes beyond 200 conversations and paginates history, reports incomplete reads',async()=>{
  const vk={call:async(method,p)=>{
    if(method==='messages.getConversations'){const all=Array.from({length:203},(_,i)=>({conversation:{peer:{id:i+1}}}));return {count:all.length,items:all.slice(p.offset,p.offset+200)};}
    const size=p.peer_id===1?237:1,items=Array.from({length:size},(_,i)=>({id:size-i,conversation_message_id:size-i,date:5,text:'Сколько стоит?',out:0}));
    if(p.peer_id===2)throw Error('VK_15');return {count:size,items:items.slice(p.offset,p.offset+200)};
  }};
  let count=0;const r=await survey(vk,{writeQuestion:async()=>{count++;},cutoff:6});
  assert.equal(r.listed,203);assert.equal(r.complete_dialogues,202);assert.equal(r.partial_dialogues,1);assert.equal(r.complete,false);
  assert.equal(count,438);assert.equal(r.topics.price.conversations,202);
});
