// Incoming private Telegram Business messages only. The account owner selects eligible chats in Telegram.
export function replyTo(text, stage) {
  const value = (text || '').trim().toLowerCase().replace(/ё/g, 'е');
  if (/(не пишите|не надо писать|не хочу общаться|отписаться|^стоп[.! ]*$)/u.test(value))
    return {stage: 'stopped'};
  if (/(медицин|врач|диагноз|противопоказ|здоровь|температур|справк|операци|жалоб|возврат|позовите|человек|живой администратор|соедините)/u.test(value))
    return {stage: 'human', text: 'Подключу администратора к вашему вопросу. Переписка останется здесь.'};
  const age = value.match(/(?:^|[^\p{L}\d])(\d{1,2})\s*(мес(?:яц(?:а|ев)?)?\.?|год(?:а)?|лет)(?!\p{L})/u);
  const wantsBooking = /запис|заняти|плавани|попробовать|первый раз/u.test(value);
  const asksSpecifics = /сколько стоит|цен[ауые]|стоимость|расписани|адрес|свободн|мест[ао]|сегодня|завтра|суббот|воскресен|понедельник|вторник|среду|четверг|пятниц/u.test(value);
  if (asksSpecifics)
    return {stage:'human', text:'Уточню ваш вопрос у администратора в Самаре. Он сможет проверить условия и ответить здесь.'};
  if (age) {
    const months = age[2].startsWith('мес') ? +age[1] : +age[1] * 12;
    if (months === 1)
      return {stage:'human', text:'Поняла, малышу один месяц. Администратор уточнит, какой формат доступен в этом возрасте, и ответит здесь.'};
    return {stage:'day', text:'Спасибо, возраст учла. В какой день вам удобно прийти на первое занятие?'};
  }
  if (stage === 'day' || (stage === 'age' && !wantsBooking))
    return {stage:'human', text:'Спасибо, передаю ваше сообщение администратору Самары. Ответим здесь, когда проверим детали.'};
  if (wantsBooking || /^(здравствуйте|добрый (день|вечер)|доброе утро|привет)[!. ]*$/u.test(value))
    return {stage:'age', text:'Здравствуйте! Я Кристина из «Буль-Буль» в Самаре. Подскажите, сколько ребёнку месяцев или лет?'};
  return {stage:'human', text:'Здравствуйте! Я Кристина из «Буль-Буль» в Самаре. Передаю ваш вопрос администратору, чтобы он ответил здесь.'};
}

export async function processUpdate(update, state, io) {
  const now = io.now();
  // Telegram may choose a new random update id after a week without updates.
  if (now - state.cursorTime < 6 * 86400 && update.update_id <= state.cursor) return;
  const finish = async () => {
    state.cursor = update.update_id;
    state.cursorTime = now;
    await io.save(state);
  };
  const msg = update.business_message;
  if (!msg || msg.chat?.type !== 'private' || !msg.business_connection_id || !msg.from || msg.sender_business_bot || msg.from.is_bot) return finish();
  const link = await io.connection(msg.business_connection_id);
  if (!link.is_enabled || !link.rights?.can_reply || !link.user || link.id !== msg.business_connection_id) return finish();
  if (state.ownerId ? link.user.id !== state.ownerId : (link.user.username || '').toLowerCase() !== io.account) return finish();
  state.ownerId = link.user.id;
  const key = String(msg.chat.id);
  if (io.allowedChat && key !== io.allowedChat) return finish();
  const record = state.chats[key] || {stage:'new', last:0};
  if (msg.message_id <= record.last) return finish();
  if (msg.from.id === link.user.id) {
    state.chats[key] = {...record, stage:'human', last:msg.message_id};
    return finish();
  }
  if (msg.from.id !== msg.chat.id || now - msg.date >= 86400 || ['human','stopped','review'].includes(record.stage)) return finish();
  const next = replyTo(msg.text || msg.caption, record.stage);
  if (!next.text) {
    state.chats[key] = {last:msg.message_id, stage:next.stage};
    return finish();
  }
  // Persist the attempt before sending. A crash or uncertain network result requires human review.
  state.chats[key] = {last:msg.message_id, stage:'review'};
  await io.save(state);
  try {
    await io.send({business_connection_id:link.id, chat_id:msg.chat.id, text:next.text,
      reply_parameters:{message_id:msg.message_id, allow_sending_without_reply:false}});
    state.chats[key] = {last:msg.message_id, stage:next.stage};
    if (next.stage === 'human') io.warn('Operator handoff queued in the account inbox');
  } catch (error) {
    if (error.retryAfter) {
      state.chats[key] = record;
      await io.save(state);
      throw error;
    }
    io.warn('Telegram delivery requires operator review');
  }
  await finish();
}
