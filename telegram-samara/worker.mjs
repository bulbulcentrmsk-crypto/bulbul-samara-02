import {open, readFile, rename, chmod} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {processUpdate} from './dialogue.mjs';

const env = process.env;
const token = env.TELEGRAM_BOT_TOKEN;
const bot = (env.KRISTINA_BOT_USERNAME || '').replace(/^@/,'').toLowerCase();
const account = (env.KRISTINA_ACCOUNT || '').replace(/^@/,'').toLowerCase();
if (!token || !bot || !account || bot === account) throw new Error('Configure the dedicated bot and account');
if (env.KRISTINA_TEST_CHAT_ID && !/^[1-9]\d*$/.test(env.KRISTINA_TEST_CHAT_ID)) throw new Error('Invalid test chat ID');
const statePath = join(env.STATE_DIRECTORY || '/var/lib/kristina-telegram', 'state.json');
const now = () => Math.floor(Date.now()/1000);
const warn = message => console.error(message);

async function call(method, payload = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
    redirect:'error', signal:AbortSignal.timeout(45000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    const error = new Error('Telegram API ' + (result.error_code || response.status));
    if (result.error_code === 429) error.retryAfter = Math.max(1, Number(result.parameters?.retry_after) || 5);
    throw error;
  }
  return result.result;
}

async function save(state) {
  try {
    const file = await open(statePath + '.tmp','w',0o600);
    try { await file.writeFile(JSON.stringify(state)); await file.sync(); } finally { await file.close(); }
    await rename(statePath + '.tmp',statePath);
    const dir = await open(dirname(statePath),'r');
    try { await dir.sync(); } finally { await dir.close(); }
  } catch {
    // Stop before any further side effect if the journal cannot be safely committed.
    console.error('Cannot commit local state');
    process.exit(1);
  }
}

async function main() {
  const identity = await call('getMe');
  if (identity.username?.toLowerCase() !== bot || !identity.can_connect_to_business)
    throw new Error('Check dedicated bot identity and Secretary Mode');
  if ((await call('getWebhookInfo')).url) throw new Error('Dedicated bot already has an active webhook');
  let state;
  try {
    state = JSON.parse(await readFile(statePath,'utf8'));
    if (!state.chats || !Number.isInteger(state.cursor) || !Number.isInteger(state.cursorTime))
      throw new Error('Invalid state');
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Check existing local state');
    state = {cursor:-1, cursorTime:0, ownerId:null, chats:{}};
    await save(state);
  }
  await chmod(statePath,0o600);
  console.info('Dedicated Telegram listener started');
  const io = {now, save, warn, account, allowedChat:env.KRISTINA_TEST_CHAT_ID,
    connection:id=>call('getBusinessConnection',{business_connection_id:id}),
    send:payload=>call('sendMessage',payload)};
  let backoff = 1;
  for (;;) {
    try {
      const offset = now() - state.cursorTime < 6*86400 ? state.cursor + 1 : undefined;
      const updates = await call('getUpdates',{offset, timeout:25, limit:25, allowed_updates:['business_message','business_connection']});
      for (const update of updates) await processUpdate(update,state,io);
      backoff = 1;
    } catch (error) {
      console.error('Telegram listener paused temporarily; check network, bot access and single instance');
      await delay(1000 * (error.retryAfter || backoff));
      backoff = Math.min(60,backoff*2);
    }
  }
}
main().catch(error => {
  const known = ['Check dedicated bot identity and Secretary Mode','Dedicated bot already has an active webhook','Check existing local state'];
  console.error(known.includes(error.message) ? error.message : 'Startup failed; check configuration and Telegram connectivity');
  process.exitCode = 1;
});
