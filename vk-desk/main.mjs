import path from 'node:path';
import fs from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';
import { GoCRM, VK, samaraDate, verifyCommunity } from './clients.mjs';
import { centers } from './knowledge.mjs';
import { exportHistory } from './history.mjs';

const env=process.env, cmd=process.argv[2];
const print=obj=>console.log(JSON.stringify(obj,null,2));
process.umask(0o077);
async function privateDir(){
  if(!path.isAbsolute(env.DATA_DIR||''))throw Error('DATA_DIR must be an absolute private directory');
  const dir=path.resolve(env.DATA_DIR),project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  await fs.mkdir(dir,{recursive:true,mode:0o700});
  const real=await fs.realpath(dir);
  if(real===project||real.startsWith(project+path.sep))throw Error('Use a data directory outside the project');
  if(process.platform!=='win32'&&((await fs.stat(real)).mode&0o077))throw Error('DATA_DIR must be private (0700)');
  return real;
}
async function run(){
  if(cmd==='doctor'){
    const crm=new GoCRM(), day=samaraDate(new Date(Date.now()+86400000));
    const actual=await crm.call('centers');
    const result=[];
    for(const id of Object.keys(centers)){
      const center=actual.find(x=>+x.id===+id);if(!center)throw Error('Missing Samara center '+id);
      const rows=await crm.call('publicHours',{query:{center:id,dateStart:day+' 00:00:00',dateEnd:day+' 23:59:59'}});
      if(!Array.isArray(rows)||rows.some(x=>+x.center?.id!==+id))throw Error('Unexpected publicHours');
      result.push({id:+id,address:centers[id],intervals:rows.length});
    }
    print({public_schedule_date:day,centers:result,configured:Object.fromEntries(['VK_TOKEN','VK_GROUP_ID','VK_CALLBACK_SECRET','VK_CONFIRMATION','GOCRM_APP_TOKEN','GOCRM_VK_SOURCE_ID','BIND_KEY','CRM_AUDIT_URL','CRM_AUDIT_TOKEN'].map(k=>[k,Boolean(env[k])]))});return;
  }
  if(!['serve','history','queue','resolve'].includes(cmd))throw Error('Commands: doctor | serve | history | queue | resolve <peer> <last_message_number>');
  const dir=await privateDir();
  if(cmd==='serve'){await serve({...env,DATA_DIR:dir});return;}
  if(cmd==='history'){
    if(!env.VK_TOKEN||!env.VK_GROUP_ID)throw Error('Missing VK community credentials');
    const vk=new VK(env.VK_TOKEN);await verifyCommunity(vk,env.VK_GROUP_ID);
    const target=await fs.mkdtemp(path.join(dir,'archive-'));
    const partial=path.join(target,'incoming.partial.jsonl');
    const report=await exportHistory(vk,partial);
    if(report.complete)await fs.rename(partial,path.join(target,'incoming.jsonl'));
    await fs.writeFile(path.join(target,'coverage.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
    print({directory:target,coverage:report});if(!report.complete)process.exitCode=2;return;
  }
  const database=path.join(dir,'desk.sqlite');await fs.access(database);
  const db=new DatabaseSync(database);
  try{
    if(cmd==='queue'){
      print({operators:db.prepare('SELECT o.peer,o.reason,o.opened,t.last FROM operators o LEFT JOIN threads t ON t.peer=o.peer ORDER BY o.opened').all(),pending_audit:db.prepare('SELECT count(*) AS n FROM journal WHERE synced=0').get().n});
    }else{
      const peer=Number(process.argv[3]),last=Number(process.argv[4]);
      if(!Number.isSafeInteger(peer)||!Number.isSafeInteger(last))throw Error('Specify peer and last message from queue');
      db.exec('BEGIN IMMEDIATE');
      const row=db.prepare('SELECT state,last FROM threads WHERE peer=?').get(peer);
      if(!row||row.last!==last||JSON.parse(row.state).stage!=='human'||db.prepare("SELECT 1 FROM inbox WHERE peer=? AND status IN ('writing','new','reply')").get(peer))throw Error('Dialog changed or cannot resume');
      const state={center:JSON.parse(row.state).center,stage:'idle',intent:null};
      db.prepare('UPDATE threads SET state=? WHERE peer=?').run(JSON.stringify(state),peer);
      db.prepare('DELETE FROM operators WHERE peer=?').run(peer);
      db.prepare('INSERT OR IGNORE INTO journal(k,kind,peer,cmid,details) VALUES(?,?,?,?,?)').run([env.VK_GROUP_ID,peer,last,'resolved'].join(':'),'resolved',peer,last,'{}');
      db.exec('COMMIT');print({resumed:peer});
    }
  }finally{db.close();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
