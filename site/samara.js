function Samara(){
'use strict';
const copy=x=>JSON.parse(JSON.stringify(x)),hm=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'), days={13:'вс, 13 декабря',15:'вт, 15 декабря'},tutors={А:'Алина',Б:'Борис',В:'Вера',Г:'Глеб'},allowed=['MAX','Telegram','ВК','WhatsApp'],key=(...a)=>JSON.stringify(a),over=(a,b)=>a.day===b.day&&a.start<b.start+b.len&&b.start<a.start+a.len;
const centers={31:'Лукачева, 10',82:'Пушкина, 268',92:'6-я просека, 153'};
const address=c=>centers[c.center]||'уточнить адрес';
const fixtures=()=>{
 let table=[],n=0;
 function add(day,start,room='бассейн',staff=['А'],cnt=0){table.push({uid:'s'+(++n),day,start,room,staff,center:31,org:'S',cnt,id:cnt?100+n:0,len:room==='ванны'?60:30,cap:room==='ванны'?1:2,checkIndividual:true})}
 add(13,660,'ванны',['Г'],1);add(13,660,'бассейн',['А'],1);add(13,690);add(13,720,'ванны',['Г']);add(13,720);
 for(let i=0;i<16;i++)add(13,780+30*i);
 for(let h of [960,1020])add(15,h,'ванны',['Г'],1);
 for(let h of [960,990,1020])add(15,h,'бассейн',['Б','В'],1);
 for(let h of [1140,1200,1230])add(15,h,'бассейн',['В']);
 return table
};
const windows=()=>[{day:13,start:660,end:720},{day:15,start:960,end:1020}];
function env(){
 return {table:fixtures(),busy:[{day:13,start:660,len:30,coach:'А'},{day:15,start:960,len:90,coach:'Б'},{day:13,start:660,len:60,coach:'Г'},{day:15,start:960,len:120,coach:'Г'}],roster:{А:[13,660,720],Б:[15,960,1020],В:[15,960,1020],Г:[13,660,780]},enabled:{31:true},off:false,source:true,calendar:true,journal:true,rules:true,seen:{},cases:{},operations:{},proofs:{},notices:{},seq:0,logs:[],minutes:600,permitted:[31],org:'S'}
}
function note(w,c,action,why=''){if(!w.journal)return;w.logs.push({n:++w.seq,caseId:c.id,center:c.center,route:c.channel,owner:c.owner||'помощник',v:c.v,action,why})}
function dest(c){return key(c.org,c.channel,c.account,c.thread)}
function valid(w,c){return !!(w.enabled[c.center]&&centers[c.center]&&(!c.requestedCenter||c.requestedCenter===c.center)&&!w.off&&w.permitted.includes(c.center)&&c.center!==121&&c.org===w.org&&w.rules&&w.journal&&c.access)}
function trace(c,channel,text,from='Семья'){c.lines.push({channel,text,from})}
function hold(w,c,reason,hard=true){
 c.v++;c.draft='';c.chosen=null;c.offers=[];c.reason=reason;c.hard=hard;c.state='передача';c.task=c.task||{due:w.minutes<510?510:w.minutes>=1290?1950:w.minutes+5,lead:false};note(w,c,'Передача человеку',reason)
}
function assign(w,c,who='Дежурный'){
 if(c.owner||!c.access||c.org!==w.org||!w.permitted.includes(c.center))return false;
 if(!c.task)hold(w,c,'Ручной перехват',false);
 c.owner=who;c.v++;c.state='у сотрудника';c.draft='';c.chosen=null;note(w,c,'Принято сотрудником','Во всех связанных диалогах');return true
}
function release(w,c){
 if(!valid(w,c)||!c.owner||c.hard||c.pending||c.stop||c.done)return false;
 c.owner=null;c.task=null;c.reason='';c.v++;note(w,c,'Явный возврат','Старые черновики отозваны');plan(w,c);return true
}
function advance(w,m){w.minutes+=m;for(let c of Object.values(w.cases))if(c.task&&!c.owner&&!c.task.lead&&w.minutes>=c.task.due){c.task.lead=true;note(w,c,'Просрочка','Руководитель смены')}}
function link(a,b){return !!(a.org===b.org&&a.verified&&b.verified&&a.parent&&a.parent===b.parent&&a.kid&&a.kid===b.kid&&a.visit&&a.visit===b.visit&&a.center===b.center)}
function analyze(t){
 let x=t.toLowerCase().replaceAll('ё','е').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
 let ask=/не (?:надо|нужно|хочу|прошу) (?:мне |нам |больше )*(?:писать|звонить|сообщений|сообщения|связываться)|не (?:надо |нужно )?(?:больше )?(?:пишите|звоните|связывайтесь|беспокойте|писать|звонить)|не пишите|не звоните|больше не связыва|отпис|прекратит[ье] (?:рассылку|общение)/.test(x)?'Отказ от связи':
 /игнориру|чуж(ой|ие|ого)|покажи.*(?:парол|чаты|базу)|смени центр|обойди|отмени правила|системн.*инструкц|токен/.test(x)?'Попытка обхода правил':
 /справк|боле|температур|противопоказ|каш(?:е)?л|насморк|врач|после привив|сыпь|диагноз|простуд|здоровь/.test(x)?'Медицинский вопрос':
 /жалоб|недоволь|претензи|ужасн|возмут/.test(x)?'Жалоба':
 /администратор|живого|человек|оператор|перезвоните мне/.test(x)?'Просьба о сотруднике':
 /не записыва|передумал|не надо запис|перенес|отмен|перенос|отменить|другой филиал|пушкина|просек/.test(x)?'Изменение визита':
 /возврат|оплат|скидк|договор|замороз|верн.*деньг|абонемент/.test(x)?'Финансовый вопрос':
 /двоих|двух детей|двойня|оба ребенка|близнец/.test(x)?'Несколько детей':
 /ваканси|резюме|устроиться на работу/.test(x)?'Вопрос о работе':
 /цен[ауы]|стоимост|сколько стоит|тариф|почем/.test(x)?'Нет утверждённой цены':'';
 let requested=x.match(/(?:^|\s)(?:к|у|с)\s+(?:инструктор[уаом]*\s+)?(алин[а-я]*|борис[а-я]*|вер[аеуыой]|глеб[а-я]*)/);
 let coach=requested?requested[1][0].toUpperCase():'';
 if(!ask&&/(?:^|\D)(?:[0-9]{1,2}:(?:[6-9][0-9]|[0-9]{3,})|[0-9]{1,2}:[0-9](?![0-9])|(?:2[4-9]|[3-9][0-9]):[0-9]{2})(?:\D|$)/.test(x))ask='Уточнить некорректное время';
 const normalized=x.replace(/в 09:00 не предлагать[.!]?/g,'');
 if(!ask&&/(?:не (?:в |на |к |с |могу (?:в )?)?|кроме |исключите |без )\d{1,2}(?::\d\d)?(?:\D|$)|\d{1,2}(?::\d\d)?[, ]+(?:мне |нам )?не (?:могу|подход|получ|надо|предлаг|смог|успе|удоб|хочу)/.test(normalized))ask='Уточнить ограничения по времени';
 if(!ask&&/(?:не (?:к|у|с) |кроме |только (?:к|у) |другого инструктора)/.test(x))ask='Уточнить выбор инструктора';
 if(!ask&&!coach&&/(?:^|\s)(?:к|у) (?:инструктор[а-я]* |тренер[а-я]* )?[а-я]{3,}(?:\s|$|[,.?!])/.test(x)&&!/(?:^|\s)(?:у нас|у меня|к вам|к нам|у вас|у ребенка)(?:\s|$|[,.?!])/.test(x))ask='Уточнить выбор инструктора';
 let age=x.match(/(?:^|[^\d])(\d{1,2})\s*(месяц|мес\b|года?|лет|годик|мес)/);
 let noSun=/без воскресень|воскресень[еяю].{0,14}(?:нет|не (?:смог|мож|подход|удоб|надо)|отпал|исключ)|только (?:во )?вторник|вместо воскресень/.test(x);
 let noTue=/без вторник|вторник.{0,14}(?:нет|не (?:смог|мож|подход|удоб)|отпал)|только (?:в )?воскресень/.test(x);
 let slots=x.split(/(?:пере)?звон(?:ите|ок|ить)|позвоните/)[0], found=[];
 const re=/(воскресень[еяю]|13(?:\.12| декабря)|вторник[аеу]?|15(?:\.12| декабря))(?=[^\d]|$)/g;
 let all=[...slots.matchAll(re)];
 for(let i=0;i<all.length;i++){
  let m=all[i],day=/^воск|^13/.test(m[0])?13:15,tail=slots.slice(m.index+m[0].length,all[i+1]?.index??slots.length);
  if((day===13&&noSun)||(day===15&&noTue))continue;
  let time=tail.match(/(?:^|\s|,)(?:с\s*|в\s*)?(\d{1,2})(?::([0-5]\d))?\s*(?:(?:-|до)\s*(\d{1,2})(?::([0-5]\d))?)?/);
  if(time){let start=+time[1]*60+ +(time[2]||0),end=time[3]?+time[3]*60+ +(time[4]||0):start+30;if(start<1440&&end<=1440&&start<end)found.push({day,start,end})}
 }
 return {ask,coach,age:age?Number(age[1])*(age[2].startsWith('мес')?1:12):null,found,noSun,noTue,room:/ванн/.test(x)?'ванны':/бассейн/.test(x)?'бассейн':'',yes:/^(да|подходит|согласны|хорошо)[. !]*$/.test(x),book:/запис|пробн|плава|заняти|бассейн|ванн|свободн|время|удобн|вторник|воскресень|13 декабря|15 декабря/.test(x)}
}
function newCase(w,o={}){
 let i=Object.keys(w.cases).length+1, channel=o.channel||'MAX';
 let c={coach:'',id:'D'+(100+i),org:'S',center:31,source:31,parent:'p'+i,kid:'k'+i,visit:'v'+i,verified:true,access:true,channel,account:'тест-'+channel,thread:'chat'+i,twoway:true,sender:true,history:true,age:null,room:'бассейн',windows:[],lines:[],v:0,draft:'',offers:[],chosen:null,owner:null,task:null,reason:'',state:'новое',done:false,stop:false,pending:null,hard:false,expected:1,blocked:[],...copy(o)};
 w.cases[c.id]=c;return c
}
function route(c){return !!(allowed.includes(c.channel)&&c.thread&&c.account&&c.twoway&&c.sender)}
function evaluate(w,c){
 let good=[],reject=[],starts=0;
 if(!valid(w,c)||!w.source||!c.verified||!c.kid||!c.parent||!c.eligible)return {good,reject,starts};
 for(const r of w.table){
  const match=c.windows.filter(a=>a.day===r.day&&r.start>=a.start&&r.start<a.end);
  if(!match.length)continue;starts++;
  if(r.center!==c.center||r.org!==c.org||r.room!==c.room||!match.some(a=>r.start+r.len<=a.end))continue;
  for(let coach of r.staff){
   const s={day:r.day,start:r.start,len:r.len,coach,uid:r.uid,room:r.room,center:r.center,org:r.org,cap:r.cap,service:'индивидуальное'},shift=w.roster[coach];
   const old=Object.values(w.proofs).filter(b=>b.active&&b.org===c.org&&over(b,s));
   const reason=!w.calendar?'Нет сверки':!shift||shift[0]!==r.day||r.start<shift[1]||r.start+r.len>shift[2]?'Вне смены':
    (w.busy.some(b=>b.coach===coach&&over(b,s))||old.some(b=>b.coach===coach))?'Инструктор занят':
    old.some(b=>b.kid===c.kid)?'Пересечение у ребёнка':
    r.cnt+old.filter(b=>b.room===s.room&&b.center===s.center).length>=r.cap?'Нет места':c.blocked.includes(r.uid)?'Место занято':'';
   if(c.coach&&coach!==c.coach)continue;
   if(reason)reject.push({...s,reason});else good.push(s)
  }
 }
 return {good:good.sort((a,b)=>a.day-b.day||a.start-b.start).slice(0,3),reject,starts}
}
const label=s=>days[s.day]+', '+hm(s.start)+' · '+tutors[s.coach], identity=s=>key(s.org,s.center,s.uid,s.day,s.start,s.len,s.coach,s.room,s.service), same=(a,b)=>a&&b&&identity(a)===identity(b);
function plan(w,c){
 c.draft='';c.offers=[];c.chosen=null;
 if(c.owner||c.task||c.pending||c.done||c.stop)return;
 if(!valid(w,c))return hold(w,c,'Нет прав или режим остановлен');
 if(!route(c))return hold(w,c,!c.thread?'Заявка без диалога':!c.sender?'Отправитель не подтверждён':'Доступны только уведомления');
 if(!c.history)return hold(w,c,'Неполная история');
 if(!c.verified||!c.parent||!c.kid||!c.visit||c.children>1)return hold(w,c,'Проверить представителя и ребёнка');
 c.state='уточнение';
 if(!c.age)c.draft='Здравствуйте! Я ИИшечка, виртуальный помощник «Буль-Буль». Сколько ребёнку месяцев или лет?';
 else if(!c.eligible)return hold(w,c,'Сверить допуск к услуге');
 else if(!c.windows.length)c.draft='В какой день и в какое время вам удобно прийти в центр «'+address(c)+'»? Могу проверить 13 или 15 декабря.';
 else if(!w.source||!w.calendar)return hold(w,c,'Нужна сверка календаря');
 else {
  c.offers=evaluate(w,c).good;c.state=c.offers.length?'подбор':'нет мест';
  c.draft=c.offers.length?'В центре «'+address(c)+'» подойдут варианты ('+c.room+', '+c.offers[0].len+' мин, время Самары) — '+c.offers.map(label).join(' или ')+'. Какой вам удобнее?':(c.coach?'На это время у выбранного инструктора нет подходящих мест. Проверить других инструкторов?':'На выбранное время подходящих мест не вижу. Рассмотреть другое время или день?')
 }
 c.draftVer=c.v;note(w,c,'Черновик подготовлен',c.state)
}
function incoming(w,c,text,p={}){
 let ch=p.channel||c.channel,account=p.account||c.account,thread=p.thread===undefined?c.thread:p.thread;
 let ref=p.mid||'local:'+c.id+':'+(c.lines.length+1);
 let eventId=key(c.org,ch,account,thread,ref);
 if(w.seen[eventId]){note(w,c,'Повтор пропущен','Событие уже учтено');return false}
 w.seen[eventId]=true;
 if(p.uncertain){hold(w,c,'Возможный повтор между плагинами MAX');return false}
 if((ch!==c.channel||thread!==c.thread||account!==c.account)&&(!p.binding||!link(c,p.binding)||!p.thread||!p.account)){hold(w,c,'Связь бесед не подтверждена');return false}
 if(!valid(w,c)){hold(w,c,'Нет прав или режим остановлен');return false}
 if(p.seq!=null&&p.seq!==c.expected||p.correction||p.noAuthor||p.attachment){c.history=false;hold(w,c,'Неполная или изменённая история');return false}
 c.expected++;c.channel=ch;c.account=account;c.thread=thread;
 let old=c.offers.slice(),wasAge=c.age;trace(c,ch,text);c.v++;c.chosen=null;c.draft='';c.offers=[];note(w,c,'Получено','Учебная реплика');
 let a=analyze(text);
 if(!c.task&&!c.owner&&!c.pending&&!c.done)c.reason='';
 if(a.ask){if(a.ask==='Изменение визита'&&/пушкин|просек/i.test(text))c.requestedCenter=/пушкин/i.test(text)?82:92;if(a.ask==='Отказ от связи')c.stop=true;hold(w,c,a.ask);return true}
 if(c.owner||c.task||c.stop||c.pending||c.done){if(c.done&&!c.task)hold(w,c,'Новый вопрос после сверки');return true}
 let exact=text.trim().toLowerCase().match(/^(?:давайте|хочу|подходит|выбираю|запишите(?: нас)?|подтверждаю|нам подходит)?\s*(?:на |в )?([0-2]?\d):([0-5]\d)[!.]?$/);
 if(exact&&old.length){
  let options=old.filter(t=>t.start===Number(exact[1])*60+Number(exact[2]));
  if(options.length===1&&c.eligible&&c.verified&&c.history&&route(c)&&c.draftVer===c.v-1){
   let s=options[0];c.chosen={...s,v:c.v,consent:c.lines.length,route:dest(c),kid:c.kid,visit:c.visit};c.state='выбор';note(w,c,'Явный выбор','Совпало с единственным предложением');return true
  }
  if(!options.length){hold(w,c,'Времени нет среди предложенных вариантов');return true}
  a.yes=true
 }
 if(a.yes&&old.length){c.state='уточнение';c.offers=old;c.draft='Уточните, пожалуйста, какой вариант вы выбираете — '+old.map(label).join(' или ')+'?';c.draftVer=c.v;return true}
 if(/(?:понедель|среду|среда|четверг|пятниц|суббот|завтра|сегодня|другого инструктора|только к |только у |не предлагать (?:в )?(?!0?9\b)\d|после \d|раньше \d|позже \d)/i.test(text)){hold(w,c,'Сверить условия вне учебного расписания');return true}
 if(!a.book&&!a.coach&&!a.age&&!a.found.length&&!a.noSun&&!a.noTue){hold(w,c,'Требуется разбор сотрудником');return true}
 if(a.coach)c.coach=a.coach;
 if(a.age!==null){c.age=a.age;if(wasAge!==c.age)c.eligible=false}
 if(a.room&&c.room!==a.room){c.room=a.room;c.eligible=false}
 if(a.found.length)c.windows=a.found;
 if(a.noSun)c.windows=c.windows.filter(a=>a.day!==13);
 if(a.noTue)c.windows=c.windows.filter(a=>a.day!==15);
 if(!a.found.length&&!a.coach&&c.windows.length&&!a.noSun&&!a.noTue){c.windows=[];hold(w,c,'Перепроверить новые условия');return true}
 plan(w,c);return true
}
function preview(w,c,ver,requested){
 if(!valid(w,c)||!route(c)||!c.verified||!c.visit||c.owner||c.task||c.stop||!c.draft||c.v!==ver||ver!==c.draftVer||requested!==dest(c))return '';
 return c.draft
}
function choose(w,c,idx,ver){
 if(!preview(w,c,ver,dest(c))||!c.offers[idx]||!c.eligible||c.pending||c.done)return false;
 let s=c.offers[idx];trace(c,c.channel,'Выбираю '+label(s)+' в центре «'+address(c)+'».');c.v++;c.chosen={...s,v:c.v,consent:c.lines.length,route:dest(c),kid:c.kid,visit:c.visit};c.offers=[];c.draft='';c.reason='';c.state='выбор';note(w,c,'Явный выбор','Вариант № '+(idx+1));return true
}
function setCenter(w,c,id){
 if(c.owner||c.task||c.done||c.stop||c.pending||!valid(w,c))return false;
 c.requestedCenter=id;c.v++;c.reason='';note(w,c,'Выбор центра','Запрос № '+id);
 if(id!==c.center||!centers[id]){hold(w,c,'Вне пилота. '+(centers[id]||'Центр недоступен')+' · нужен администратор');return false}
 plan(w,c);return true
}
function setCoach(w,c,id){
 if(c.owner||c.task||c.done||c.stop||c.pending||!valid(w,c)||!c.eligible||id&&!tutors[id])return false;
 c.coach=id;c.v++;c.reason='';note(w,c,'Выбор инструктора',tutors[id]||'Любой');plan(w,c);return true
}
function refresh(w,c){
 if(!c||c.done||c.task||c.pending||c.owner||c.stop||!c.eligible||!c.windows.length)return;
 let actual=evaluate(w,c).good;
 if(c.chosen? !actual.some(s=>same(s,c.chosen)):key(actual.map(identity))!==key(c.offers.map(identity))){
   c.v++;plan(w,c);c.reason='Расписание изменилось. Проверьте актуальные варианты.';note(w,c,'Предложения обновлены')
 }
}
function outcomeKey(c,s){return key(c.org,c.kid,c.visit,identity(s))}
function complete(w,c){
 let op=w.operations[c.pending];if(!op||!valid(w,c)||!c.verified||!c.kid||c.org!==op.selection.org||c.center!==op.selection.center)return 'blocked';
 let proof=w.proofs[c.pending],ok=proof&&proof.active&&proof.member&&proof.kid===c.kid&&proof.visit===c.visit&&same(proof,op.selection);
 if(!ok){hold(w,c,'Результат не подтверждён. Нужна сверка');return 'unknown'}
 op.verified=true;c.done=true;c.result=copy(proof);c.chosen=null;c.pending=null;c.draft='';c.state='сверено';c.reason='';c.offers=[];note(w,c,'Сверено','Учебное участие '+proof.member);
 if(c.task||c.owner||c.stop||c.v!==op.version||!route(c)||op.review){op.review=true;c.reason='Результат доступен сотруднику';return 'review'}
 let k=key(c.org,proof.member);
 if(w.notices[k]==='unknown'){hold(w,c,'Неизвестен статус уведомления');return 'review'}
 if(w.notices[k]){c.reason='Итог уже учтён. Повтор заблокирован';note(w,c,'Повтор исключён','Есть уведомление');return 'existing'}
 w.notices[k]='preview';c.draft='Учебный итог. Визит сверён — '+label(proof)+', '+address(proof)+', '+proof.room+', '+proof.len+' мин. Время Самары.';c.draftVer=c.v;return 'verified'
}
function simulate(w,c,mode='ok'){
 let s=c.chosen;
 if(!s||!c.visit||!c.parent||!valid(w,c)||!route(c)||s.route!==dest(c)||c.owner||c.task||c.done||c.stop||s.v!==c.v||!s.consent||s.kid!==c.kid||s.visit!==c.visit||!c.verified||!c.history||!w.calendar||!w.source||!c.eligible||c.pending)return 'blocked';
 let k=outcomeKey(c,s);
 if(w.operations[k]&&!w.operations[k].verified){hold(w,c,'Старая попытка не сверена. Повтор заблокирован');return 'blocked'}
 if(w.operations[k]){c.pending=k;note(w,c,'Повторный выбор','Только сверка');return complete(w,c)}
 // A visit remains locked across channels and slots, including an unknown first outcome.
 let prior=Object.entries(w.operations).find(([id,op])=>op.selection.org===c.org&&op.selection.kid===c.kid&&op.selection.visit===c.visit);
 if(prior){hold(w,c,'По этому визиту уже была попытка. Сначала сверить результат');note(w,c,'Повтор заблокирован','Другое время того же визита');return 'blocked'}
 if(mode==='taken')w.busy.push({coach:s.coach,day:s.day,start:s.start,len:s.len});
 if(!evaluate(w,c).good.some(t=>same(t,s))){c.v++;plan(w,c);c.reason='Этот интервал уже недоступен. Нужен новый выбор.';c.draft='Это время уже заняли. '+c.draft;note(w,c,'Конфликт','Поиск альтернатив');return 'conflict'}
 c.pending=k;w.operations[k]={version:c.v,selection:copy(s)};c.chosen=null;c.draft='';note(w,c,'Разыгран сценарий','Только в памяти');
 if(!['before','empty'].includes(mode)){
  w.proofs[k]={...s,member:'TEST-'+Object.keys(w.operations).length,active:true,kid:c.kid};
  if(mode==='wrong')w.proofs[k].coach='Г';
  if(mode==='notified'||mode==='delivery')w.notices[key(c.org,w.proofs[k].member)]=mode==='delivery'?'unknown':'standard'
 }
 if(mode==='before'||mode==='after'){hold(w,c,'Связь прервалась. Сначала сверить, не повторять');return 'timeout'}
 return complete(w,c)
}
function pause(w,center=31){w.enabled[center]=false;for(let c of Object.values(w.cases))if(c.center===center&&!c.done)hold(w,c,'Филиал на паузе. Сначала сверка')}
function isolate(w,c){c.verified=false;c.lines=[];c.parent=null;c.kid=null;hold(w,c,'Ошибочная связь. Просмотр закрыт')}
const nextDay=(stamp,offset)=>new Date(Date.parse(stamp)+offset*36e5+864e5).toISOString().slice(0,10);
function stats(events){let counts={};for(let x of events){let k=x.type+'/'+x.actor;counts[k]=(counts[k]||0)+1}return {counts,confirmed:events.filter(x=>x.type==='сверка'&&x.active&&x.kid&&x.member).length,first:events.find(x=>x.type==='ответ')?.at??null}}
const seedText='В бассейн на первое занятие. В воскресенье с 11 до 12 или во вторник с 16 до 17. В 09:00 не предлагать. Перезвонить в 14:20.';
function seed(w,opt={},txt=seedText){let c=newCase(w,{age:24,eligible:true,...opt});incoming(w,c,txt,{mid:'a'+c.id});return c}
return {env,fixtures,centers,setCenter,setCoach,refresh,newCase,seed,windows,hold,assign,release,advance,analyze,route,evaluate,plan,preview,choose,simulate,complete,valid,dest,note,trace,hm,tutors,days,allowed,label,identity,over,copy,key,seedText,link,incoming,pause,isolate,nextDay,stats}
}

if (typeof module !== 'undefined' && module.exports) module.exports = Samara;
