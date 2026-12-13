// Keeps client text on the organisation's machine. The reusable summary contains only counts.
import { open } from 'node:fs/promises';
import { intent } from './knowledge.mjs';
export const labels={decline:'Отказ от оформления',price:'Стоимость и абонемент',book:'Расписание и запись',first:'Первый визит',move:'Перенос',cancel:'Отмена занятия',stop:'Прекращение контакта',address:'Адрес',age:'Возраст',duration:'Длительность',format:'Формат',kit:'Подготовка',staff:'Вопрос администратору',phone:'Контакты',hello:'Приветствие',other:'Ручной разбор'};
async function conversations(vk){
  const peers=new Set();let offset=0,total=null;
  for(;;){
    const p=await vk.call('messages.getConversations',{count:200,offset,filter:'all'});
    if(!Array.isArray(p.items)||!Number.isSafeInteger(p.count))throw Error('CONVERSATIONS_SCHEMA');
    total??=p.count;
    for(const i of p.items){const id=i.conversation?.peer?.id;if(Number.isSafeInteger(id))peers.add(id);}
    offset+=p.items.length;
    if(offset>=p.count||!p.items.length)break;
  }
  return {peers,total};
}
async function messages(vk,peer,cutoff,visit){
  const seen=new Set(); let anchor=null,offset=0,total=null;
  for(;;){
    const p=await vk.call('messages.getHistory',{peer_id:peer,count:200,offset,...(anchor?{start_message_id:anchor}:{})});
    if(!Array.isArray(p.items)||!Number.isSafeInteger(p.count))throw Error('HISTORY_SCHEMA');
    total??=p.count;
    if(!anchor&&p.items.length){anchor=p.items[0].id;if(!anchor)throw Error('MISSING_ANCHOR');}
    let fresh=0;
    for(const m of p.items){
      const key=m.conversation_message_id||m.id;
      if(!key||seen.has(key))continue;seen.add(key);fresh++;
      if(m.date<=cutoff)await visit(m);
    }
    offset+=p.items.length;
    if(!p.items.length||p.items.length<200||offset>=total)break;
    if(!fresh)throw Error('PAGINATION_STALLED');
  }
  if(seen.size<total)throw Error('INCOMPLETE_HISTORY');
}
export async function survey(vk,{writeQuestion=async()=>{},cutoff=Math.floor(Date.now()/1000)}={}){
  const first=await conversations(vk);let complete=0,partial=0,incoming=0,outgoing=0,written=0,empty=0,min=null,max=null;
  const topics={};const failures={};
  for(const peer of first.peers){
    const perPeer=new Set();
    try{
      await messages(vk,peer,cutoff,async m=>{
        min=min===null?m.date:Math.min(min,m.date);max=max===null?m.date:Math.max(max,m.date);
        if(m.out){outgoing++;return;}incoming++;
        if(!String(m.text??'').trim()){empty++;return;}
        const tag=intent(m.text);perPeer.add(tag);written++;
        topics[tag]??={incoming:0,conversations:0};topics[tag].incoming++;
        await writeQuestion({dialogue:complete+partial+1,at:m.date,topic:labels[tag],text:m.text});
      });complete++;
    }catch(e){if(e.code==='ARCHIVE_WRITE')throw e;partial++;const key=/^VK_\d+$/.test(e.message)?e.message:'partial_history';failures[key]=(failures[key]||0)+1;}
    for(const tag of perPeer)topics[tag].conversations++;
  }
  const last=await conversations(vk);
  const stable=first.total===last.total && first.total===first.peers.size && last.peers.size===first.peers.size && [...last.peers].every(p=>first.peers.has(p));
  return {cutoff_utc:new Date(cutoff*1000).toISOString(),first_message_utc:min===null?null:new Date(min*1000).toISOString(),last_message_utc:max===null?null:new Date(max*1000).toISOString(),listed:first.total,unique:first.peers.size,complete_dialogues:complete,partial_dialogues:partial,stable_listing:stable,complete:stable&&!partial,incoming,outgoing,written,without_text:empty,topics,failures};
}
export async function exportHistory(vk,file){
  const handle=await open(file,'wx',0o600);
  try{
    return await survey(vk,{writeQuestion:async obj=>{
      try{await handle.writeFile(JSON.stringify(obj)+'\n');}catch{throw Object.assign(Error('archive write'),{code:'ARCHIVE_WRITE'});}
    }});
  }finally{await handle.close();}
}
