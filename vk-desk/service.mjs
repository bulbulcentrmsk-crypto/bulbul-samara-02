import { DatabaseSync } from 'node:sqlite';
import { createHash, randomInt } from 'node:crypto';
import { initial, decide, handoff } from './dialogue.mjs';
import { deskPhone, intent } from './knowledge.mjs';

export class Desk {
  constructor(path,{group,crm,vk,wayId,now=()=>Date.now()}) {
    this.db=new DatabaseSync(path);Object.assign(this,{group,crm,vk,wayId,now});
    this.sessions=new Map();
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY, peer INTEGER NOT NULL, cmid INTEGER NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', reply TEXT, tries INTEGER NOT NULL DEFAULT 0, attempt_at INTEGER NOT NULL DEFAULT 0, random_id INTEGER, UNIQUE(peer,cmid), UNIQUE(peer,random_id));
      CREATE TABLE IF NOT EXISTS threads(peer INTEGER PRIMARY KEY, last INTEGER NOT NULL,state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS operators(peer INTEGER PRIMARY KEY,reason TEXT NOT NULL,opened INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY, k TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, peer INTEGER NOT NULL, cmid INTEGER NOT NULL, details TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0);
    `);
  }
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const result=fn();this.db.exec('COMMIT');return result;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  note(kind,peer,cmid,details={}) {
    const k=[this.group,peer,cmid,kind].join(':');
    this.db.prepare('INSERT OR IGNORE INTO journal(k,kind,peer,cmid,details) VALUES(?,?,?,?,?)').run(k,kind,peer,cmid,JSON.stringify(details));
  }
  state(peer){const row=this.db.prepare('SELECT * FROM threads WHERE peer=?').get(peer);return row?JSON.parse(row.state):initial();}
  set(peer,cmid,state){this.db.prepare('INSERT INTO threads VALUES(?,?,?) ON CONFLICT(peer) DO UPDATE SET last=max(last,excluded.last),state=excluded.state').run(peer,cmid,JSON.stringify(state));}
  queue(peer,reason){this.db.prepare('INSERT OR REPLACE INTO operators VALUES(?,?,?)').run(peer,reason,this.now());}
  session(peer){const s=this.sessions.get(peer);if(s?.until>this.now())return s;this.sessions.delete(peer);return null;}
  receive(event){
    if(+event.group_id!==this.group|| !['message_new','message_reply'].includes(event.type))return;
    const m=event.object?.message??event.object;
    if(!m || !Number.isSafeInteger(m.peer_id)||m.peer_id<=0||m.peer_id>=2e9||!Number.isSafeInteger(m.conversation_message_id)||m.conversation_message_id<=0)return;
    const peer=m.peer_id,cmid=m.conversation_message_id;
    if(event.type==='message_reply') {
      if(m.random_id && this.db.prepare('SELECT 1 FROM inbox WHERE peer=? AND random_id=?').get(peer,m.random_id))return;
      this.tx(()=>{
        const last=this.db.prepare('SELECT last FROM threads WHERE peer=?').get(peer)?.last??0;
        if(cmid<=last)return;
        if(this.state(peer).stage==='stopped')return;
        this.set(peer,cmid,{...initial(),stage:'human'});this.queue(peer,'operator_active');
        this.db.prepare("UPDATE inbox SET status='held' WHERE peer=? AND status='reply'").run(peer);
        this.note('operator_reply',peer,cmid);
      });return;
    }
    if(m.out||m.from_id!==peer)return;
    this.tx(()=>{
      this.db.prepare('INSERT OR IGNORE INTO inbox(peer,cmid,body) VALUES(?,?,?)').run(peer,cmid,JSON.stringify({text:String(m.text??'').slice(0,6000),attachments:m.attachments?.length?[true]:[]}));
      this.note('incoming',peer,cmid);
      if(intent(m.text||'')==='stop'){
        const last=this.db.prepare('SELECT last FROM threads WHERE peer=?').get(peer)?.last??0;
        if(cmid<=last)return;
        this.set(peer,cmid,{...initial(),stage:'stopped'});
        this.db.prepare("UPDATE inbox SET status='held',reply=NULL,body='{}' WHERE peer=? AND status IN ('new','reply') AND cmid<=?").run(peer,cmid);
        this.queue(peer,'stop');this.note('handoff_stop',peer,cmid);
      }
    });
  }
  finish(e,res){
    this.tx(()=>{
      this.set(e.peer,e.cmid,res.state);
      if(res.queue)this.queue(e.peer,res.queue);
      // A new human reply may arrive while a backend call is in progress.
      if(res.reply) {
        this.db.prepare("UPDATE inbox SET status='reply',body='{}',reply=?,random_id=? WHERE id=?").run(res.reply,randomInt(1,2147483647),e.id);
        this.note('reply_planned',e.peer,e.cmid,{center:res.state.center});
      }else this.db.prepare("UPDATE inbox SET status='done',body='{}' WHERE id=?").run(e.id);
      if(res.queue)this.note('handoff_'+res.queue,e.peer,e.cmid,{center:res.state.center});
    });
  }
  recover(){
    this.tx(()=>{
      for(const e of this.db.prepare("SELECT * FROM inbox WHERE status='writing'").all()){
        this.set(e.peer,e.cmid,{...initial(),stage:'human'});this.queue(e.peer,'verify_crm_operation');
        this.db.prepare("UPDATE inbox SET status='held',body='{}' WHERE id=?").run(e.id);
        this.note('crm_uncertain',e.peer,e.cmid);
      }
    });
  }
  superseded(e){return (this.db.prepare('SELECT last FROM threads WHERE peer=?').get(e.peer)?.last??0)>e.cmid;}
  async work(){
    // One sequential worker; drain one peer in local receive order. Old VK messages never replay CRM actions.
    const e=this.db.prepare("SELECT a.* FROM inbox a WHERE a.status IN ('new','reply') AND a.attempt_at<=? AND NOT EXISTS (SELECT 1 FROM inbox b WHERE b.peer=a.peer AND b.id<a.id AND b.status IN ('new','reply','writing')) ORDER BY a.id LIMIT 1").get(this.now());
    if(!e)return false;
    if(this.superseded(e)){this.db.prepare("UPDATE inbox SET status='held',body='{}' WHERE id=?").run(e.id);return true;}
    if(e.status==='reply'){
      let id;
      try{id=await this.vk.send(e.peer,e.reply,e.random_id);}
      catch(error){
        if(/^VK_(5|7|15|100|901|902)$/.test(error.message)||e.tries>=9){
          this.tx(()=>{this.db.prepare("UPDATE inbox SET status='held',reply=NULL WHERE id=?").run(e.id);
            if(!this.superseded(e)){this.set(e.peer,e.cmid,{...initial(),stage:'human'});this.queue(e.peer,'vk_delivery_failed');}
            this.note('vk_delivery_failed',e.peer,e.cmid);});
        }else this.db.prepare('UPDATE inbox SET tries=tries+1, attempt_at=? WHERE id=?').run(this.now()+Math.min(600000,1500*2**e.tries),e.id);
        return true;
      }
      this.tx(()=>{this.db.prepare("UPDATE inbox SET status='done',reply=NULL WHERE id=?").run(e.id);this.note('reply_sent',e.peer,e.cmid,{vk_message_id:id});});
      return true;
    }
    const before=this.state(e.peer);
    let res;
    try{res=await decide(before,JSON.parse(e.body),{crm:this.crm,session:this.session(e.peer),now:new Date(this.now()),wayId:this.wayId});}
    catch {res=handoff(before,'read_failed');}
    if(this.superseded(e)){this.db.prepare("UPDATE inbox SET status='held',body='{}' WHERE id=?").run(e.id);return true;}
    if(res.operation){
      const op=res.operation;
      this.tx(()=>{this.db.prepare("UPDATE inbox SET status='writing' WHERE id=?").run(e.id);this.note('crm_attempt_'+op.kind,e.peer,e.cmid,{center:res.state.center});});
      try{
        let record;
        if(op.kind==='lead'){
          const row=await this.crm.lead(op.center,op.name,op.phone,op.wayId);
          if(!row||!Number.isSafeInteger(+row.id)||+row.id<=0||+row.center_id!==op.center)throw Error('LEAD_UNVERIFIED');
          record=row.id;res.reply='Заявка на первое занятие передана в центр. Администратор согласует с вами время.';
        }else{
          const session=this.session(e.peer);
          if(!session||session.card!==op.card)throw Error('IDENTITY_EXPIRED');
          record=op.kind==='book'?await this.crm.book(session,op.selected):await this.crm.cancel(session,op.selected);
          res.reply=(op.kind==='book'?'Запись подтверждена: ':'Запись отменена: ')+op.selected.label+'.';
        }
        this.note('crm_confirmed_'+op.kind,e.peer,e.cmid,{record,center:res.state.center});
      }catch{this.note('crm_verify_'+op.kind,e.peer,e.cmid);res=handoff(before,'verify_crm_operation','Нужна сверка с администратором. Подтверждения операции пока нет. Телефон центра: '+deskPhone+'.');}
    }
    if(this.superseded(e)){
      this.db.prepare("UPDATE inbox SET status='held',body='{}' WHERE id=?").run(e.id);
      if(this.state(e.peer).stage!=='stopped')this.queue(e.peer,'operator_active');return true;
    }
    this.finish(e,res);return true;
  }
  async sync(send) {
    const event=this.db.prepare('SELECT * FROM journal WHERE synced=0 ORDER BY id LIMIT 1').get();
    if(!event)return false;
    const receipt=await send({event_key:event.k,source:'vk',group_id:this.group,peer_id:event.peer,conversation_message_id:event.cmid,kind:event.kind,...JSON.parse(event.details)});
    if(receipt?.event_key!==event.k||!receipt?.crm_ref)throw Error('AUDIT_UNVERIFIED');
    this.db.prepare('UPDATE journal SET synced=1 WHERE id=?').run(event.id);return true;
  }
}
export function digest(value){return createHash('sha256').update(value).digest();}
