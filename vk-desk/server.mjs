import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { GoCRM, VK, verifyCommunity } from './clients.mjs';
import { Desk, digest } from './service.mjs';

export const equal=(a,b)=>typeof a==='string' && typeof b==='string' && a.length>0 && b.length>0 && timingSafeEqual(digest(a),digest(b));
export async function jsonBody(req) {
  let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>131072)throw Error('TOO_LARGE');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function handler(desk,cfg){
  return async(req,res)=>{
    const end=(code,text='')=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end(text);};
    try{
      if(req.method==='GET'&&req.url==='/health')return end(200,'ok');
      if(req.method!=='POST')return end(404);
      if(req.url==='/vk'){
        const event=await jsonBody(req);
        if(!equal(event.secret,cfg.secret)||event.group_id!==desk.group)return end(403);
        if(event.type==='confirmation')return end(200,cfg.confirmation);
        desk.receive(event);return end(200,'ok');
      }
      // A server-side handoff from the existing client app. Never accept bearer tokens in a VK message.
      if(req.url==='/internal/session'){
        if(!cfg.bindKey||!equal(req.headers.authorization,'Bearer '+cfg.bindKey))return end(403);
        const b=await jsonBody(req);
        if(b.group_id!==desk.group||!Number.isSafeInteger(b.verified_vk_user_id)||b.verified_vk_user_id<=0||b.verified_vk_user_id>=2e9||
           !Number.isSafeInteger(b.active_card_id)||b.active_card_id<=0||typeof b.crm_access_token!=='string'||!b.crm_access_token||
           b.consent!==true||!Number.isSafeInteger(b.expires_at)||b.expires_at<=desk.now()||b.expires_at>desk.now()+300000)return end(400);
        const session={token:b.crm_access_token,card:b.active_card_id,until:b.expires_at};
        await desk.crm.profile(session);
        desk.sessions.set(b.verified_vk_user_id,session);return end(204);
      }
      return end(404);
    }catch(error){const status=error instanceof SyntaxError?400:error.message==='TOO_LARGE'?413:503;return end(status,'request_failed');}
  };
}

export async function serve(env=process.env) {
  for(const name of ['DATA_DIR','VK_GROUP_ID','VK_TOKEN','VK_CALLBACK_SECRET','VK_CONFIRMATION'])if(!env[name])throw Error('Missing '+name);
  if(!Number.isSafeInteger(+env.VK_GROUP_ID)||+env.VK_GROUP_ID<=0)throw Error('Invalid VK_GROUP_ID');
  if(env.VK_CALLBACK_SECRET.length<20)throw Error('Use a long VK_CALLBACK_SECRET');
  if(env.BIND_KEY&&env.BIND_KEY.length<32)throw Error('BIND_KEY too short');
  if(Boolean(env.CRM_AUDIT_URL)!==Boolean(env.CRM_AUDIT_TOKEN))throw Error('Incomplete CRM audit config');
  if(env.CRM_AUDIT_URL && new URL(env.CRM_AUDIT_URL).protocol!=='https:')throw Error('HTTPS required for audit');
  process.umask(0o077);
  const dir=path.resolve(env.DATA_DIR);fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const vk=new VK(env.VK_TOKEN), crm=new GoCRM(env.GOCRM_APP_TOKEN);
  await verifyCommunity(vk,env.VK_GROUP_ID);
  const desk=new Desk(path.join(dir,'desk.sqlite'),{group:+env.VK_GROUP_ID,vk,crm,wayId:Number(env.GOCRM_VK_SOURCE_ID)||null});
  const port=Number(env.PORT||8131);
  const server=http.createServer({requestTimeout:15000,headersTimeout:12000},handler(desk,{secret:env.VK_CALLBACK_SECRET,confirmation:env.VK_CONFIRMATION,bindKey:env.BIND_KEY}));
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});
  desk.recover();
  let stopped=false;const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const remoteAudit=async event=>{
    const r=await fetch(env.CRM_AUDIT_URL,{method:'POST',headers:{Authorization:'Bearer '+env.CRM_AUDIT_TOKEN,'Content-Type':'application/json','Idempotency-Key':event.event_key},body:JSON.stringify(event),redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error('audit');return r.json();
  };
  const drain=async(work,delay)=>{while(!stopped){try{if(await work())continue;}catch{console.error('Delivery pending; inspect the private operator queue.');}await sleep(delay);}};
  const jobs=[drain(()=>desk.work(),600)];if(env.CRM_AUDIT_URL)jobs.push(drain(()=>desk.sync(remoteAudit),4000));
  const shutdown=()=>{stopped=true;server.close();};process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
  await Promise.all(jobs);desk.db.close();
}
