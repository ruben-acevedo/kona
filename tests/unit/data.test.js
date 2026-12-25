'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, memoryFiles } = require('./helpers');

function vault(kind, encryption = true, reversible = false) {
  const fs = memoryFiles();
  const handlers = new Map(), pageHandlers = new Map(), appHandlers = new Map(), verify = {ok:true}, dialogs = {open:{filePaths:['import.csv']}, save:{filePath:'export.csv'}}, clips = [], notices = [], fills = [], timers = [];
  const frame = {url:'https://site.test/form', send:(...args)=>fills.push(args)};
  const tab = {id:4,partition:'one',getType:()=>'webview',session:{isPersistent:()=>true},mainFrame:frame,
    hostWebContents:{send:(...args)=>notices.push(args)}};
  const electron = {
    app: { getPath: () => 'fixture', on:(key,fn)=>appHandlers.set(key,fn) },
    ipcMain: { on:(key,fn)=>pageHandlers.set(key,fn) }, webContents:{fromId:()=>tab},
    safeStorage: {
      isEncryptionAvailable: () => encryption,
      encryptString: (t) => reversible ? Buffer.from('enc:' + t) : Buffer.from('opaque fixture bytes'),
      decryptString: (b) => reversible ? String(b).replace(/^enc:/, '') : 'fixture secret',
    },
    dialog: { showOpenDialog: async () => dialogs.open, showSaveDialog: async () => dialogs.save },
    clipboard: { writeText: (t) => clips.push(t) },
    BrowserWindow: { fromWebContents: () => ({}) },
  };
  const mod = load('main/data/' + kind + '.js', {
    fs, electron, '../ipc': { handleUi: (key, fn) => handlers.set(key, fn) },
    './passwords': {verifyUser:async()=>verify.ok}, child_process: {}, '../i18n': { tl: (s) => s }, '../security/session-policy': {siteOf:host=>host},
  }, {setTimeout(fn,ms) { timers.push({fn,ms}); return {unref(){}}; }});
  const options = { partitionFor: (sender) => sender.partition, broadcast() {} };
  if (kind === 'autofill') mod.registerAutofill(options);
  else mod.registerPasswords(options);
  const call = (key, partition, ...args) => handlers.get(key)({ sender: { partition } }, ...args);
  const page = (key,data)=>pageHandlers.get(key)({sender:tab,senderFrame:frame},data);
  const offer = () => timers.find(timer=>timer.ms===2000).fn();
  return { fs, mod, call, page, offer, notices, fills, frame, tab, appHandlers, verify, timers, dialogs, clips };
}

test('Passwords import quoted CSV, update duplicates and skip incomplete rows', async () => {
  const { fs, call } = vault('passwords');
  fs.files.set('import.csv', 'url,username,password\nhttps://example.test/,"Doe, Jane",demo\nhttps://example.test/login,"Doe, Jane",new\ninvalid,user,test\nhttps://example.test/,user,');
  assert.deepEqual(await call('pw:import', 'one'), { added: 1, updated: 1, skipped: 2 });
  const { entries } = call('pw:list', 'one');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].username, 'Doe, Jane');
  assert.equal(entries[0].origin, 'https://example.test');
  assert.ok(!('pass' in entries[0]) && !('password' in entries[0]));
  assert.deepEqual(call('pw:list', 'two').entries, []);
});

test('Passwords reject a CSV missing the password column without creating a vault', async () => {
  const { fs, call } = vault('passwords');
  fs.files.set('import.csv', 'url,username\nhttps://example.test/,demo');
  assert.match((await call('pw:import', 'one')).error, /columns/);
  assert.equal(fs.files.size, 1);
});

test('Passwords skip imports when OS encryption is unavailable', async () => {
  const { fs, call } = vault('passwords', false);
  fs.files.set('import.csv', 'url,password\nhttps://example.test/,demo');
  assert.deepEqual(await call('pw:import', 'one'), { added: 0, updated: 0, skipped: 1 });
  assert.equal(fs.files.size, 1);
});

test('Passwords treat malformed vault JSON as an empty list', () => {
  const { fs, call } = vault('passwords');
  fs.files.set(path.join('fixture', 'passwords', 'one.json'), '{');
  assert.deepEqual(call('pw:list', 'one'), { entries: [], never: [], encryption: true });
});

test('Autofill imports useful addresses once and limits field lengths', () => {
  const { mod, call } = vault('autofill');
  const row = { street: ' Pine ', city: 'Town', org: 'x'.repeat(201) };
  assert.equal(mod.importAddresses([null, { city: 'Town' }, row, { ...row, street: 'pine' }], 'one'), 1);
  const [address] = call('af:list', 'one').addresses;
  assert.equal(address.street, 'Pine');
  assert.equal(address.org, 'x'.repeat(200));
});

test('Autofill forgets only the selected profile on disk and in memory', () => {
  const { mod, call, fs } = vault('autofill');
  for (const profile of ['one', 'two']) mod.importAddresses([{ street: profile, city: 'Town' }], profile);
  mod.forgetProfile('one');
  assert.deepEqual(call('af:list', 'one').addresses, []);
  assert.ok(!fs.existsSync(path.join('fixture', 'autofill', 'one.json')));
  assert.ok(fs.existsSync(path.join('fixture', 'autofill', 'two.json')));
  assert.equal(call('af:list', 'two').addresses[0].street, 'two');
});

test('Autofill rejects invalid card checksums and unavailable encryption before writing', () => {
  const { call, fs } = vault('autofill', false);
  assert.equal(call('af:save-card', 'one', { number: '4111111111111112' }), 'invalid');
  assert.equal(call('af:save-card', 'one', { number: '4111111111111111' }), false);
  assert.equal(fs.files.size, 0);
});

test('Autofill stores an opaque card number and lists only its public fields', () => {
  const { call, fs } = vault('autofill');
  const card = { number: '4111 1111 1111 1111', cvv: '864', exp: '08/27' };
  assert.equal(call('af:save-card', 'one', card), true);
  const [publicCard] = call('af:list', 'one').cards;
  assert.deepEqual(publicCard, { id: publicCard.id, name: '', nickname: '', brand: 'Visa', last4: '1111', expMonth: 8, expYear: 2027 });
  const [saved] = JSON.parse(fs.readFileSync(path.join('fixture', 'autofill', 'one.json'))).cards;
  assert.equal(saved.num, Buffer.from('opaque fixture bytes').toString('base64'));
  assert.ok(!('cvv' in saved) && !('number' in saved));
});

test('Passwords carry a username between form steps and consume the save offer once', () => {
  const {page,call,offer,notices,fills,frame}=vault('passwords');
  page('pw:username','Alex');
  page('pw:submit',{password:'fixture secret'});
  offer();
  const [channel,proposal]=notices.at(-1);
  assert.equal(channel,'pw:offer-save');
  assert.equal(proposal.username,'Alex');
  assert.ok(call('pw:save-answer','one',proposal.id,'save','Alex'));
  assert.equal(call('pw:save-answer','one',proposal.id,'save','Alex'),false);
  page('pw:focus',{fieldType:'password'});
  const [,suggest]=notices.at(-1);
  const acc=suggest.accounts[0];
  assert.equal(call('pw:fill','one',suggest.id,acc.id),true);
  assert.deepEqual(fills,[['pw:fill',{username:'Alex',password:'fixture secret'}]]);
  frame.url='https://elsewhere.test';
  assert.equal(call('pw:fill','one',suggest.id,acc.id),false);
});

test('A generated password is offered at signup and saved only after submission', () => {
  const {page,call,offer,notices}=vault('passwords');
  page('pw:focus',{fieldType:'password',newPassword:true});
  const {id,generate}=notices.at(-1)[1];
  assert.match(generate,/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{15}$/);
  assert.ok(call('pw:fill','one',id,null,generate));
  assert.equal(call('pw:list','one').entries.length,0);
  page('pw:submit',{username:'Alex',password:generate});
  offer();
  assert.equal(notices.at(-1)[0],'pw:saved');
  assert.equal(call('pw:list','one').entries[0].username,'Alex');
});

test('Address submission proposes a save, fills the originating frame and ignores private submissions', () => {
  const {page,call,offer,notices,fills,tab}=vault('autofill');
  page('af:submit',{address:{street:' Lane ',city:'Town'}});
  offer();
  const [channel,proposal]=notices.at(-1);
  assert.equal(channel,'af:offer-save');
  assert.ok(call('af:save-answer','one',proposal.id,'save'));
  page('af:focus',{kind:'address'});
  const suggest=notices.at(-1)[1];
  return call('af:fill','one',suggest.id,suggest.items[0].id).then(ok=>{
    assert.ok(ok);
    assert.equal(fills[0][1].data.street,'Lane');
    tab.session.isPersistent=()=>false;
    const before=notices.length;
    page('af:submit',{address:{street:'Private',city:'New'}});
    offer();
    assert.equal(notices.length,before);
  });
});

test('Filling an address or a card in a private window does not record when it was used', async () => {
  const {page,call,notices,fills,tab,fs}=vault('autofill');
  call('af:save-address','one',{street:'Lane',city:'Town'}); call('af:save-card','one',{number:'4111 1111 1111 1111',exp:'08/27'});
  const file=path.join('fixture','autofill','one.json'), before=fs.readFileSync(file);
  tab.session.isPersistent=()=>false;
  const fill=async kind=>{ page('af:focus',{kind}); const {id,items}=notices.at(-1)[1]; return call('af:fill','one',id,items[0].id); };
  // the fixture's vault gives the same text for every number, so only that a card was filled matters here
  assert.deepEqual([await fill('address'),await fill('card')],[true,true]);
  assert.equal(fills.length,2);
  assert.equal(fs.readFileSync(file),before);
  tab.session.isPersistent=()=>true;
  await fill('address');
  assert.notEqual(fs.readFileSync(file),before);
});

test('Autofill honors per-profile preferences and sorts suggestions by recent use', () => {
  const {call,page,notices,tab} = vault('autofill');
  call('af:save-address','one',{street:'Old Rd',city:'A'}); call('af:save-address','one',{street:'New Rd',city:'B'});
  assert.equal(call('af:set-prefs','one',{addresses:false}),true);
  page('af:focus',{kind:'address'});
  assert.equal(notices.filter(n => n[0] === 'af:suggest').length,0);
  call('af:set-prefs','one',{});
  page('af:focus',{kind:'bogus'}); page('af:focus',null);
  page('af:focus',{kind:'card'});
  assert.equal(notices.filter(n => n[0] === 'af:suggest').length,0);
  page('af:focus',{kind:'address',rect:{x:1}});
  const [channel,suggest] = notices.at(-1);
  assert.equal(channel,'af:suggest');
  assert.deepEqual([suggest.top,suggest.secure,suggest.items.length],[true,true,2]);
  page('af:blur');
  assert.equal(notices.at(-1)[0],'af:suggest-hide');
  tab.getType = () => 'window';
  const before = notices.length;
  page('af:focus',{kind:'address'});
  assert.equal(notices.length,before);
});

test('Cards are offered, updated and filled only over https after the user is verified', async () => {
  const {call,page,notices,fills,frame,verify,appHandlers,tab,timers} = vault('autofill', true, true);
  const offer = () => timers.filter(t => t.ms === 2000).at(-1).fn();
  page('af:submit',{card:{number:'4111-1111-1111-1111',name:'Ann',exp:'08/27'},address:{street:'Rd',city:'T'}});
  offer();
  let [channel,proposal] = notices.at(-1);
  assert.equal([channel,proposal.kind,proposal.update,proposal.card.last4].join(),'af:offer-save,card,false,1111');
  assert.equal(call('af:save-answer','one',proposal.id,'dismiss'),false);
  page('af:submit',{card:{number:'4111111111111111',name:'Ann',exp:'08/27'}});
  const hooked = {...tab,getType:() => 'window'}; appHandlers.get('web-contents-created')({},hooked);
  tab.on = (k,fn) => tab[k] = fn;
  appHandlers.get('web-contents-created')({},tab);
  tab['did-navigate'](); tab.destroyed();
  page('af:submit',{card:{number:'4111111111111111',name:'Ann',exp:'08/27'}});
  offer();
  [,proposal] = notices.at(-1);
  assert.ok(call('af:save-answer','one',proposal.id,'save'));
  page('af:submit',{card:{number:'4111111111111111',name:'Ann',exp:'08/27'}});
  offer();
  assert.equal(notices.at(-1)[1].id,proposal.id);
  page('af:submit',{card:{number:'4111111111111111',name:'Ann B',exp:'09/28'}});
  offer();
  assert.equal(notices.at(-1)[1].update,true);
  page('af:submit',{card:{number:'1234'}}); page('af:submit',{}); page('af:submit',null);
  page('af:focus',{kind:'card'});
  const suggest = notices.at(-1)[1];
  const cardId = suggest.items[0].id;
  verify.ok = false;
  assert.equal(await call('af:fill','one',suggest.id,cardId),'auth');
  verify.ok = true;
  assert.equal(await call('af:fill','one',suggest.id,'missing'),false);
  assert.equal(await call('af:fill','one',suggest.id,cardId),true);
  assert.equal(fills.at(-1)[1].kind,'card');
  frame.url = 'http://insecure.test/';
  assert.equal(await call('af:fill','one',suggest.id,cardId),false);
  assert.equal(await call('af:fill','one',9999,cardId),false);
});

test('Saved cards update by id, reject a bad new number and can be deleted with addresses', () => {
  const {call} = vault('autofill');
  call('af:save-card','one',{number:'4111111111111111',expMonth:'8',expYear:'2027',name:'A',nickname:'Main'});
  const [card] = call('af:list','one').cards;
  assert.deepEqual([card.expMonth,card.expYear,card.nickname],[8,2027,'Main']);
  assert.equal(call('af:save-card','one',{number:'1111'},card.id),'invalid');
  assert.equal(call('af:save-card','one',{number:'5555555555554444',name:'B'},card.id),true);
  assert.equal(call('af:list','one').cards[0].brand,'Mastercard');
  assert.equal(call('af:save-card','one',{name:'C'},card.id),true);
  assert.equal(call('af:save-card','one',{},5),'invalid');
  call('af:save-address','one',{street:'Rd',city:'T'});
  const [address] = call('af:list','one').addresses;
  assert.equal(call('af:save-address','one',{street:'Changed',city:'T'},address.id),true);
  assert.equal(call('af:list','one').addresses[0].street,'Changed');
  assert.equal(call('af:delete','one','address',address.id),true);
  assert.equal(call('af:delete','one','card',card.id),true);
  const after = call('af:list','one');
  assert.deepEqual([after.addresses.length,after.cards.length],[0,0]);
});

test('Card brands are recognized from the number prefix', () => {
  const {call} = vault('autofill');
  const brands = {'4111111111111111':'Visa','5555555555554444':'Mastercard','378282246310005':'American Express','6011111111111117':'Discover',
    '30569309025904':'Diners Club','3530111333300000':'JCB'};
  for (const number of Object.keys(brands)) call('af:save-card','one',{number});
  assert.deepEqual(call('af:list','one').cards.map(c => c.brand).sort(),Object.values(brands).sort());
});

test('Passwords reveal, copy, edit and delete require the user and an existing entry', async () => {
  const {call,page,timers,notices,clips,fs} = vault('passwords',true,true);
  const save = (username,password) => { page('pw:submit',{username,password}); timers.filter(t => t.ms === 2000).at(-1).fn(); const [,p] = notices.at(-1); return call('pw:save-answer','one',p.id,'save'); };
  assert.equal(save('ann','secret1'),'saved');
  const [entry] = call('pw:list','one').entries;
  assert.equal(await call('pw:reveal','one',entry.id),'secret1');
  assert.equal(await call('pw:reveal','one','missing'),null);
  assert.equal(await call('pw:copy','one',entry.id),true);
  assert.deepEqual(clips,['secret1']);
  assert.equal(await call('pw:copy','one','missing'),false);
  assert.equal(await call('pw:edit','one',entry.id,{username:'bob',password:'next'}),true);
  assert.equal(await call('pw:reveal','one',entry.id),'next');
  assert.equal(await call('pw:edit','one','missing',{}),false);
  assert.equal(await call('pw:edit','one',entry.id),true);
  assert.equal(call('pw:list','one').entries[0].username,'bob');
  assert.equal(call('pw:delete','one',entry.id),true);
  assert.deepEqual(call('pw:list','one').entries,[]);
});

test('Passwords export a CSV with quoting and report cancelled dialogs', async () => {
  const {call,fs,dialogs,page,timers,notices} = vault('passwords',true,true);
  page('pw:submit',{username:'a,"b"',password:'p'});
  timers.filter(t => t.ms === 2000).at(-1).fn();
  call('pw:save-answer','one',notices.at(-1)[1].id,'save');
  assert.deepEqual(await call('pw:export','one'),{count:1});
  assert.equal(fs.files.get('export.csv'),'name,url,username,password,note\nsite.test,https://site.test/,"a,""b""",p,\n');
  dialogs.save = {canceled:true};
  assert.equal(await call('pw:export','one'),null);
  dialogs.open = {canceled:true};
  assert.equal(await call('pw:import','one'),null);
});

test('Passwords never-save choices, offer preference and page-channel validation', () => {
  const {call,page,timers,notices,tab} = vault('passwords',true,true);
  const submit = (data) => { page('pw:submit',data); timers.filter(t => t.ms === 2000).at(-1)?.fn(); };
  page('pw:focus',{fieldType:'text'});
  page('pw:focus',null);
  assert.equal(notices.length,0);
  submit({username:'u',password:'x'.repeat(513)}); submit({password:''}); submit(null);
  page('pw:username',''); page('pw:username','u'.repeat(300)); page('pw:username',5);
  assert.equal(notices.length,0);
  submit({username:'u',password:'pw1'});
  const offer = notices.at(-1)[1];
  assert.equal(call('pw:save-answer','one',offer.id,'never'),'never');
  assert.deepEqual(call('pw:list','one').never,['https://site.test']);
  submit({username:'u',password:'pw2'});
  assert.equal(notices.at(-1)[1],offer);
  assert.equal(call('pw:never-here','one',99999),false);
  page('pw:blur');
  assert.equal(notices.at(-1)[0],'pw:suggest-hide');
  assert.equal(call('pw:never-remove','one','https://site.test'),true);
  assert.deepEqual(call('pw:list','one').never,[]);
  assert.equal(call('pw:set-offer','one',false),true);
  const before = timers.length;
  page('pw:submit',{username:'u',password:'pw3'});
  assert.equal(timers.length,before);
  call('pw:set-offer','one',true);
  submit({username:'u',password:'pw3'});
  const second = notices.at(-1)[1];
  assert.equal(call('pw:never-here','one',second.id),true);
  assert.equal(call('pw:save-answer','one',second.id,'nope'),false);
  tab.getType = () => 'window';
  page('pw:focus',{fieldType:'password',newPassword:true});
  assert.notEqual(notices.at(-1)[0],'pw:suggest');
});

test('A private window fills saved passwords but keeps nothing: no save offer, no generated password, no last use', () => {
  const {page,call,notices,fills,timers,tab,fs}=vault('passwords');
  page('pw:submit',{username:'Alex',password:'fixture secret'});
  timers.find(t=>t.ms===2000).fn();
  call('pw:save-answer','one',notices.at(-1)[1].id,'save');
  const file=path.join('fixture','passwords','one.json'), before=fs.readFileSync(file), count=notices.length, waiting=timers.length;
  tab.session.isPersistent=()=>false;
  page('pw:submit',{username:'New',password:'other'});
  assert.deepEqual([notices.length,timers.length],[count,waiting]);
  page('pw:focus',{fieldType:'password',newPassword:true});
  const suggest=notices.at(-1)[1];
  assert.equal(suggest.generate,null);
  assert.equal(call('pw:fill','one',suggest.id,suggest.accounts[0].id),true);
  assert.equal(fills.length,1);
  assert.equal(fs.readFileSync(file),before);
});

test('Passwords matching accounts, update hints and tab lifecycle', async () => {
  const {call,page,timers,notices,frame,tab,appHandlers,fills} = vault('passwords',true,true);
  const submit = (data) => { page('pw:submit',data); timers.filter(t => t.ms === 2000).at(-1).fn(); return notices.at(-1)[1]; };
  assert.equal(call('pw:save-answer','one',submit({username:'u',password:'a'}).id,'save'),'saved');
  submit({username:'u',password:'a'});
  assert.equal(notices.at(-1)[0],'pw:offer-save');
  assert.equal(submit({username:'u',password:'b'}).update,true);
  assert.equal(submit({password:'b'}).update,true);
  page('pw:focus',{fieldType:'password',rect:{x:1}});
  const suggest = notices.at(-1)[1];
  assert.equal(suggest.accounts.length,1);
  assert.equal(suggest.accounts[0].exact,true);
  assert.equal(call('pw:fill','one',suggest.id,'nope'),false);
  assert.equal(call('pw:fill','one',suggest.id,suggest.accounts[0].id),true);
  assert.equal(fills.at(-1)[1].password,'a');
  assert.equal(call('pw:fill','one',suggest.id,null,'x'.repeat(65)),false);
  assert.equal(call('pw:fill','one',1234,'x'),false);
  const hooks = {};
  const wc = {id:4,getType:() => 'webview',on:(k,fn) => { hooks[k] = fn; }};
  appHandlers.get('web-contents-created')({},{getType:() => 'window'});
  appHandlers.get('web-contents-created')({},wc);
  hooks['did-navigate'](); hooks.destroyed();
});

test('Passwords import skips columns it cannot map and forgetting a profile removes its vault', async () => {
  const {call,fs,mod,dialogs} = vault('passwords',true,true);
  fs.files.set('import.csv','website,login,login_password\nhttps://a.test,u,p\n\n');
  assert.deepEqual(await call('pw:import','one'),{added:1,updated:0,skipped:0});
  fs.files.set('import.csv','url,password\nhttps://b.test,pw\n');
  assert.deepEqual(await call('pw:import','one'),{added:1,updated:0,skipped:0});
  fs.files.set('import.csv','');
  assert.ok((await call('pw:import','one')).error);
  mod.forgetProfile('one');
  assert.deepEqual(call('pw:list','one').entries,[]);
});

test('Windows Hello verification maps each result and remembers a success for a minute', async () => {
  const run = async (results, platform = 'win32') => {
    const calls = [];
    const mod = load('main/data/passwords.js', { fs: memoryFiles(), electron: { app: { getPath: () => 'f', on() {} } }, '../ipc': { handleUi() {} }, '../i18n': { tl: s => s },
      '../security/session-policy': { siteOf: h => h }, child_process: { execFile: (_c, _a, _o, done) => { calls.push(1); const r = results.shift(); done(r === 'error' ? new Error('x') : null, r); } } },
      { process: { platform, env: {} } });
    return { mod, calls };
  };
  const { mod, calls } = await run(['Verified', 'unavailable:DeviceNotPresent', 'unavailable:NotConfiguredForUser', 'Canceled', 'error']);
  assert.equal(await mod.verifyUser(), true);
  assert.equal(await mod.verifyUser(), true);
  assert.equal(calls.length, 1);
  const absent = await run(['unavailable:DeviceNotPresent', 'unavailable:NotConfiguredForUser', 'Canceled', 'error']);
  assert.deepEqual([await absent.mod.verifyUser(), await absent.mod.verifyUser(), await absent.mod.verifyUser(), await absent.mod.verifyUser()], [true, true, false, false]);
  assert.equal(await (await run([], 'linux')).mod.verifyUser(), true);
});

test('Damaged stores with null lists load as empty instead of throwing', () => {
  for (const [kind, key, list] of [['passwords', 'pw:list', 'entries'], ['autofill', 'af:list', 'cards']]) {
    const {fs, call} = vault(kind);
    fs.readFileSync = () => JSON.stringify({entries: null, never: null, cards: null, addresses: null});
    assert.deepEqual(call(key, 'one')[list], [], kind);
  }
});

test('Cards: Elo prefixes are not Visa, and every expiry path validates the month and expands the year', () => {
  const {call} = vault('autofill');
  call('af:save-card','one',{number:'4011780000000006',expMonth:'13',expYear:'27'});
  call('af:save-card','one',{number:'4111111111111111',expMonth:'8',expYear:'27'});
  const cards = call('af:list','one').cards;
  const elo = cards.find(c => c.last4 === '0006'), visa = cards.find(c => c.last4 === '1111');
  assert.deepEqual([elo.brand, elo.expMonth, elo.expYear], ['Elo', 0, 0]);
  assert.deepEqual([visa.brand, visa.expMonth, visa.expYear], ['Visa', 8, 2027]);
});

test('Card brands: Elo is matched by its BIN ranges only, so Visa and Discover cards nearby keep their brand', () => {
  const {call} = vault('autofill');
  const cases = [['6500000000000002','Discover'],['6504050000000003','Elo'],['5066990000000002','Elo'],['4111110000000005','Visa'],['4500000000000007','Visa']];
  for (const [number] of cases) call('af:save-card','one',{number});
  const cards = call('af:list','one').cards;
  assert.deepEqual(cards.map(c => c.brand), cases.map(([, brand]) => brand));
});
