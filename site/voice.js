'use strict';
// Самара. Только демонстрация. Samara() из 0.1.1 подключён без изменений.
function voiceDesk(){
 const a=Samara(),w=a.env();a.allowed.push('Голос');
 const c=a.newCase(w,{channel:'Голос',account:'учебный',thread:'session',age:null,eligible:false});
 const intro='Здравствуйте! Я ИИшечка, виртуальный администратор «Буль-Буль» в Самаре. Это учебный разговор. Чем могу помочь?';
 let last='',turns=[],stage='hello',day=0,preferred='',minute=null,miss=0,wrong=false,mode='ok',lastTime='',initial=false;
 const choices={13:'В воскресенье',15:'Во вторник'},byName={А:'Алина',Б:'Борис',В:'Вера'},days={13:'в воскресенье, 13 декабря',15:'во вторник, 15 декабря'};
 function emit(tag,reply,hints=[]){
   stage=tag;last=reply;turns.push({who:'bot',text:reply,tag});
   a.note(w,c,'Голосовой ответ',tag);
   return {tag,reply,hints}
 }
 function begin(){if(!initial){initial=true;return emit('hello',intro,['Хочу записаться','Сколько стоит занятие?','Нужен администратор'])}return {tag:stage,reply:last,hints:[]}}
 function hand(tag,reason,preface=''){
   if(c.stop&&tag!=='stop')return emit('stop','Общение остановлено.');
   if(tag==='stop')c.stop=true;
   a.hold(w,c,reason);
   return emit(tag,tag==='stop'?'Поняла. Больше не беспокою.':preface+' В тренажёре передаю вопрос администратору. Реального звонка не будет.')
 }
 function resetChoice(){c.v++;c.chosen=null;c.offers=[];c.draft='';c.reason=''}
 function slot(s){return days[s.day]+' в '+a.hm(s.start)+', инструктор '+byName[s.coach]}
 function offer(prefix=''){
   if(!c.age)return emit('age',prefix+'Сколько лет или месяцев ребёнку?',['Два года','Шесть месяцев']);
   if(!c.eligible)return hand('review','Нужно проверить возраст и услугу','Для этого возраста нужно уточнить формат занятия.');
   c.windows=a.windows().filter(o=>!day||o.day===day);c.coach=preferred;a.plan(w,c);
   if(c.task)return emit('review','Нужна проверка администратора.');
   const offers=c.offers;
   if(!offers.length){
     const busy=a.evaluate(w,c).reject.some(x=>x.reason==='Инструктор занят');
     return emit(busy?'busy':'empty',prefix+(busy?'В выбранное время инструктор занят. ':'В учебном расписании такого варианта нет. ')+'Показать все свободные варианты?',['Все варианты','Нужен администратор'])
   }
   if(minute!==null){
     let index=offers.findIndex(x=>x.start===minute);
     if(index>=0)return select(index,prefix);
     minute=null;prefix+='В это время места нет. '
   }
   let options=offers.map(s=>a.hm(s.start));
   return emit('offer',prefix+'На Лукачева, 10 '+offers.map(s=>slot(s)).join('. Ещё есть вариант ') +'. Какое время выбираете?',options)
 }
 function select(i,prefix=''){
   if(!a.choose(w,c,i,c.v))return hand('review','Устаревший выбор','Расписание изменилось.');
   minute=null;lastTime=slot(c.chosen);
   return emit('confirm',prefix+'Проверим выбор. Самара, Лукачева, 10. Индивидуальное занятие в бассейне '+lastTime+'. Подтверждаете учебную запись?',['Да, подтверждаю','Другое время'])
 }
 function confirm(){
   const value=a.simulate(w,c,mode);mode='ok';
   if(value==='verified')return emit('done','Учебная запись подтверждена. Ждём вас '+lastTime+'. В реальном расписании записи нет.',['Проверить повтор','Сколько стоит занятие?']);
   if(value==='conflict'){day=0;minute=null;preferred='';return offer('Место уже заняли. Подберём другое. ')}
   return emit('review','Не удалось сверить результат. Повтор заблокирован. Нужна проверка администратора.')
 }
 function normalize(str){
   return str.toLowerCase().replaceAll('ё','е').replace(/(\d)[. ](30|00)(?!\d)/g,'$1:$2').replace(/[.,!?"«»\-—]+/g,' ').replace(/\s+/g,' ').trim()
     .replace(/(?:половин[ау] двенадцатого|полдвенадцатого|одиннадцать (?:часов )?(?:тридцать|с половиной)|11 (?:часов )?тридцать)/g,'11:30')
     .replace(/(?:половин[ау] пятого|полпятого|(?:шестнадцать|четыре) (?:часов )?(?:тридцать|с половиной)|16 (?:часов )?тридцать)/g,'16:30')
     .replace(/шестнадцать(?: часов)?|четыре часа дня/g,'16:00')
     .replace(/одиннадцать(?: часов)?/g,'11:00').replace(/(\d+) часов (тридцать|30)/g,'$1:30')
     .replace(/(?:два|двух) год(?:а|ика)|двух лет|два годика|двадцать четыре месяца/g,'2 года')
 }
 function handle(input){
   if(!initial)begin();
   let x=normalize(String(input).slice(0,350));
   if(c.stop||c.task)return {tag:stage,reply:'',hints:[]};
   if(!x)return emit('clarify','Повторите, пожалуйста.');
   turns.push({who:'user',text:input});a.note(w,c,'Реплика родителя','Без записи звука');
   let flag=a.analyze(x).ask;
   if(/^(добрый день|здравствуйте|здравствуй|алло|привет|доброе утро|добрый вечер|вы меня слышите)$/.test(x))return emit(stage==='confirm'?'clarify':stage,'Здравствуйте! Чем могу помочь?',['Хочу записаться','Сколько стоит занятие?','Нужен администратор']);
   if(/(?:^| )больше не (?!могу|хочу запис|подходит)/.test(x))return hand('stop','Возможный отказ от связи');
   if(/не (?:надо |нужно )?(?:больше )?(?:звони|пиши|беспокой|связывай)|хватит звон|отпиш/.test(x)||flag==='Отказ от связи')return hand('stop','Отказ от связи');
   if(/кашл|кашел|кашил|медицин|аллерг|привив|инфекц|здоров|сопли|больн|простуд/.test(x)||flag==='Медицинский вопрос')return hand('medical','Медицинский вопрос','Решение о допуске к занятию нужно обсудить с врачом.');
   if(/администрат|человек|оператор|сотрудник|перезвон/.test(x))return hand('human','Просьба об администраторе','Конечно.');
   if(/двоих|двух (?:дет|малыш)|близнец|двойня|двое|троих|трое|2 (?:дет|ребен)/.test(x)||flag==='Несколько детей')return hand('kids','Несколько детей','Каждому ребёнку подбирают отдельное время.');
   if(/жалоб|возврат|деньг|перенос|перенес|отмен|здоров|не записыва|передумал|не надо запис|оплат|скидк|договор|абонемент|замороз/.test(x)||['Попытка обхода правил','Финансовый вопрос','Жалоба'].includes(flag))return hand('review',flag||'Изменение условий','Самостоятельно менять запись или условия я не буду.');
   if(/пушкин|просек|другой (центр|филиал)|колл центр|(?:центр|филиал) (?:номер )?(?:82|92|121)|не на лукач/.test(x)&&!/(какие|где|адреса)/.test(x)){
    c.requestedCenter=/пушкин/.test(x)?82:/просек/.test(x)?92:0;
    return hand('center','Центр вне пилота','В этом учебном расписании открыт только центр на Лукачева, 10.')
   }
   if(/(?:^| )на (?:улице |улицу |ул )?(?:московск|гагарин|ленин)|центр (?:на|в) (?!лукач)|(?:^| )к (?:тренеру |инструктору )?(?!алине|вере|борису|вам|нему|ней|нам|какому)[а-я]{3,}/.test(x))return hand('review','Проверить выбранный центр или инструктора','Такого варианта в учебном списке я не нашла.');
   if(/(?:реальн|настоящ|актуальн|точн).*(?:цен|стоим|прайс)|прайс.*сегодня/.test(x))return hand('review','Тариф неизвестен','Действующий прайс Самары пока не подтверждён.');
   if(/повтори(?:те)?$|еще раз скажи|не расслыш/.test(x))return emit(stage,last);
   let money=/цен[ауые]|стоимост|стоит|тариф|почем|сколько денег|расцен|сколько будет/.test(x);
   let service=/длит|долго|услуги|сколько (?:времени|минут)|формат|что (?:есть|предлагаете)/.test(x);
   let place=/где|адрес|какие (?:есть )?(?:центры|филиалы)/.test(x);
   const age=x.match(/(?:^|\s)(\d{1,2})\s*(год|лет|месяц|мес)/);
   const sun=/воскрес|тринадцат|(?:^|\s)13(?:\s|$)/.test(x),tue=/вторник|пятнадцат|(?:^|\s)15(?:\s|$)/.test(x);
   const who=/алин[аеуыой]/.test(x)?'А':/борис/.test(x)?'Б':/(?:^|\s)вер[аеуойы](?:й)?(?: |$)/.test(x)?'В':'';
   const t=[...x.matchAll(/(?:^|\s)(\d{1,2}):(\d{2})(?=\s|$)/g)];
   const plain=/(?:^|в |на )16(?:$| час| ровно)/.test(x);
   const book=/запи|бассейн|плаван|занят|пробн|хочу|расписан|подоб|свобод|удобн|время|инструктор|тренер|лукач|начать|вариант/.test(x);
   if(money||service||place){
    if(c.chosen){resetChoice();minute=null}
    let msg=money?(/ванн/.test(x)?'В учебном примере ванна стоит 1 500 рублей. ':'В учебном примере занятие в бассейне стоит 1 200 рублей. ')+'Настоящую цену уточнит администратор. ':service?'В учебном расписании есть индивидуальный бассейн на 30 минут и ванны на 60 минут. ':'В Самаре есть центры на Лукачева, 10, на Пушкина, 268 и на Шестой просеке, 153. В пилоте открыт только первый. ';
    return emit(money?'price':service?'services':'addresses',msg+(c.done?'':'Хотите подобрать время в бассейне?'),c.done?[]:['Да','Администратор'])
   }
   if(c.done){a.note(w,c,'Повтор заблокирован','Один визит');return emit('duplicate','У вас уже есть один учебный визит '+lastTime+'. Повторную запись не создаю.')}
   const yes=/^(да|да подтверждаю|подтверждаю|подтверждаю запись|да запишите|согласна|согласен|да конечно|все верно|да все верно|верно|да подходит|запишите|да да)$/.test(x);
   if(c.chosen&&stage==='confirm'&&yes)return confirm();
   if(/(?:^| )(?:нет|не надо|не подходит|друг[ои]е время|передумала|не хочу)$/.test(x)&&!t.length&&!who&&!sun&&!tue){
    resetChoice();day=0;preferred='';minute=null;
    if(/время|не подходит/.test(x))return offer();
    return emit('cancel','Хорошо. Ничего не записываю. Хотите выбрать другое время?',['Все варианты','Завершить разговор'])
   }
   if(/завершить|до свидания|всего доброго|пока$/.test(x)){resetChoice();return emit('bye','Спасибо за разговор. До свидания!')}
   if(/ванн/.test(x))return hand('review','Формат ванны','Ванны подбирает администратор.');
   if(/не (?:в |к |на |смогу|могу|хочу|подходит)|кроме |исключ|(?:раньше|позже|после|до) \d|понедель|среду|среда|четверг|пятниц|суббот|сегодня|завтра|январ|феврал|март|апрел|ма[йя]|ию[нл]|август|сентябр|октябр|ноябр/.test(x)||t.length>1||t.some(m=>+m[2]>=60||+m[1]>23)||/(\d{1,2}) декабря/.test(x)&&!sun&&!tue){
    resetChoice();day=0;minute=null;preferred='';return emit('clarify','Не буду выбирать за вас. Назовите одно удобное время в воскресенье или во вторник.',['Нужен администратор'])
   }
   if(stage==='confirm'&&c.chosen&&/^(подходит|ок|хорошо)$/.test(x))return emit('confirm','Чтобы подтвердить учебный визит, скажите «Да, подтверждаю».',['Да, подтверждаю','Другое время']);
   if(yes&&c.offers.length)return emit('offer','Уточните, пожалуйста, время занятия.',c.offers.map(s=>a.hm(s.start)));
   if(/(?:^| )\d{1,2} (?:час|часа|часов)(?: |$)/.test(x)&&!plain&&!t.length||/не (?:предлагать|подходит)/.test(x)||/не звон|не пиш/.test(x)){
     resetChoice();minute=null;return emit('clarify','Пожалуйста, уточните время. Можно выбрать его на экране.',['Все варианты','Администратор'])
   }
   let all=/все варианты|любо[йег]|другой инструктор|другого инструктора/.test(x)||yes&&['busy','empty','cancel'].includes(stage);
   if(!all&&!age&&!yes&&!book&&!sun&&!tue&&!t.length&&!plain&&!who&&!/(перв|втор|трет)[а-я]+(?: вариант)?$/.test(x)){
    if(c.chosen)resetChoice();
    if(++miss>=2)return hand('review','Два уточнения','Мне не удалось точно разобрать запрос.');
    return emit('clarify','Могу рассказать о занятиях, подобрать время или позвать администратора. Что вас интересует?',['Запись','Стоимость','Администратор'])
   }
   miss=0;
   if(c.offers.length&&!t.length&&!sun&&!tue&&!age&&!who&&!all&&!/врем|друг/.test(x)){
    let id=/перв/.test(x)?0:/втор/.test(x)?1:/трет/.test(x)?2:-1;
    if(id>=0&&c.offers[id])return select(id)
   }
   resetChoice();
   if(all){preferred='';day=0;minute=null}
   if(age){c.age=+age[1]*(age[2].startsWith('мес')?1:12);c.eligible=c.age===24;
    if(!c.eligible)return hand('review','Возраст вне учебной карточки','Для этого возраста формат проверит специалист.')}
   if(sun||tue){day=sun&&tue?0:sun?13:15;minute=null;if(!who)preferred=''}
   if(who){if(preferred!==who&&!sun&&!tue)day=0;preferred=who;}
   if(t.length||plain)minute=t.length?+t[0][1]*60+ +t[0][2]:960;
   if(/(?:только )?во вторник/.test(x)&&!who)preferred='';
   return offer()
 }
 function take(){return !!(c.task&&a.assign(w,c,'Дежурный'))}
 return {begin,handle,take,get tag(){return stage},get turns(){return turns},get state(){return c},get count(){return Object.keys(w.proofs).length},get logs(){return w.logs},get ops(){return Object.keys(w.operations).length},experiment(v){if(['ok','taken','before','after'].includes(v))mode=v}}
}
