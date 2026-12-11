const fs=require('fs'),read=f=>fs.readFileSync(f,'utf8');
const create=Function(read('site/samara.js')+'\n'+read('site/v021/voice.js')+'\nreturn voiceDesk')();
const phrases=new Set();
function run(row){
 const d=create();phrases.add(d.begin().reply);
 for(let s of row){if(!s)continue;let r=d.handle(s);if(r.reply)phrases.add(r.reply)}
 return d;
}
const rows=JSON.parse(read('tools021/cases.json'));
for(let [name,expected,...row] of rows){
 let d=run(row);
 console.log(name,d.tag,d.count);
 if(expected!='silent'&&expected!=d.tag)throw Error(name);
 if(d.count>1)throw Error('duplicate')
}
for(let p of ['Хочу записаться','Сколько стоит занятие','какие услуги','адрес','у ребенка кашель','сколько стоит ванна','да','Отменить запись','запишите двоих детей','не звоните','когда свободно','На Пушкина','до свидания','да','повтор','Ванна','Хочу в бассейн','У ребёнка температура','Полтора года','Администратор','Здравствуйте']){
 run([p]);run([p,'Да'])
}
for(let p of ['Один месяц','Два года','Два года во вторник','два года в воскресенье','К Алине два года','два года к Вере','два года к Борису','один месяц в бассейн','один месяц во вторник']){
 for(let s of ['да','нет','12:00','11:30','16:00','16:30','другое время','первый','сколько стоит','все варианты']){
  run([p,s,'Да','Да'])
 }
}
run(['Один месяц','Да','Не расслышал']);
for(const [answer,tag] of [['подтверждаем','done'],['да подтверждая','confirm'],['не подтверждаю','cancel'],['нет','cancel'],['не знаю','confirm']]){
 const d=run(['Один месяц','Да',answer]);
 if(d.tag!==tag||d.count!==Number(tag==='done'))throw Error('Confirmation '+answer)
}
run(['Один месяц','не знаю']);
const retry=run(['Один месяц','неясно','Да подходит','неясно','Да подтверждаю']);
if(retry.count!==1)throw Error('Retry failed');
const refusal=run(['Один месяц','неясно','нет']);
if(refusal.count!==0||refusal.tag!=='cancel')throw Error('Unexpected selection');
fs.writeFileSync('prompts.json',JSON.stringify([...phrases]));
