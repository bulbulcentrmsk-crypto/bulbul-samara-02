import { centers } from './knowledge.mjs';

export const crmRoot = 'https://bbc.bulbulcentr.ru/api/v3/';
const formatNames = {1:'группа',2:'индивидуально',3:'комбо'};
export function samaraDate(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Samara',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export function timeMs(value) { return Date.parse(String(value).replace(' ','T')+'+04:00'); }
function positive(x) { return Number.isSafeInteger(Number(x)) && Number(x)>0; }
export function options(rows, center, now = Date.now()) {
  const result = [];
  for (const h of rows) {
    if (+h.center?.id!==+center || !centers[center] || !positive(h.schedule?.id) ||
        !positive(h.version) || !positive(h.duration) || !Number.isInteger(h.id) || h.id<0 ||
        !Number.isFinite(timeMs(h.datetime)) || timeMs(h.datetime)<=now || h.isSigned!==false) continue;
    const coaches=(h.instructors??[]).filter(i=>positive(i.id));
    if (!coaches.length) continue; // An occupied room or absent duty roster is not an instructor offer.
    for (const [mode,flag] of [[1,'checkGroup'],[2,'checkIndividual'],[3,'checkSplit']]) {
      if (h[flag]!==true) continue;
      for (const c of coaches) {
        const payload={hourId:h.id,version:h.version,exerciseTypeId:mode,datetime:h.datetime,duration:h.duration,scheduleId:h.schedule.id,instructor:c.id};
        result.push({center:+center, payload, serviceId:h.service?.id??null,
          label:h.datetime.slice(0,16)+' · '+centers[center]+' · '+(h.service?.name||h.schedule.name)+' · '+formatNames[mode]+' · '+(c.displayName||c.name)});
      }
    }
  }
  return result.sort((a,b)=>a.payload.datetime.localeCompare(b.payload.datetime));
}
export function sameSlot(a,b) { return a.center===b.center && a.serviceId===b.serviceId && Object.keys(a.payload).every(k=>a.payload[k]===b.payload[k]); }
export class GoCRM {
  constructor(appToken, transport=fetch) {this.appToken=appToken; this.transport=transport;}
  async call(path,{query={},method='GET',body,token}={}) {
    const url=new URL(path,crmRoot);
    for(const [k,v] of Object.entries(query)) url.searchParams.set(k,String(v));
    const headers={'Accept':'application/json','Content-Type':'application/json'};
    if(token){if(!this.appToken)throw Error('CRM_APP_TOKEN_REQUIRED');headers['APP-TOKEN']=this.appToken;headers.Authorization='Bearer '+token;}
    const r=await this.transport(url,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});
    const j=await r.json(); if(!r.ok||j.status!=='success')throw Error('CRM_REJECTED_'+r.status);
    return j.data;
  }
  async profile(session) {
    if(!session?.token || !positive(session.card)) throw Error('VERIFIED_SESSION_REQUIRED');
    const p=await this.call('profile',{token:session.token});
    if(p.type!=='client'||+p.id!==+session.card|| !centers[+p.centerId] || !Array.isArray(p.family)||p.family.length) throw Error('CARD_REVIEW');
    return p;
  }
  lead(center,name,phone,wayId) {
    if(!centers[center]||!positive(wayId)) throw Error('SOURCE_REQUIRED');
    return this.call('leads',{method:'POST',body:{center_id:center,name,phone,way_id:+wayId,comment:'ВКонтакте Самара · ИИшечка · запрос первого занятия. Время предстоит согласовать.'}});
  }
  async slots(session,center,day) {
    await this.profile(session);
    const midnight=Date.parse(day+'T00:00:00+04:00');
    if(!Number.isFinite(midnight))throw Error('INVALID_DAY');
    const before=samaraDate(new Date(midnight-86400000)), after=samaraDate(new Date(midnight+86400000));
    const rows=await this.call('hours',{token:session.token,query:{center,dateStart:before+' 23:59:00',dateEnd:after+' 00:01:00'}});
    return options(rows.filter(row=>row.datetime?.startsWith(day+' ')),center);
  }
  async visits(session,day,end=day) {
    await this.profile(session);
    const records=await this.call('client-hours',{token:session.token,query:{dateStart:day,dateEnd:end}});
    if(!Array.isArray(records)) throw Error('CRM_SCHEMA');
    return records;
  }
  async book(session,slot) {
    const p=slot.payload,day=p.datetime.slice(0,10);
    if(!(await this.slots(session,slot.center,day)).some(x=>sameSlot(x,slot))) throw Error('SLOT_CHANGED');
    const before=await this.visits(session,day);
    if(before.some(x=>x.missed!==true && x.hour && timeMs(x.hour.datetime)<timeMs(p.datetime)+p.duration*60000 &&
       timeMs(x.hour.datetime)+(Number(x.hour.duration)||p.duration)*60000>timeMs(p.datetime)))throw Error('VISIT_CONFLICT');
    const created=await this.call('client-hours',{method:'POST',body:p,token:session.token});
    const after=await this.visits(session,day);
    const proof=after.find(x=>positive(created?.id)&&+x.id===+created.id&&x.hour?.datetime===p.datetime&&
      +x.hour?.center?.id===slot.center&&+x.hour?.schedule?.id===+p.scheduleId&&(!p.hourId||+x.hour.id===p.hourId)&&
      x.missed===false && x.visited===false && !x.trial &&
      (p.exerciseTypeId===2?x.individual===true:p.exerciseTypeId===3?x.split===true:!x.individual&&!x.split)&&
      x.hour?.instructors?.some(c=>+c.id===+p.instructor));
    if(!proof)throw Error('BOOKING_NEEDS_RECONCILIATION');
    return proof.id;
  }
  async cancel(session,saved) {
    const day=saved.day;
    const row=(await this.visits(session,day)).find(x=>+x.id===saved.id && +x.hour?.id===saved.hour &&
      +x.hour?.center?.id===saved.center && x.hour.datetime===saved.datetime && x.hour.version===saved.version);
    if(!row||row.checkUnsubscribe!==true||row.visited||row.missed||timeMs(row.hour.datetime)<=Date.now())throw Error('VISIT_CHANGED');
    const result=await this.call('client-hours',{method:'DELETE',token:session.token,body:{clientHourId:row.id,hourId:row.hour.id,version:row.hour.version}});
    if(result?.result!==true||(await this.visits(session,day)).some(x=>+x.id===saved.id)) throw Error('CANCEL_NEEDS_RECONCILIATION');
    return saved.id;
  }
}
export class VK {
  constructor(token,transport=fetch) {this.token=token;this.transport=transport;}
  async call(method,params={}) {
    const read=['messages.getHistory','messages.getConversations','groups.getById'].includes(method);
    for(let attempt=0;;attempt++){
      if(read)await new Promise(r=>setTimeout(r,350));
      try{return await this.request(method,params);}
      catch(error){
        if(!read||attempt>=4||!/^VK_(6|9|10|29|429|5\d\d)$/.test(error.message))throw error;
        await new Promise(r=>setTimeout(r,1000*2**attempt));
      }
    }
  }
  async request(method,params) {
    const r=await this.transport('https://api.vk.com/method/'+method,{method:'POST',body:new URLSearchParams({...params,access_token:this.token,v:'5.199'}),redirect:'error',signal:AbortSignal.timeout(12000)});
    const j=await r.json(); if(!r.ok||j.error||j.response===undefined) throw Error('VK_'+(j.error?.error_code??r.status));
    return j.response;
  }
  async send(peer,text,randomId) {
    const id=await this.call('messages.send',{peer_id:peer,message:text,random_id:randomId});
    if(!positive(id))throw Error('VK_NO_RECEIPT');
    return Number(id);
  }
}

export async function verifyCommunity(vk,expected){
  if(!positive(expected))throw Error('Missing community ID');
  const read=await vk.call('groups.getById',{});
  const group=(read.groups??read)?.[0];
  if(+group?.id!==+expected||group.screen_name!=='bulbulsamara')throw Error('Samara community check failed');
}
