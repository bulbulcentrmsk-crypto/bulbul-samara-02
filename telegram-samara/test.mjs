import {processUpdate} from './dialogue.mjs';
export async function checks(processUpdate) {
  let total=0;
  function expect(condition, label) { if (!condition) throw new Error(label); total++; }
  const time=1900000000;
  const connection={id:'link',user:{id:99,username:'pilot_account'},rights:{can_reply:true},is_enabled:true};
  const makeState=()=>({cursor:-1,cursorTime:0,ownerId:null,chats:{}});
  const input=(id,text,opts={})=>({update_id:id,business_message:{business_connection_id:'link',
    chat:{id:22,type:'private'},from:{id:22},date:time,message_id:id,text,...opts}});
  let sent=[], saved, throws=null;
  const io={now:()=>time,account:'pilot_account',allowedChat:'22',warn:()=>{},
    save:async state=>{saved=JSON.parse(JSON.stringify(state));}, connection:async()=>connection,
    send:async payload=>{if(throws) throw throws; sent.push(payload);}};
  let state=makeState();
  await processUpdate(input(10,'Хочу на занятия'),state,io);
  expect(sent.length===1 && sent[0].text.includes('сколько') && sent[0].business_connection_id==='link','First message');
  await processUpdate(input(11,'1 мес'),state,io);
  expect(sent.length===2 && sent[1].text.includes('один месяц') && state.chats['22'].stage==='human','Short age');
  state=JSON.parse(JSON.stringify(saved));
  await processUpdate(input(11,'1 мес'),state,io);
  expect(sent.length===2,'Replay after restart');
  await processUpdate(input(12,'Спасибо'),state,io);
  expect(sent.length===2,'Handoff');
  state=makeState();
  await processUpdate(input(13,'Стоп'),state,io);
  await processUpdate(input(14,'привет'),state,io);
  expect(sent.length===2 && state.chats['22'].stage==='stopped','Opt-out');
  state=makeState();
  await processUpdate(input(15,'привет',{chat:{id:33,type:'private'},from:{id:33}}),state,io);
  expect(sent.length===2,'Outside pilot chat');
  await processUpdate(input(16,'привет',{date:time-86400}),state,io);
  expect(sent.length===2,'Expired inbound');
  await processUpdate(input(17,'привет',{sender_business_bot:{id:5}}),state,io);
  expect(sent.length===2,'Own bot echo');
  await processUpdate(input(18,'привет',{from:{id:99}}),state,io);
  expect(sent.length===2 && state.chats['22'].stage==='human','Manual reply');
  state=makeState();
  await processUpdate(input(19,'привет'),state,{...io,connection:async()=>({...connection,rights:{can_reply:false}})});
  expect(sent.length===2,'Reply permission');
  await processUpdate(input(20,'привет'),state,{...io,account:'different_owner'});
  expect(sent.length===2,'Wrong account');
  throws=new Error('unknown');
  await processUpdate(input(21,'привет'),state,io);
  state=JSON.parse(JSON.stringify(saved)); throws=null;
  await processUpdate(input(21,'привет'),state,io);
  expect(sent.length===2 && state.chats['22'].stage==='review','Ambiguous delivery');
  state=makeState(); throws=Object.assign(new Error('Rate limited'),{retryAfter:1});
  let limited=false;
  try {await processUpdate(input(22,'привет'),state,io);}catch(e){limited=e.retryAfter===1;}
  throws=null;
  await processUpdate(input(22,'привет'),state,io);
  expect(limited && sent.length===3,'Retry after definite rate limit');
  return total;
}

console.log((await checks(processUpdate)) + ' Telegram dialogue checks passed');
