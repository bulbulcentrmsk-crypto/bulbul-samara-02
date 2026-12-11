// Check publicly available preview links for the Russian voice shortlist.
// No generation API, credentials, microphone or production data.
const pw=require('playwright-core');
const catalogs=[
 ['Sber','https://developers.sber.ru/docs/ru/salutespeech/guides/synthesis/voices'],
 ['MakeAudio','https://makeaudio.app/text-to-speech/russian'],
 ['Yandex','https://aistudio.yandex.ru/ru/docs/speechkit/tts/voices'],
 ['Silero','https://silero.ai/ru/'],
];
(async()=>{
 const b=await pw.chromium.launch({channel:'chrome'});
 try{
  await Promise.all(catalogs.map(async ([label,url])=>{
   const p=await b.newPage({locale:'ru-RU'});
   try{
    const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:22000});
    await p.waitForTimeout(3000);
    const links=await p.evaluate(()=>{
      const items=new Set();
      const add=v=>{try{let a=new URL(v,location.href);if(a.protocol==='https:'&&!a.search&&!a.username&&!a.password&&/\.(mp3|wav|ogg|opus|m4a)$/i.test(a.pathname))items.add(a.href)}catch{}};
      for(let el of document.querySelectorAll('audio, audio source,a[download]'))add(el.src||el.href);
      const html=document.documentElement.outerHTML;
      for(let x of html.matchAll(/(?:https:\/\/|\/)[a-zA-Z0-9\-_:.%/]+\.(?:mp3|wav|ogg|opus|m4a)\b/gi))add(x[0]);
      return [...items].slice(0,45);
    });
    console.log('CATALOG',label,res.status(),links.length);
    for(let a of links)console.log('DEMO',label,a)
   }catch(e){console.log('Unavailable',label,e.message.slice(0,130))}finally{await p.close()}
  }));
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
