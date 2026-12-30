'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { load, mockIpc, memoryFiles } = require('./helpers');
const noop = () => {};

async function browser(opts = {}) {
  const ipc = mockIpc(), fs = opts.fs || memoryFiles(), windows = [], sessions = new Map(), resolvers = [];
  const guests = new Map(), reg = {};
  const session = { fromPartition(part) {
    if (!sessions.has(part)) sessions.set(part, Object.assign(new EventEmitter(), {
      preloads: [], clearStorageData() { this.cleared = true; }, clearCache() { this.evicted = true; },
      registerPreloadScript(p) { this.preloads.push(p.filePath); }, getAllExtensions: () => [],
    }));
    return sessions.get(part);
  } };
  class Window extends EventEmitter {
    constructor(opts) {
      super(); this.id = windows.length + 1; this.opts = opts; this.sent = [];
      this.webContents = Object.assign(new EventEmitter(), { send: (...args) => this.sent.push(args),
        setWindowOpenHandler: noop, executeJavaScript: async () => 'Tab title' });
      windows.push(this);
    }
    loadFile(_file, {query}) { this.query = query; }
    static fromWebContents(wc) { return windows.find(w => w.webContents === wc); }
    isDestroyed() { return false; }
    isMaximized() { return !!this.maximized; }
    maximize() { this.maximized = true; }
    isMinimized() { return false; }
    isFullScreen() { return false; }
    isFocused() { return true; }
    focus() { this.emit('focus'); }
    close() { this.closed = true; this.emit('closed'); }
    setAppDetails(d) { this.details = d; }
    hookWindowMessage() {}
    setOverlayIcon(icon, text) { this.overlay = [icon, text]; }
    minimize() { this.minimized = true; }
    unmaximize() { this.maximized = false; }
    restore() { this.restored = true; }
    setBackgroundColor(c) { this.bg = c; }
    show() { this.visible = true; } isVisible() { return !!this.visible; }
    setAlwaysOnTop(on) { (this.onTop ||= []).push(on); } setIgnoreMouseEvents(on) { this.ignoresMouse = on; } loadURL(u) { this.url = u; } setBounds(b) { this.bounds = b; }
    showInactive() { this.visible = true; } hide() { this.visible = false; } destroy() { this.destroyed = true; }
    getBounds() { return this.getNormalBounds(); }
    getNormalBounds() { return {x:0,y:0,width:900,height:600}; }
  }
  let ready;
  const app = Object.assign(new EventEmitter(), {
    enableSandbox: noop, setAppUserModelId: noop, setUserTasks: t => { app.tasks = t; }, setPath: noop, commandLine: {appendSwitch:noop}, requestSingleInstanceLock: () => true,
    hasSingleInstanceLock: () => true, getApplicationNameForProtocol: () => opts.handler || 'Other', userAgentFallback:'Chrome/100 Electron/20', getPath: k => k, getAppMetrics:()=>[{pid:12,memory:{workingSetSize:4000}}],
    configureHostResolver: v => resolvers.push(v), isReady: () => true, getLocale: () => 'en',
    whenReady: () => ({then: fn => { ready = fn; }}),
  });
  const asked = [];
  const policy = {askNext: u => asked.push(u), prefsFor: () => ({}), install: noop, forgetPrefs: noop, forgetPrivate: noop, ruleForContents:()=>null, keepAliveReason:()=>null};
  const nativeImage = {createFromDataURL:u => ({isEmpty:() => false, url:u}), createFromPath:p => ({isEmpty:() => p.endsWith('none.png'), resize:() => ({toDataURL:() => 'data:' + p})})};
  const opened = [];
  const electron = {app, session, nativeImage, shell:{openExternal:async u => { opened.push(u); if (opts.shellFails && u.includes('registeredAppMachine')) throw new Error('no'); }}, BrowserWindow:Window, nativeTheme:{}, Menu:{setApplicationMenu:noop}, screen:{getCursorScreenPoint:() => ({x:40,y:20})},
    ipcMain:new EventEmitter(), webContents:{fromId:id=>guests.get(id)}, protocol:{registerSchemesAsPrivileged:list => { reg.schemes = list.map(x => x.scheme); }}};
  load('main/main.js', {
    fs, electron, child_process:{execFile:(_c,args,_o,done) => { const out = opts.reg?.(args[1]); done(out == null ? new Error('missing') : null, out || ''); }}, './ipc':ipc, './paths':require('../../main/paths'),
    './security/session-policy':{createPolicy:ctx => { reg.policy = ctx; return policy; }, siteKeyOf:url=>new URL(url).hostname, siteOf:host=>host.split('.').slice(-2).join('.')}, './i18n':{startupLanguage:() => 'en', tl:s => s},
    './security/adblock':{STUB:{scheme:'kona-stub'}}, './security/crx-verify':{wrapFetch() {}},
    './session':{startSession:noop, registerSession:o => { reg.session = o; }, windowClosed:noop, snapshotOf:noop},
    './updater':{startUpdater:noop}, './data/importer':{registerImporter:(_h,o) => { reg.importer = o; }},
    './data/passwords':{registerPasswords:o => { reg.passwords = o; },forgetProfile:noop}, './data/autofill':{registerAutofill:o => { reg.autofill = o; },forgetProfile:noop},
    'electron-chrome-web-store':{installChromeWebStore:async () => {}},
    './features/apps':{register:o => { reg.apps = o; },iconPaths:() => ({png:'a.png',ico:'a.ico'}),appUserModelId:id => id,launchArgs:id => id,get:() => null,appIdFrom:(argv) => argv.includes('--gone-app') ? 'gone' : null, forgetProfile:noop},
    './features/reader':{registerReader:noop, watchReader:noop}, './features/translate':{registerTranslate:noop, watchTranslate:noop}, './features/live-text':{registerLiveText:noop}, './features/smart-answers':{registerSmartAnswers:noop}, './features/distractions':{registerDistractions:noop}, './features/pip-snap':{registerPipSnap:noop}, './features/price-watch':{registerPriceWatch:noop}, './features/site-icons':{SCHEME:{scheme:'kona-icon'}, registerSiteIcons:fn => { reg.privateIcons = fn; }, forgetPrivateIcons:p => { reg.iconsGone = p; }}, './features/notes':{registerNotes:noop, watchNotes:noop}, './features/print':{register:noop},
    './features/downloads':{registerDownloads:o => { reg.downloads = o; }, dropDownloads:p => { reg.dropped = p; }}, './features/context-menu':{registerContextMenu:o => { reg.ctxMenu = o; }, watchPage:noop}, './features/screenshot':{registerScreenshot:noop},
    './features/screen-share':{registerShare:o => { reg.share = o; },installShare:noop}, './features/media':{registerMedia:o => { reg.media = o; }, watchMedia:noop},
    './features/extensions':{attach:noop,trackTab:noop,registerExtensions:o => { reg.extensions = o; },ElectronChromeExtensions:{handleCRXProtocol:noop}},
  }, {setTimeout:opts.setTimeout || noop,process:{env:{},argv:['kona'],platform:'linux',versions:{},getSystemMemoryInfo:() => ({total:8,free:2}),...opts.process}});
  await ready();
  const call = (name, ...args) => ipc.call(name, {sender:windows[0].webContents}, ...args);
  function guest() {
    const wc=Object.assign(new EventEmitter(),{id:12,session:session.fromPartition('persist:kona'),
      getType:()=>'webview',getOSProcessId:()=>12,getURL:()=>'https://origin.test',isDestroyed:()=>false,
      hostWebContents:windows[0].webContents,setWebRTCIPHandlingPolicy:noop,setWindowOpenHandler(fn){this.open=fn;},
      navigationHistory:{getAllEntries:()=>[{url:'https://origin.test'}],getActiveIndex:()=>0}});
    guests.set(wc.id,wc);
    app.emit('web-contents-created',{},wc);
    return wc;
  }
  return {call, ipc, windows, session, resolvers, fs, app, guest, policy, opened, reg, asked, ipcMain:electron.ipcMain};
}

test('Startup maximizes the primary window and opens external links in it', async () => {
  const {windows,app,reg} = await browser();
  const [w] = windows;
  assert.deepEqual(reg.schemes,['crx','kona-stub','kona-icon']); // Electron keeps only the last registration: the extensions' scheme goes along
  w.emit('ready-to-show'); // often before the UI's scripts run: the notice waits until they listen
  assert.ok(!w.sent.some(([c]) => c === 'win:shown'));
  w.webContents.emit('dom-ready');
  app.emit('second-instance',{},['kona','--','https://one.test','unknown.txt']);
  assert.equal(w.opts.webPreferences.nodeIntegration,false);
  assert.equal(w.maximized,true);
  assert.deepEqual(w.sent.filter(([channel]) => channel !== 'win:state'), [['win:shown'],['tab:external','https://one.test']]);
  // "New window" from the taskbar jump list: a new window, no tab in the current one
  const windowsBefore = windows.length;
  app.emit('second-instance',{},['kona','--new-window']);
  assert.equal(windows.length,windowsBefore+1);
});

test('Profile windows reuse their partition, isolate identities and protect in-use data', async () => {
  const {call, windows, session} = await browser();
  assert.equal(await call('profile:use','bad'),false);
  assert.equal(await call('profile:use','persist:kona',{name:'Home'}),true);
  assert.equal(await call('profile:open-window','persist:kona-work'),'opened');
  assert.equal(await call('profile:open-window','persist:kona-work'),'focused');
  assert.equal(windows[1].query.partition,'persist:kona-work');
  assert.equal(session.fromPartition('persist:kona-work').preloads.length,6);
  assert.equal(await call('profile:forget','persist:kona-work'),false);
  assert.equal(await call('profile:forget','persist:kona-gone'),true);
  assert.ok(session.fromPartition('persist:kona-gone').cleared);
});

test('Private cleanup clears only the temporary partition', async () => {
  const {call, session, windows} = await browser();
  await call('win:new-private');
  const part = windows[1].query.private;
  windows[1].close();
  await new Promise(setImmediate);
  assert.ok(session.fromPartition(part).evicted);
  assert.ok(!session.fromPartition('persist:kona').cleared);
  await call('data:clear','persist:kona',{cache:true});
  assert.ok(session.fromPartition('persist:kona').evicted);
});

test('Suggestions omit credentials, cap results and ignore invalid queries', async () => {
  const {call, session} = await browser();
  const seen = [];
  session.fromPartition('kona-suggest').fetch = async (url, opts) => {
    seen.push([new URL(url).searchParams.get('q'),opts.credentials]);
    return {ok:true,json:async () => ['q',[false,...Array.from({length:10},(_,i)=>String(i))]]};
  };
  assert.deepEqual(await call('suggest','x'.repeat(201)),[]);
  assert.equal((await call('suggest','a & b',null,'google')).length,8);
  assert.deepEqual(seen,[['a & b','omit']]);
});

test('DNS changes are persisted and duplicate choices do not reconfigure the resolver', async () => {
  const {call,resolvers} = await browser();
  assert.equal(call('dns:get'),true);
  call('dns:set',false); call('dns:set',false);
  assert.equal(call('dns:get'),false);
  assert.deepEqual(resolvers.map(r=>r.secureDnsServers.length),[1,0]);
});

test('Main forwards page keyboard shortcuts and distinguishes automatic popups from clicked links', async () => {
  const {guest,windows}=await browser();
  const tab=guest(), w=windows[0], url='https://next.test';
  assert.equal(tab.open({url}).action,'deny');
  assert.equal(w.sent.at(-1)[0],'popup:blocked');
  tab.emit('before-mouse-event',{}, {type:'mouseDown'});
  assert.equal(tab.open({url}).action,'deny');
  assert.deepEqual(w.sent.at(-1),['tab:open',url]);
  for (const [input,key] of [[{key:'ArrowLeft',alt:true},'back'],[{key:'F11'},'f11'],[{key:'F3'},'f3'],[{key:'T',control:true},'t'],[{key:'v',code:'KeyV',alt:true},'v']]) {
    let prevented=false;
    tab.emit('before-input-event',{preventDefault:()=>{prevented=true;}},{type:'keyDown',...input});
    assert.ok(prevented);
    assert.equal(w.sent.at(-1)[1].key,key);
  }
});

test('Restoring a suspended tab consumes its history token on attachment', async () => {
  const {guest,app,windows,call}=await browser();
  const tab=guest(), ui=windows[0].webContents;
  ui.getType=()=>'window';
  app.emit('web-contents-created',{},ui);
  assert.deepEqual(call('tab:suspend-info',tab.id,'persist:kona'),{kb:4000,keep:null});
  const token=call('tab:stash',tab.id), params={src:'about:blank#kona-restore-'+token}, prefs={};
  ui.emit('will-attach-webview',{},prefs,params);
  assert.equal(params.src,'');
  assert.ok(prefs.sandbox && prefs.contextIsolation);
  const restored=[];
  ui.emit('did-attach-webview',{}, {navigationHistory:{restore:async h=>restored.push(h)}});
  assert.deepEqual(restored,[{entries:[{url:'https://origin.test'}],index:0}]);
  const again={src:'about:blank#kona-restore-'+token};
  ui.emit('will-attach-webview',{}, {},again);
  assert.notEqual(again.src,'');
});

test('Moving a tab hands its history to a sibling window and rejects a different profile', async () => {
  const {guest,windows,call}=await browser();
  const tab=guest();
  call('win:new','https://initial.test');
  await call('profile:open-window','persist:kona-work');
  const payload={wcId:tab.id,url:tab.getURL(),title:'x'.repeat(310)};
  assert.equal(await call('tab:move',{...payload,to:{window:windows[2].id}}),false);
  assert.equal(await call('tab:move',{...payload,to:{window:windows[1].id}}),true);
  const [,adopt]=windows[1].sent.find(([name])=>name==='tab:adopt');
  assert.equal(adopt.title.length,300);
  assert.match(adopt.restore,/^[0-9a-f]{16}$/);
  assert.equal((await call('win:others')).length,1);
});

test('Window controls, theme, language and defaults only act on valid input', async () => {
  const {call, windows:[w], app} = await browser();
  await call('win:minimize'); assert.equal(w.minimized,true);
  await call('win:maximize'); assert.equal(w.maximized,true);
  await call('win:maximize'); assert.equal(w.maximized,false);
  await call('theme:set','sepia'); assert.equal(w.bg,undefined);
  await call('theme:set','dark'); assert.ok(w.bg);
  assert.equal(await call('win:count'),1);
  assert.deepEqual(await call('win:role'),{primary:true});
  assert.equal(await call('default:status').then(s=>s.registered),false);
  assert.deepEqual(await call('ext:list'),[]);
  await call('win:close'); assert.equal(w.closed,true);
});

test('Extra windows list each other\'s tabs and focus a requested tab', async () => {
  const {call, windows, ipc} = await browser();
  assert.equal(await call('win:new','https://moved.test'),true);
  assert.equal(windows.length,2);
  const [first,second] = windows;
  second.webContents.executeJavaScript = async (code) => (code.includes('tabs.map')
    ? [{id:'4',url:'https://two.test/',title:'Two'},{id:5,url:'ftp://skip'},null] : 'Second');
  assert.deepEqual(await call('win:others'),[{id:2,title:'Second'}]);
  assert.deepEqual(await call('win:tabs'),[{winId:2,id:4,url:'https://two.test/',title:'Two'}]);
  await call('win:new-private'); // neither listed nor told about the others
  windows[2].webContents.executeJavaScript = second.webContents.executeJavaScript; // it has tabs that could leak
  assert.deepEqual((await call('win:others')).map(w => w.id),[2]);
  assert.deepEqual((await call('win:tabs')).map(t => t.winId),[2]);
  assert.deepEqual(await ipc.call('win:tabs',{sender:windows[2].webContents}),[]);
  windows[2].close();
  assert.equal(await call('win:focus-tab',99,1),false);
  second.minimized = true; second.isMinimized = () => true;
  assert.equal(await call('win:focus-tab',2,4),true);
  assert.equal(second.restored,true);
  assert.deepEqual(second.sent.at(-1),['tab:select',4]);
  second.emit('closed');
  assert.equal(await call('win:count'),1);
});

test('Extension list localizes names, picks the best icon and sorts alphabetically', async () => {
  const {call, session, fs} = await browser();
  const path = require('node:path');
  fs.files.set(path.join('/ext/b','_locales','en','messages.json'),JSON.stringify({NAME:{message:'Beta'},Desc:{message:'Described'}}));
  const ext = (id,name,extra) => ({id,name,version:'1',path:'/ext/'+id,manifest:{description:'',...extra}});
  session.fromPartition('persist:kona').getAllExtensions = () => [
    ext('z','Zulu',{icons:{16:'s.png',48:'m.png',256:'big.png'},options_page:'o.html'}),
    ext('b','__MSG_name__',{default_locale:'en',description:'__MSG_desc__',options_ui:{page:'ui.html'},icons:{256:'huge.png'}}),
    ext('a','__MSG_missing__',{icons:{128:'none.png'}}),
  ];
  const list = await call('ext:list');
  assert.deepEqual(list.map(e => [e.id,e.name,e.description,e.icon,e.options]),[
    ['a','__MSG_missing__','',null,null],
    ['b','Beta','Described','data:'+path.join('/ext/b','huge.png'),'ui.html'],
    ['z','Zulu','','data:'+path.join('/ext/z','m.png'),'o.html'],
  ]);
});

test('Pinned tabs open cross-site navigations in a new tab; crashes are reported to the UI', async () => {
  const {call, windows:[w], guest} = await browser();
  const wc = guest();
  const nav = (url, extra = {}) => { const e = {url, isMainFrame:true, isSameDocument:false, preventDefault() { this.stopped = true; }, ...extra}; wc.emit('will-navigate', e); return e; };
  assert.equal(nav('https://other.test/').stopped, undefined);
  w.webContents.send = (...a) => w.sent.push(a);
  await call('tab:pinned', 12, true);
  assert.equal(nav('https://other.test/').stopped, true);
  assert.deepEqual(w.sent.at(-1), ['tab:open', 'https://other.test/']);
  const count = w.sent.length;
  for (const e of [nav('https://sub.origin.test/x'), nav('ftp://x', {}), nav('https://other.test/', {isSameDocument:true}), nav('https://other.test/', {isMainFrame:false})]) assert.equal(e.stopped, undefined);
  assert.equal(w.sent.length, count + 0);
  await call('tab:pinned', 12, false);
  assert.equal(nav('https://other.test/').stopped, undefined);
  wc.emit('render-process-gone', {}, {reason:'clean-exit'});
  wc.emit('render-process-gone', {}, {reason:'crashed'});
  assert.deepEqual(w.sent.at(-1), ['tab:crashed', {id:12, reason:'crashed'}]);
  wc.emit('destroyed');
});

test('Each search engine has its own suggestion endpoint and failures return no suggestions', async () => {
  const {call, session} = await browser();
  const urls = [];
  let mode = 'ok';
  session.fromPartition('kona-suggest').fetch = async url => {
    urls.push(new URL(url).host);
    if (mode === 'throw') throw new Error('offline');
    return {ok:mode === 'ok', json:async () => ['q',['one',2,'two']]};
  };
  for (const engine of ['duckduckgo','bing','ecosia','brave','google']) assert.deepEqual(await call('suggest','cats',null,engine),['one','two']);
  assert.deepEqual(urls,['duckduckgo.com','api.bing.com','ac.ecosia.org','search.brave.com','suggestqueries.google.com']);
  assert.deepEqual(await call('suggest','cats',null,'unknown'),[]);
  assert.deepEqual(await call('suggest','  ',null),[]);
  mode = 'bad'; assert.deepEqual(await call('suggest','cats'),[]);
  mode = 'throw'; assert.deepEqual(await call('suggest','cats'),[]);
});

test('Memory saver reports tab memory and stashes history only for the owning window', async () => {
  const {call, guest} = await browser();
  guest();
  assert.deepEqual(await call('tab:suspend-info',12,'persist:kona'),{kb:4000,keep:null});
  assert.deepEqual(await call('tab:suspend-info',12),{kb:4000,keep:null});
  assert.equal(await call('tab:suspend-info',99),null);
  const token = await call('tab:stash',12);
  assert.match(token,/^[a-f0-9]{16}$/);
  assert.equal(await call('tab:stash',99),null);
  await call('tab:stash-drop',token); await call('tab:stash-drop',5);
  assert.deepEqual(await call('sys:memory'),{total:8,free:2});
});

test('Moving a tab validates the address and routes it to a window, a drop point or a new window', async () => {
  const {call, windows} = await browser();
  const adopted = w => w.sent.filter(([c]) => c === 'tab:adopt').at(-1);
  assert.equal(await call('tab:move',{url:'javascript:1'}),false);
  assert.equal(await call('tab:move',undefined),false);
  await call('win:new');
  const second = windows[1];
  assert.equal(await call('tab:move',{url:'https://m.test',title:'T'.repeat(400),to:{window:second.id}}),true);
  assert.equal(adopted(second)[0],'tab:adopt');
  assert.equal(adopted(second)[1].title.length,300);
  assert.equal(await call('tab:move',{url:'kona://settings',to:{point:{x:10,y:10}}}),true);
  assert.equal(adopted(second)[1].clientX,10);
  // a real drag drops where the cursor is (as Electron measures it), not where the page thinks
  assert.equal(await call('tab:move',{url:'https://m.test',to:{cursor:true,point:{x:10,y:500}}}),true);
  assert.equal(adopted(second)[1].clientX,40);
  assert.equal(await call('tab:move',{url:'https://m.test',to:{point:{x:10,y:500}}}),true);
  assert.equal(windows.length,3);
  assert.equal(await call('tab:move',{url:'https://m.test',to:{point:{x:10,y:500},allowNew:false}}),false);
  assert.equal(await call('tab:move',{url:'https://m.test',to:{newWindow:true}}),true);
  assert.equal(await call('tab:move',{url:'https://m.test',to:{}}),false);
});

test('Several selected tabs move together, after the first one, to a window or a new one', async () => {
  const {call, windows} = await browser();
  await call('win:new');
  const second = windows[1];
  const adopted = (w) => w.sent.filter(([c]) => c === 'tab:adopt').map(([, a]) => [a.url, !!a.follow]);
  assert.equal(await call('tab:move',{url:'https://a.test',to:{window:second.id},more:[{url:'https://b.test'},{url:'javascript:x'},null,{url:'https://c.test'}]}),true);
  assert.deepEqual(adopted(second),[['https://a.test',false],['https://b.test',true],['https://c.test',true]]);
  // a new window gets the others once its page has loaded (after the first, which it was opened for)
  assert.equal(await call('tab:move',{url:'https://d.test',to:{newWindow:true},more:[{url:'https://e.test'}]}),true);
  const third = windows.at(-1);
  assert.deepEqual(adopted(third),[]);
  third.webContents.emit('did-finish-load');
  assert.deepEqual(adopted(third),[['https://d.test',false],['https://e.test',true]]);
  // dropped where the cursor is, outside any bar: a new window, with the others too
  assert.equal(await call('tab:move',{url:'https://f.test',to:{point:{x:10,y:500}},more:[{url:'https://g.test'}]}),true);
  const fourth = windows.at(-1);
  fourth.webContents.emit('did-finish-load');
  assert.deepEqual(adopted(fourth),[['https://f.test',false],['https://g.test',true]]);
  // no more than 50 go along
  await call('tab:move',{url:'https://h.test',to:{window:second.id},more:Array.from({length:70},(_,i)=>({url:`https://m${i}.test`}))});
  assert.equal(adopted(second).length,3+1+50);
});

test('Among overlapping windows the one in front takes the dragged tab, and a label window follows it', async () => {
  const {call, windows} = await browser();
  await call('win:new'); await call('win:new');
  const [first, second, third] = windows;
  const over = (w) => w.sent.filter(([c]) => c === 'tab:drag-over').at(-1)?.[1];
  const tick = () => new Promise((r) => setTimeout(r, 90));
  await call('tab:drag-watch',{title:'<b>T</b>',url:'https://a.test',count:2,icon:'javascript:1',dark:true});
  const label = windows.at(-1);
  await tick();
  // opened last = in front
  assert.equal(over(third)?.x,40); assert.equal(over(second),undefined);
  // the label: ignores the mouse, carries the title as text, refuses an icon that isn't an image address
  assert.equal(label.opts.focusable,false); assert.equal(label.ignoresMouse,true);
  const html = decodeURIComponent(label.url);
  assert.ok(html.includes('&#60;b&#62;T&#60;/b&#62;') && !html.includes('javascript:1') && html.includes('<b>2</b>'));
  assert.ok(!label.visible); // the cursor is over a window that shows its own label
  second.focus(); await tick();
  assert.equal(over(third),null); assert.equal(over(second)?.x,40);
  // the source window in front covers the others: nobody takes the tab
  first.focus(); await tick();
  assert.equal(over(second),null);
  await call('tab:drag-watch',null);
  assert.equal(label.destroyed,true);
});

test('A private tab dragged over a normal window is not announced there: it would save the icon of the site', async () => {
  const {call, ipc, windows} = await browser();
  await call('win:new-private');
  const [normal, priv] = windows;
  normal.focus(); // in front, under the cursor
  await ipc.call('tab:drag-watch',{sender:priv.webContents},{title:'T',url:'https://secret.test'});
  await new Promise((r) => setTimeout(r, 90));
  await call('tab:drag-watch',null);
  assert.equal(normal.sent.some(([c,d]) => c === 'tab:drag-over' && d),false);
});

test('A drag raises the other windows over the source, so the one in front at the cursor takes the tab', async () => {
  const {call, windows} = await browser();
  await call('win:new');
  const [first, second] = windows;
  first.focus(); // pressing the tab brought the source window to the front, over the other one
  await call('tab:drag-watch',{title:'T',url:'https://a.test'});
  assert.equal(second.onTop.join(),'true,false'); // raised without the keyboard
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(second.sent.filter(([c]) => c === 'tab:drag-over').at(-1)?.[1]?.x,40);
  await call('tab:drag-watch',null); // the UI ends the watch right before asking for the move
  assert.equal(await call('tab:move',{url:'https://b.test',to:{cursor:true}}),true);
  assert.ok(second.sent.some(([c,a]) => c === 'tab:adopt' && a.url === 'https://b.test'));
});

test('While a tab is dragged outside, the window under the cursor is told where it would go in', async () => {
  const {call, windows} = await browser();
  await call('win:new');
  const second = windows[1];
  const overs = () => second.sent.filter(([c]) => c === 'tab:drag-over').map(([, d]) => d);
  await call('tab:drag-watch',{title:'T'.repeat(400),url:'https://a.test',count:3});
  await new Promise((r) => setTimeout(r, 90));
  assert.deepEqual(overs().at(-1),{x:40,y:20,title:'T'.repeat(300),url:'https://a.test',count:3});
  // the source window itself is never the target
  assert.equal(windows[0].sent.some(([c]) => c === 'tab:drag-over'),false);
  await call('tab:drag-watch',null);
  assert.equal(overs().at(-1),null);
  const n = overs().length;
  await new Promise((r) => setTimeout(r, 90));
  assert.equal(overs().length,n); // stopped
  // a drop ends the watch too
  await call('tab:drag-watch',{title:'T',url:'https://a.test'});
  await new Promise((r) => setTimeout(r, 60));
  await call('tab:move',{url:'https://a.test',to:{cursor:true}});
  assert.equal(overs().at(-1),null);
  await call('tab:drag-watch','bad');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(overs().at(-1),null);
});

test('Profile identity, taskbar badge, default browser settings and tab kill follow their rules', async () => {
  const {call, guest, windows:[w], opened} = await browser();
  await call('profile:identity',{name:'N'.repeat(100),badge:'data:image/png;base64,AAA'});
  await call('profile:identity',{name:5,badge:'data:text/html,x'});
  await call('profile:identity');
  assert.equal(await call('default:set'),true);
  assert.deepEqual(opened,['ms-settings:defaultapps?registeredAppMachine=Kona']);
  const wc = guest(); wc.forcefullyCrashRenderer = () => { wc.crashed = true; };
  assert.equal(await call('tab:kill',99),false);
  assert.equal(await call('tab:kill',12),true);
  assert.equal(wc.crashed,true);
});

test('Default settings fall back to the generic Windows page when the registered app page is unavailable', async () => {
  const {call, opened} = await browser({shellFails:true});
  assert.equal(await call('default:set'),true);
  assert.deepEqual(opened,['ms-settings:defaultapps?registeredAppMachine=Kona','ms-settings:defaultapps']);
});

test('Page keyboard shortcuts are forwarded to the UI and devtools or fullscreen are handled locally', async () => {
  const {guest, windows:[w]} = await browser();
  const wc = guest(); wc.openDevTools = () => { wc.devtools = true; };
  const sent = [];
  w.webContents.send = (...a) => sent.push(a);
  const press = input => { const e = {preventDefault() { e.stopped = true; }}; wc.emit('before-input-event',e,{type:'keyDown',key:'',code:'',...input}); return e.stopped === true; };
  assert.equal(press({type:'keyUp',key:'t',control:true}),false);
  assert.equal(press({alt:true,key:'ArrowLeft'}),true);
  assert.equal(press({alt:true,key:'ArrowRight'}),true);
  assert.equal(press({key:'F11'}),true);
  assert.equal(press({key:'F3',shift:true}),true);
  assert.equal(press({control:true,shift:true,key:'I'}),true);
  assert.equal(wc.devtools,true);
  assert.equal(press({alt:true,code:'KeyZ'}),true);
  assert.equal(press({alt:true,code:'KeyV'}),true);
  assert.equal(press({control:true,key:'T'}),true);
  assert.equal(press({control:true,key:'q'}),false);
  assert.equal(press({key:'a'}),false);
  assert.deepEqual(sent.map(([,m]) => m.key),['back','forward','f11','f3','z','v','t']);
  wc.emit('before-mouse-event',{},{type:'mouseUp'}); wc.emit('before-mouse-event',{},{type:'mouseDown'});
  assert.equal(sent.at(-1)[0],'page:mousedown');
  wc.emit('zoom-changed',{},'in'); wc.emit('zoom-changed',{},'out');
  wc.emit('unresponsive'); wc.emit('responsive'); wc.emit('audio-state-changed',{audible:1});
  assert.deepEqual(sent.slice(-5).map(x => x[0]),['shortcut','shortcut','tab:responsive','tab:responsive','tab:audio']);
  assert.deepEqual(sent.slice(-5).map(x => x[1].key ?? x[1].ok ?? x[1].audible),['zoomin','zoomout',false,true,true]);
});

test('Pop-ups open only after a recent click, honor per-site rules and become tabs or real windows', async () => {
  const {guest, windows:[w], policy} = await browser();
  const wc = guest();
  const sent = [];
  w.webContents.send = (...a) => sent.push(a);
  const open = (url, extra) => wc.open({url, disposition:'foreground-tab', features:'', ...extra});
  assert.equal(open('file:///etc/passwd').action,'deny');
  assert.equal(open('https://a.test').action,'deny');
  assert.equal(sent.at(-1)[0],'popup:blocked');
  policy.ruleForContents = () => 'allow';
  assert.equal(open('https://a.test/x',{features:'width=300'}).action,'allow');
  assert.equal(open('about:blank').action,'allow');
  policy.ruleForContents = () => 'block';
  wc.emit('before-mouse-event',{},{type:'mouseDown'});
  assert.equal(open('https://a.test/y').action,'deny');
  assert.equal(sent.at(-1)[0],'tab:open');
  assert.equal(open('https://a.test/z',{disposition:'new-window'}).action,'deny');
  assert.equal(sent.at(-1)[0],'popup:blocked');
  policy.ruleForContents = () => null;
  assert.equal(open('https://a.test/ok',{disposition:'new-window'}).action,'allow');
  const popup = Object.assign(new EventEmitter(),{closed:false,setMenu(){},isDestroyed:() => false,close() { this.closed = true; },
    webContents:{setWindowOpenHandler(fn) { this.open = fn; }}});
  wc.emit('did-create-window',popup);
  assert.equal(popup.webContents.open({url:'https://child.test'}).action,'deny');
  assert.equal(popup.webContents.open({url:'ftp://child.test'}).action,'deny');
  wc.emit('destroyed');
  assert.equal(popup.closed,true);
  popup.emit('closed');
});

test('Callbacks given to feature modules resolve windows, profiles and sessions for the caller', async () => {
  const {reg, windows, guest, session, call, asked} = await browser();
  const [w] = windows;
  const wc = guest();
  assert.equal(reg.policy.win(), w);
  assert.equal(reg.policy.winFor(wc), w);
  assert.equal(reg.policy.winFor(null), w);
  assert.equal(reg.policy.uaHints(), null);
  assert.equal(reg.policy.isPrivate('persist:kona'), false);
  assert.equal(reg.policy.parentOf('kona-private-unknown'), 'persist:kona');
  await call('win:new-private');
  const priv = windows[1], part = priv.query.private;
  w.focus();
  assert.equal(reg.policy.isPrivate(part), true);
  assert.equal(reg.policy.parentOf(part), 'persist:kona');
  for (const key of ['passwords', 'autofill', 'downloads']) assert.ok(reg[key]);
  assert.equal(reg.passwords.partitionFor(wc), 'persist:kona');
  assert.equal(reg.autofill.partitionFor(null), null);
  assert.equal(reg.passwords.win(), w);
  reg.autofill.broadcast('x', 1);
  assert.deepEqual(w.sent.at(-1), ['x', 1]);
  assert.deepEqual(reg.downloads.windowsFor('persist:kona'), [w, priv]);
  assert.deepEqual(reg.downloads.windowsFor(part), [priv]);
  assert.equal(reg.downloads.sessionFor(wc), session.fromPartition('persist:kona'));
  assert.equal(reg.session.windowOf(w.webContents), w);
  assert.equal(reg.session.windowOf({}), null);
  assert.equal(reg.session.isPrimary(w), true);
  assert.equal(reg.session.partitionOf(w), 'persist:kona');
  assert.equal(reg.media.winFor(wc), w);
  assert.equal(reg.share.winFor(wc), w);
  assert.equal(reg.extensions.win(), w);
  assert.equal(reg.extensions.winFor(wc), w);
  assert.equal(reg.extensions.winOfPartition('persist:kona'), w);
  assert.equal(reg.extensions.winOfPartition('persist:none'), null);
  assert.equal(reg.ctxMenu.win(), w);
  reg.ctxMenu.askNextDownload('https://f.test/a');
  assert.deepEqual(asked, ['https://f.test/a']);
  assert.equal(reg.importer.sessionFor(wc), session.fromPartition('persist:kona'));
  assert.match(reg.importer.extensionsPathFor(wc), /Extensions$/);
  const created = reg.session.createWindow({partition: 'persist:kona-other'});
  assert.equal(windows.length, 3);
});

test('Installed apps open in their own window, reuse it and send outside links to the browser window', async () => {
  const {reg, windows, call} = await browser();
  const rec = {id: '0123456789ab', partition: 'persist:kona', startUrl: 'https://app.test/', name: 'App'};
  await reg.apps.openAppWindow(rec);
  assert.equal(windows.length, 2);
  const appWin = windows[1];
  assert.deepEqual(reg.apps.appWindows(rec.id), [appWin]);
  assert.deepEqual(reg.apps.appWindows('other'), []);
  reg.apps.broadcast('apps:changed', []);
  assert.equal(appWin.sent.at(-1)[0], 'apps:changed');
  await reg.apps.openAppWindow(rec, 'https://app.test/deep');
  assert.equal(windows.length, 2);
  assert.deepEqual(appWin.sent.at(-1), ['app:navigate', 'https://app.test/deep']);
  appWin.isMinimized = () => true;
  await reg.apps.openAppWindow(rec, 'https://app.test/');
  assert.equal(appWin.restored, true);
  const browserWin = windows[0];
  browserWin.webContents.emit('dom-ready');
  reg.apps.openInBrowser('https://out.test/');
  assert.deepEqual(browserWin.sent.at(-1), ['tab:external', 'https://out.test/']);
  reg.apps.openInBrowser('ftp://nope');
  assert.notDeepEqual(browserWin.sent.at(-1), ['tab:external', 'ftp://nope']);
  reg.apps.openInBrowser('kona://settings');
  assert.deepEqual(browserWin.sent.at(-1), ['tab:external', 'kona://settings']);
  await call('win:close');
});

test('Windows default-browser status combines the registration, the user choice and the https handler', async () => {
  const process = {platform:'win32',env:{},argv:['kona'],versions:{},execPath:'kona.exe'};
  const reg = {
    all: key => (key.includes('RegisteredApplications') ? '    Kona    REG_SZ    Software\\Kona\\Capabilities\r\n'
      : key.endsWith('UserChoiceLatest\\ProgId') ? '    ProgId    REG_SZ    KonaHTML\r\n' : null),
    none: () => null,
    legacy: key => (key.endsWith('\\UserChoice') ? '    ProgId    REG_SZ    ChromeHTML\r\n' : null),
  };
  const full = await browser({process, reg:reg.all});
  assert.deepEqual(await full.call('default:status'),{registered:true,isDefault:true,progId:'KonaHTML',handler:'Other'});
  const absent = await browser({process, reg:reg.none, handler:'Kona'});
  const status = await absent.call('default:status');
  assert.deepEqual([status.registered,status.isDefault,status.progId],[false,true,null]);
  const legacy = await browser({process, reg:reg.legacy});
  assert.deepEqual([(await legacy.call('default:status')).progId,(await legacy.call('default:status')).isDefault],['ChromeHTML',false]);
  assert.deepEqual(await (await browser()).call('default:status'),{registered:false,isDefault:false});
});

test('Environment overrides and a second profile shape the window query and taskbar identity', async () => {
  const env = {KONA_THEME:'dark',KONA_WALLPAPER:'sunrise',KONA_USER_DATA:'x'};
  const {windows:[w],call,app} = await browser({process:{env,platform:'win32',argv:['kona'],versions:{},execPath:'kona.exe'}});
  assert.deepEqual(app.tasks.map((t) => [t.program,t.arguments,t.title]),[['kona.exe','--new-window','New window']]);
  assert.equal(w.query.theme,'dark');
  assert.equal(w.query.wallpaper,'sunrise');
  assert.equal(w.query.nowelcome,'1');
  await call('win:new');
  await call('profile:use','persist:kona-work',{name:'Work',badge:'data:image/png;base64,AAAA'});
  assert.deepEqual(w.sent.filter(([c]) => c === 'win:identity').at(-1),['win:identity',{profile:'Work'}]);
  assert.equal(w.overlay[1],'Work');
  assert.equal(w.overlay[0].url,'data:image/png;base64,AAAA');
});

test('A test profile in the temp folder sweeps the stale kona-* profiles beside it, and nothing else', async () => {
  const fs = memoryFiles(), removed = [];
  fs.promises = {
    readdir: async () => ['kona-old', 'kona-new', 'kona-me', 'other-old', 'kona-locked'],
    stat: async (p) => ({mtimeMs: p.endsWith('new') ? Date.now() : 0}),
    rm: async (p) => { if (p.endsWith('locked')) throw new Error('EBUSY'); removed.push(p.split(/[\\/]/).pop()); },
  };
  await browser({fs, process:{env:{KONA_USER_DATA:'temp/kona-me'}}});
  await new Promise(setImmediate);
  assert.deepEqual(removed, ['kona-old']);
  removed.length = 0;
  await browser({fs, process:{env:{KONA_USER_DATA:'elsewhere/kona-me'}}});
  await new Promise(setImmediate);
  assert.deepEqual(removed, []);
});

test('Closing the primary window hands the session to the next window of the same profile', async () => {
  const {windows,call} = await browser();
  await call('win:new');
  const [first,second] = windows;
  first.close();
  assert.equal(second.sent.some(([c]) => c === 'win:promote'),true);
  assert.equal(first.sent.some(([c]) => c === 'win:promote'),false);
  second.close();
  assert.equal(second.closed,true);
});

test('A private window has its own session, never takes over the saved one, and wipes its data on closing', async () => {
  const {windows,call,session,reg} = await browser();
  assert.equal(await call('win:new-private'),true);
  const [first,priv] = windows;
  const part = priv.query.private;
  // a private download tried again uses the window's own session; a window that isn't private has none to give
  assert.equal(reg.downloads.sessionFor(priv.webContents,true),session.fromPartition(part));
  assert.equal(reg.downloads.sessionFor(priv.webContents),session.fromPartition('persist:kona'));
  assert.equal(reg.downloads.sessionFor(first.webContents,true),null);
  assert.deepEqual([reg.privateIcons(part),reg.privateIcons('persist:kona')],[true,false]);
  assert.match(part,/^kona-private-[a-f0-9]{12}$/);
  assert.equal(priv.query.role,'secondary');
  assert.equal(first.query.private,undefined);
  first.close();
  assert.equal(priv.sent.some(([c]) => c === 'win:promote'),false);
  await call('win:new-private'); // with no normal window left, another private one isn't the primary either
  assert.equal(windows[2].query.role,'secondary');
  await call('win:new');
  assert.equal(windows[3].query.role,undefined);
  assert.equal(windows[3].query.private,undefined);
  assert.ok(!session.fromPartition(part).cleared);
  priv.close();
  await new Promise(setImmediate);
  assert.ok(session.fromPartition(part).cleared && session.fromPartition(part).evicted);
  assert.equal(reg.privateIcons(part),false);
  assert.deepEqual([reg.dropped,reg.iconsGone],[part,part]); // its downloads stop and its icons are forgotten
  assert.ok(!session.fromPartition('persist:kona').cleared);
});

test('Links from outside and picking a profile go to a normal window, never to a private one', async () => {
  const {windows,call,app} = await browser({setTimeout:(fn,ms) => { if (ms === 400) fn(); }});
  const external = (w) => w.sent.filter(([c]) => c === 'tab:external').map(([,u]) => u);
  await call('win:new-private');
  const [first,priv] = windows;
  first.webContents.emit('dom-ready');
  app.emit('second-instance',{},['kona','--','https://one.test']);
  assert.deepEqual([external(first),external(priv)],[['https://one.test'],[]]);
  priv.focus();
  let raised = 0;
  first.on('focus',() => { raised++; });
  assert.equal(await call('profile:open-window','persist:kona'),'focused');
  priv.focus();
  app.emit('second-instance',{},['kona','--gone-app']); // shortcut of an app already uninstalled
  assert.equal(raised,2);
  assert.equal(windows.length,2);
  // only the private one is left: a normal window opens and gets the link
  first.close(); priv.focus();
  app.emit('second-instance',{},['kona','--','https://two.test']);
  app.emit('second-instance',{},['kona','--','https://three.test']); // while that window is still loading: it waits too
  assert.equal(windows.length,3);
  assert.deepEqual(external(windows[2]),[]);
  priv.webContents.emit('dom-ready');
  windows[2].webContents.emit('dom-ready');
  assert.deepEqual([external(windows[2]),external(priv)],[['https://two.test','https://three.test'],[]]);
  // its UI crashed: a link that arrives meanwhile waits for the reload
  windows[2].webContents.reload = noop;
  windows[2].webContents.emit('render-process-gone',{},{reason:'crashed'});
  app.emit('second-instance',{},['kona','--','https://four.test']);
  assert.equal(external(windows[2]).length,2);
  windows[2].webContents.emit('dom-ready');
  assert.equal(external(windows[2]).at(-1),'https://four.test');
  assert.equal(windows[2].query.private,undefined);
});

test('A window shown before it was ready tells its UI only once per load', async () => {
  const {windows:[w]} = await browser();
  const told = () => w.sent.filter(([c]) => c === 'win:shown').length;
  w.show(); // a link brought it to the front while it was loading
  w.webContents.emit('dom-ready');
  w.emit('ready-to-show');
  assert.equal(told(),1);
  w.webContents.emit('dom-ready'); // reloaded
  assert.equal(told(),2);
});
