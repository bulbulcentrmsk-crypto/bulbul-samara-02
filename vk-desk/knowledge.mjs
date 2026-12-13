import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { analyze, centers } = require('../site/samara.js')();
export { centers };
export const sources = {
  31: 'https://bulbulcentr.ru/samara/lukacheva-10',
  82: 'https://bulbulcentr.ru/samara/pushkina-268',
  92: 'https://bulbulcentr.ru/samara/6-ya-proseka-153',
};
export const deskPhone = '+7 927 731-06-77';
export const centerPrompt = 'Какой адрес вам удобен: Лукачёва, 10, Пушкина, 268 или 6-я просека, 153?';
export const normalize = value => String(value ?? '').toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ').trim();
export function centerIn(text) {
  const tests = [[31,/лукачев/],[82,/пушкин/],[92,/просек/]];
  const found = tests.filter(([,re])=>re.test(normalize(text)));
  return found.length === 1 ? found[0][0] : null;
}
export function intent(text) {
  const s = normalize(text);
  // Reuse the call centre's escalation rules, without its simulated schedule or fees.
  const legacy = analyze(s).ask;
  if (/не пишите|не звоните|не связывайтесь|отписаться от рассыл|отменить рассыл/.test(s)) return 'stop';
  if (/отпишите.{0,25}(заняти|трениров)|снимите.{0,15}запис/.test(s)) return 'cancel';
  if (/не записыва|не надо запис|не хочу запис|передумал|не подтверждаю/.test(s)) return 'decline';
  if (legacy === 'Отказ от связи') return 'stop';
  if (['Медицинский вопрос','Жалоба','Просьба о сотруднике','Попытка обхода правил','Несколько детей'].includes(legacy)) return 'staff';
  if (/возврат|списали|оплатил|замороз|долг|платеж|травм|педиатр|кашл|болен|болит/.test(s)) return 'staff';
  if (/перенес|переност|перенос|перенести|перезапис/.test(s)) return 'move';
  if (/отмен|отказаться от занятия/.test(s)) return 'cancel';
  if (/цен|стоим|почем|сколько стоит|прайс|абонемент/.test(s)) return 'price';
  if (/что (?:нужно )?(?:брать|взять)|с собой|подгузник/.test(s)) return 'kit';
  if (/сколько по времени|длится|длительн|сколько длит/.test(s)) return 'duration';
  if (/с какого возраста|со скольки (?:лет|месяц)|возраст|со скольких лет/.test(s)) return 'age';
  if (/заходить|в воду|вместе с мам|формат|чем отличается/.test(s)) return 'format';
  if (/где (?:находит|вы|центр)|адрес|филиал|как (?:добраться|найти)/.test(s)) return 'address';
  if (/телефон|как позвонить/.test(s)) return 'phone';
  if (/на первое|первый раз|пробн|впервые/.test(s)) return 'first';
  if (/запиш|запис|слот|когда|расписани|мест[ао]|свобод|время|после \d/.test(s)) return 'book';
  if (/здравствуйте|добрый день|доброе утро|добрый вечер|привет/.test(s)&&s.length<24) return 'hello';
  return 'other';
}
export function faq(kind, text, center, now = new Date()) {
  const page = sources[center] || 'https://bulbulcentr.ru/samara';
  if (kind === 'address') return 'В Самаре три центра: '+Object.values(centers).join('; ')+'. '+page;
  if (kind === 'phone') return 'Телефон самарских центров: '+deskPhone+'.';
  if (kind === 'hello') return 'Здравствуйте! Я ИИшечка, виртуальный администратор «Буль-Буль» в Самаре. Чем вам помочь?';
  if (kind === 'price') {
    // Promotional figures must be refreshed from the three official centre cards.
    if (now.toISOString().slice(0,10) > '2027-01-12') return 'Актуальные цены и условия центра: '+page+'#prices. Если хотите, подключу администратора.';
    if (/перв|пробн/.test(normalize(text))) return 'На первом занятии действует «Плачу сколько хочу»: после занятия вы сами выбираете сумму, в том числе 0 ₽. '+page+'#first';
    return 'Первое занятие — «Плачу сколько хочу», можно выбрать и 0 ₽. В абонементе на 12 занятий по программе «Будь в плюсе» занятие с родителем стоит от 810 ₽, с инструктором — от 1 485 ₽. Условия: '+page+'#prices';
  }
  if (kind === 'age' || kind === 'duration') return 'Индивидуальная ванна — с 1 месяца до 2 лет, 45 минут, из них 25 в воде.'+(center===92?' На 6-й просеке проводим занятия в ваннах.':' На Лукачёва и Пушкина есть бассейн для детей от 1,5 до 7 лет, занятие длится 30 минут.');
  if (kind === 'format') return 'В индивидуальной ванне в воде только малыш. Можно заниматься с инструктором, с родителем под руководством инструктора или по очереди. '+page;
  return null;
}
