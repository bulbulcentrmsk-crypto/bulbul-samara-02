const fs=require('node:fs'),read=f=>fs.readFileSync(f,'utf8');
const session=new Function('window',read('site/samara.js')+'\n'+read('site/v021/voice.js')+'\n'+read('tools021/talk/session.js')+'\nreturn trainingSession()')({});
session.start();
require('node:readline').createInterface({input:process.stdin}).on('line',line=>console.log(JSON.stringify(session.reply(JSON.parse(line)))));
