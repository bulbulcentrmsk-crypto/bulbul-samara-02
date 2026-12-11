window.PHRASES={"intro":"Здравствуйте! Добро пожаловать в Буль-Буль! Подскажите, сколько вашему малышу месяцев или лет? Я помогу подобрать занятие и удобное время","parents":["Малышу один месяц, можно уже к вам?","А сколько длится занятие?","В воскресенье, но не рано утром.","А если мы передумаем?"],"bath":"Да, с месяца у нас есть занятия в индивидуальной ванне. Что хотели бы уточнить?","length":"Всё занятие займёт сорок пять минут. Из них двадцать пять в воде. Когда вам удобно прийти?","offer":"В воскресенье у Глеба есть время в двенадцать, в центре на Лукачёва. Вам подойдёт?","later":"Можно пока подумать. Без вашего подтверждения я ничего не запишу. Хотите, повторю время?","laterDone":"У вас уже есть учебная запись. Для изменения нужен администратор.","confirm":"Тогда сверим. Воскресенье, в двенадцать, инструктор Глеб. Подтверждаете учебную запись?","done":"Готово! Один учебный визит в воскресенье, в двенадцать. В настоящем расписании ничего не изменилось.","duplicate":"Этот визит уже есть в тренажёре. Повторной записи не будет.","first":"Понимаю. На первом занятии можно спокойно познакомиться с инструктором. Удобнее в будни или в выходные?","unclear":"Повторите, пожалуйста, чуть иначе. Я могу уточнить формат, цену или время занятия.","human":"Передаю вопрос администратору в тренажёре. Реального звонка не будет.","cash":"В учебном примере ванна стоит тысячу пятьсот рублей. Действующую цену лучше уточнить у администратора.","stop":"Хорошо, ничего не записываю. Спасибо за разговор!","name":"Я Иишечка, виртуальный администратор детского центра «Буль-Буль». Это учебный разговор.","next":"Сколько лет или месяцев ребёнку?","empty":"Для такого времени в учебном расписании нет свободного места. Подобрать другой вариант?"};
function trainingSession(){
 const desk=voiceDesk();desk.begin();
 const a=window.PHRASES;
 let previous='',front=false,asked=false;
 const say=(label,text=a[label])=>{previous=label;return {label,text,visits:desk.count,block:!!desk.state.task||!!desk.state.stop||['bye','stop','human'].includes(label)}};
 return {desk,start(){return say('intro')},reply(t){
  const x=t.toLowerCase().replace(/ё/g,'е').replace(/[.,?!]/g,' ').trim(),age=desk.state.age;
  if(desk.state.task||desk.state.stop)return say('human');
  if(/оператор|администратор|человек|сотрудник|аллерг|температур|здоровь|врач|болеет|кашл|кашел|лекарст|сопли|справк|сыпь|прививк|нельзя|противопоказ|оплат|жалоб|возврат|двое|двух дет|двоих|передай/.test(x)){
   const r=desk.handle(/администратор|врач|температура/.test(x)?x:'администратор');
   if(!desk.state.task)desk.handle('администратор');
   return say('human')
  }
  if(/не звон|не пиш|не беспокой/.test(x)){desk.handle('не звоните');return say('stop')}
  if(/кто ты|вы робот|кто вы|как вас зовут/.test(x))return say('name');
  if(/(?:^| )(?:мы |я )?(?:ещё |еще |пока )?(?:думаем|думаю|думает|передумаем)(?: |$)|если мы пере|перед дума|перед ума|передума|повремен|отлож|подума|пока не уверен|пока не готов|пока не надо|не реши|сомнева/.test(x)){
   if(desk.count){desk.handle('администратор');return say('laterDone')}
   desk.handle('нет');front=false;return say('later')
  }
  if(!desk.count&&(/^(нет|нет спасибо|в другой раз)$/.test(x)&&previous==='later'||/не надо|не хочу|не записыва|не подтвержда|до свидания|спасибо пока|^отмена$/.test(x))){desk.handle('нет');return say('stop')}
  if(!desk.count&&age>0&&age<18){
   if(previous==='later'&&/повтор|^да$|напомн/.test(x))t='в воскресенье';
   if(/длит|долго|минут|сколько времени|по времени|занимает/.test(x))return say('length');
   if(/впервые|первый раз|да первый|еще не были/.test(x)||previous==='bath'&&/^(да|верно)$/.test(x))return say('first');
   if(/сколько стоит|цена|стоимость/.test(x)&&!/актуальн|настоящ|реальн/.test(x))return say('cash');
   if(/воскрес|выходн/.test(x)&&/не рано|не с утра|не утром|попозже/.test(x)&&!/[0-9]|после|только|кроме|не в /.test(x))t='в воскресенье';
   if(['length','first','cash'].includes(previous)&&/^(да|да подходит|да подтверждаю)$/.test(x))t='все варианты'
  }
  const r=desk.handle(t);const tag=r.tag;
  if(!desk.count&&tag==='price'&&desk.state.age>0&&desk.state.age<18&&/1 500/.test(r.reply))return say('cash');
  if(!desk.count&&tag==='clarify')return say('unclear');
  if(!desk.count&&tag==='cancel'&&/^(нет|нет спасибо|отмена)$/.test(x))return say('stop');
  if(!desk.count&&tag==='offer'&&desk.state.age>0&&desk.state.age<18&&desk.state.offers.length===1){
    if(!asked&&!/воскрес|выходн|глеб|время|когда|к часу|в двенадцать/.test(x)){asked=true;return say('bath')}
    asked=true;front=true;return say('offer')
  }
  if(desk.state.age>0&&desk.state.age<18&&tag==='confirm'&&desk.state.chosen&&/Сверим/.test(r.reply))return say('confirm');
  if(desk.state.age>0&&desk.state.age<18&&tag==='done')return say('done');
  if(tag==='duplicate')return say('duplicate');
  if(tag==='age')return say('next');
  if(tag==='empty')return say('empty');
  if(desk.state.task||desk.state.stop)return say('human');
  return say(tag,r.reply||a.unclear)
 }};
}