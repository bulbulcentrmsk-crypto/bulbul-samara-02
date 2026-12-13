import { centers, centerIn, centerPrompt, deskPhone, faq, intent, normalize } from './knowledge.mjs';
import { samaraDate, timeMs } from './clients.mjs';

export const initial = () => ({center:null,stage:'idle',intent:null});
const staffReply='Передаю этот вопрос администратору Самары. Если вам удобнее позвонить, наш номер '+deskPhone+'.';
const yes = s => /^(?:да|подтверждаю|да,? подтверждаю)[.! ]*$/.test(s);
const choice = (s,items) => /^\d{1,2}$/.test(s) && Number(s)>=1 ? items?.[Number(s)-1] : undefined;
const list = (items) => items.map((v,i)=>(i+1)+'. '+v.label).join('\n');
export function handoff(state,reason,reply=staffReply){return {state:{...initial(),center:state.center,stage:'human'},reply,queue:reason};}
function dateInput(s,now) {
  const d=s.match(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?:\s|$)/)?.[1];
  if(d){const t=Date.parse(d+'T08:00:00Z');if(Number.isFinite(t)&&new Date(t).toISOString().startsWith(d)&&d>=samaraDate(now))return d;}
  if(/послезавтра/.test(s)) return samaraDate(new Date(+now+2*86400000));
  if(/завтра/.test(s)) return samaraDate(new Date(+now+86400000));
  if(/сегодня/.test(s))return samaraDate(now);
  return null;
}
export async function decide(previous,message,{crm,session,now=new Date(),wayId}) {
  const state={...previous}; const raw=(message.text||'').trim(); const s=normalize(raw);
  const c=centerIn(s); const topic=intent(raw); const answer=(reply,extra={})=>({state,reply,...extra});
  if(topic==='stop'){return {state:{...initial(),stage:'stopped'},reply:null,queue:'stop'};}
  if(['human','stopped'].includes(state.stage))return answer(null);
  if(!raw||message.attachments?.length)return handoff(state,'attachment');
  if(topic==='decline')return {state:{...initial(),center:state.center},reply:'Хорошо. Оформление остановлено.'};
  if(topic==='staff'||topic==='kit'||topic==='move')return handoff(state,topic);
  const changeCenter=c && state.center && state.center!==c;
  if(c){if(changeCenter){Object.assign(state,initial(),{intent:previous.intent});delete state.name;delete state.phone;state.selected=null;state.options=null;}state.center=c;}
  const question=faq(topic,raw,state.center,now);
  if(question){
    if(['book_confirm','cancel_confirm','lead_confirm'].includes(state.stage)){
      const reset={...initial(),center:state.center};
      return {state:reset,reply:question+' Оформление приостановлено. Когда будете готовы, напишите, какое действие нужно.'};
    }
    if(topic==='price'&&/запиш|записаться|хочу на/.test(s)){
      state.intent=/перв|пробн/.test(s)?'first':'book';
      state.stage=state.center?'day':'center';
      return answer(question+' '+(state.center?'Подскажите, вы уже занимались у нас?':centerPrompt));
    }
    return answer(question);
  }
  if(/двух детей|двоих|двойня|близнец/.test(s))return handoff(state,'family');
  if((topic==='book'||state.intent==='book') && /(?:\d+\s*(?:мес|лет|год)|инструктор[ау]|тренер[ау]|в бассейн|в ванн|только к|кроме|до \d|(?:^|\s)в \d{1,2}:\d{2}|вторник|среду|четверг|пятницу|субботу|воскресенье|понедельник|индивидуальн|группов|утром|вечером|днем)/.test(s))return handoff(state,'specific_preferences');
  if(state.stage==='day' && state.intent==='book' && /нет|впервые|первый/.test(s))state.intent='first';
  if(topic==='cancel' && state.intent!=='cancel'){Object.assign(state,initial(),{center:c||previous.center,intent:'cancel'});}
  if(topic==='first' && state.intent!=='first'){Object.assign(state,initial(),{center:c||previous.center,intent:'first'});}
  if(topic==='book' && state.intent==='cancel'){Object.assign(state,initial(),{center:c||previous.center,intent:'book'});}
  const requestedDay=dateInput(s,now);
  if(requestedDay)state.day=requestedDay;
  const requestedTime=s.match(/после\s+(\d{1,2})(?::(\d{2}))?/);
  if(requestedTime){
    if(+requestedTime[1]>23||+(requestedTime[2]||0)>59)return handoff(state,'specific_preferences');
    state.after=requestedTime[1].padStart(2,'0')+':'+(requestedTime[2]||'00');
  }
  if (/^(?:нет|передумал[аи]?|не надо|не подтверждаю)[.! ]*$/.test(s)&&state.stage!=='idle') {
    return {state:{...initial(),center:state.center},reply:'Хорошо, остановилась. Текущие занятия остаются в расписании.'};
  }
  if(state.stage==='lead_name'&&topic==='other'&&raw.length<=65&&/^[\p{L}][\p{L} -]{1,63}$/u.test(raw)){
    state.name=raw;state.stage='lead_phone';return answer('Какой номер передать администратору для согласования первого визита?');
  }
  if(state.stage==='lead_phone'&&/^[+\d\s()-]+$/.test(s)){
    const phone=s.replace(/\D/g,'').replace(/^8(?=\d{10}$)/,'7');
    if(!/^7\d{10}$/.test(phone))return answer('Введите номер с кодом страны, например +7 и десять цифр.');
    state.phone=phone;state.stage='lead_confirm';
    return answer('Передать заявку на первое занятие в центр '+centers[state.center]+', телефон заканчивается на '+phone.slice(-4)+'? Ответьте «подтверждаю».');
  }
  if(state.stage==='lead_confirm'&&yes(s)){
    if(!wayId) return handoff(state,'crm_source_missing');
    return {state:{...initial(),center:state.center,stage:'human'},operation:{kind:'lead',center:state.center,name:state.name,phone:state.phone,wayId},queue:'first_visit'};
  }
  if(['book_confirm','cancel_confirm'].includes(state.stage)&&yes(s)){
    if(!session||session.card!==state.card||+now>state.until)return handoff(state,'expired_selection','Предложение устарело. Администратор проверит актуальные данные.');
    return {state:{...initial(),center:state.center},operation:{kind:state.stage==='book_confirm'?'book':'cancel',selected:state.selected,card:state.card}};
  }
  if(['book_list','cancel_list'].includes(state.stage)&&/^\d+$/.test(s)){
    if(!session||session.card!==state.card||+now>state.until)return handoff(state,'expired_selection');
    const selected=choice(s,state.options);if(!selected)return answer('Введите номер одного из предложенных вариантов.');
    state.selected=selected;state.options=null;state.stage=state.stage==='book_list'?'book_confirm':'cancel_confirm';
    return answer((state.stage==='book_confirm'?'Записать на занятие':'Отменить именно это занятие')+'? '+selected.label+'. Ответьте «подтверждаю» или «нет».');
  }
  if(topic==='first')state.intent='first';
  if(topic==='cancel')state.intent='cancel';
  if(topic==='book'&& !['first','cancel'].includes(state.intent))state.intent='book';
  if(state.intent==='cancel'){
    if(!session)return handoff(state,'verify_cancel','Для отмены администратор сверит вашу запись. До проверки занятие сохранено.');
    const start=samaraDate(now),end=samaraDate(new Date(+now+90*86400000));
    const rows=await crm.visits(session,start,end);
    const visits=rows.filter(v=>v.checkUnsubscribe===true&&!v.visited&&!v.missed&&centers[v.hour?.center?.id]&&
      (!state.center||+v.hour.center.id===state.center)&&timeMs(v.hour?.datetime)>+now&&v.hour?.version>0);
    if(!visits.length)return handoff(state,'no_cancellable_visit','Доступной для отмены записи в ближайшие 90 дней не нашла. Передаю вопрос администратору.');
    state.stage='cancel_list';state.card=session.card;state.until=+now+240000;
    state.options=visits.slice(0,8).map(v=>({id:+v.id,hour:+v.hour.id,version:v.hour.version,day:v.hour.datetime.slice(0,10),datetime:v.hour.datetime,center:+v.hour.center.id,label:v.hour.datetime.slice(0,16)+' · '+centers[v.hour.center.id]+' · '+(v.hour.service?.name||v.hour.schedule?.name||'занятие')}));
    return answer('Какую запись отменить? Выберите номер.\n'+list(state.options));
  }
  if(state.intent==='book'||state.intent==='first'){
    if(!state.center){state.stage='center';return answer(centerPrompt);}
    if(state.intent==='book'&&!session)return handoff(state,'unbound_booking','Администратор проверит вашу карточку и свободное время в центре '+centers[state.center]+'. Если это первое посещение, сообщите ему об этом.');
    if(state.intent==='first'){
      if(state.stage==='lead_phone')return answer('Нужен номер, по которому администратор согласует визит.');
      if(state.stage==='lead_confirm')return answer('Для передачи заявки ответьте «подтверждаю» или «нет».');
      state.stage='lead_name';
      return answer((state.intent==='first'?'Первый визит согласует администратор. ':'Помогу оформить запрос администратору. ')+'Вы выбрали '+centers[state.center]+'. Как к вам обращаться?');
    }
    const day=dateInput(s,now)||state.day;
    if(!day){state.stage='day';return answer('На какой день посмотреть расписание? Можно написать «завтра» или дату в формате ГГГГ-ММ-ДД.');}
    state.day=day;
    let slots=await crm.slots(session,state.center,day);
    if(state.after)slots=slots.filter(v=>v.payload.datetime.slice(11,16)>=state.after);
    if(!slots.length){state.day=null;state.stage='day';return answer('На этот день подходящих вариантов не нашла. На какую другую дату посмотреть?');}
    state.stage='book_list';state.options=slots.slice(0,8);state.card=session.card;state.until=+now+240000;
    return answer('Доступные варианты по местному времени. Выберите номер.\n'+list(state.options));
  }
  if(topic==='other'&&state.stage==='idle')return handoff(state,'unclassified');
  return answer('Уточните, пожалуйста: хотите записаться, узнать стоимость или отменить занятие?');
}
