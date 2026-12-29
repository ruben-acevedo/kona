'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { load, memoryFiles, mockIpc } = require('./helpers');

test('Print preview validates page ranges, limits copies and cleans up the temporary PDF', async () => {
  const ipc = mockIpc(), fs = memoryFiles(), options = [];
  fs.rm = (file, _opts, done) => { fs.rmSync(file); done(); };
  const wc = {id:8,isDestroyed:()=>false,getType:()=>'webview',getTitle:()=>'Sample',getURL:()=>'https://print.test',
    printToPDF:async () => Buffer.from('/Type /Pages /Type /Page /Type /Page'),
    print:(opts, done) => { options.push(opts); done(true); },
    getPrintersAsync:async () => [{name:'Laser',isDefault:true}],
  };
  const electron = {webContents:{fromId:id => id === 8 ? wc : null}, app:{getPath:()=>'tmp',on(){},whenReady:()=>Promise.resolve()},
    session:{fromPartition:()=>({webRequest:{onBeforeRequest(){}}})},BrowserWindow:{fromWebContents:()=>null},
    dialog:{showSaveDialog:async () => ({canceled:true})}};
  load('main/features/print.js',{electron,fs,'../ipc':ipc},{process:{env:{}}}).register();
  const call = (name, ...args) => ipc.call('print:'+name, {}, 8, ...args);
  assert.deepEqual(await call('printers'),[{name:'Laser',displayName:'Laser',isDefault:true}]);
  assert.deepEqual(await call('preview',{pages:'3-'}),{error:'pages',total:2});
  assert.equal((await call('preview',{pages:'1-2'})).pages,2);
  assert.equal(fs.files.size,1);
  assert.deepEqual(await call('run','Laser',{copies:105,pages:'2-'}),{ok:true,reason:''});
  assert.equal(options[0].copies,99);
  assert.deepEqual(options[0].pageRanges,[{from:1,to:1}]);
  assert.equal((await call('pdf',{})).reason,'canceled');
  call('done');
  assert.equal(fs.files.size,0);
});

test('App manifest resolves relative URLs and uninstall removes only its profile record', async () => {
  const fs = memoryFiles(), ipc = mockIpc(), opened = [];
  const img = {getSize:()=>({width:64,height:64}),resize(){return this;},toPNG:()=>Buffer.from('icon'),isEmpty:()=>false,toDataURL:()=>'data:image/png;base64,YQ=='};
  const wc = {getType:()=>'webview',getURL:()=>'https://app.test/work/',
    executeJavaScript:async () => ({url:'https://app.test/work/',manifest:'https://app.test/manifest.json',icons:[]}),
    session:{fetch:async () => ({ok:true,json:async()=>({name:'Notebook',start_url:'work/start',scope:'work/'})})}};
  const electron = {app:{getPath:()=>'fixture'},nativeImage:{createFromPath:()=>img,createFromDataURL:()=>img},webContents:{fromId:()=>wc}};
  const apps = load('main/features/apps.js',{fs,electron,'../ipc':ipc},{process:{platform:'linux',env:{}}});
  apps.register({openAppWindow:(a,u)=>opened.push(u),appWindows:()=>[],broadcast(){}});
  const call = (key,...args)=>ipc.call('app:'+key,{},...args);
  const info = await call('inspect',1);
  assert.equal(info.scope,'https://app.test/work/');
  assert.equal(info.startUrl,'https://app.test/work/start');
  const req = {...info,partition:'persist:kona-work',icon:img.toDataURL(),open:false};
  const a = await call('install',req);
  assert.equal(a.name,'Notebook');
  assert.equal((await call('check',1,req.partition)).installed,a.id);
  assert.equal((await call('check',1,'persist:kona-home')).installed,null);
  call('open',a.id,'https://outside.test');
  assert.deepEqual(opened,[info.startUrl]);
  apps.forgetProfile(req.partition);
  assert.deepEqual(call('list'),[]);
});

test('Media controls route actions to the playing tab and remove it on navigation', () => {
  const ipc = mockIpc(), ipcMain = new EventEmitter(), messages = [];
  const wc = Object.assign(new EventEmitter(),{id:3,getURL:()=>'https://video.test',getTitle:()=>'Sample',
    isDestroyed:()=>false,send:(...args)=>messages.push(args),session:{isPersistent:()=>false}});
  const media = load('main/features/media.js',{electron:{ipcMain,webContents:{fromId:()=>wc}},'../ipc':ipc},
    {setInterval:()=>({}), setTimeout:()=>0});
  media.registerMedia({broadcast(){},winFor:()=>null});
  media.watchMedia(wc);
  wc.emit('media-started-playing');
  ipcMain.emit('media:state',{sender:wc},{title:'Song',artwork:'file:///bad',actions:['play',42]});
  ipc.call('media:control',{},3,'toggle');
  const [state] = ipc.call('media:list',{});
  assert.deepEqual([state.title,state.artwork,state.actions,state.priv],['Song','',['play'],true]);
  assert.deepEqual(messages.at(-1),['media:action','pause']);
  wc.emit('media-paused');
  wc.emit('did-start-navigation',{isMainFrame:true});
  assert.deepEqual(ipc.call('media:list',{}),[]);
});

test('Screen sharing hands over only the selected source and stops its capture', async () => {
  const ipc = mockIpc(), messages = [], replies = [];
  let request;
  const on = {};
  const wc = {id:5,isDestroyed:()=>false,send:(...a)=>messages.push(a),once:(ev,fn)=>{on[ev]=fn;}};
  const screen = {id:'screen:1',name:'Main',thumbnail:{isEmpty:()=>true}};
  const share = load('main/features/screen-share.js',{electron:{desktopCapturer:{getSources:async()=>[screen]},
    webContents:{fromFrame:()=>wc,fromId:()=>wc}},'../ipc':ipc});
  share.registerShare({winFor:()=>({webContents:wc}),broadcast:(...a)=>messages.push(a)});
  share.installShare({setDisplayMediaRequestHandler:fn=>{request=fn;}});
  const start = () => request({frame:{url:'https://meet.test'},videoRequested:true},r=>replies.push(r));
  await start();
  ipc.call('share:choice',{},1,{source:'missing'});
  await start();
  ipc.call('share:choice',{},2,{source:screen.id,audio:true});
  assert.deepEqual(replies,[null,{video:screen,audio:'loopback'}]);
  ipc.call('share:stop',{},2);
  assert.deepEqual(messages.slice(-2),[['share:stop'],['share:ended',{id:2}]]);
  await start(); ipc.call('share:choice',{},3,{source:screen.id});
  on.destroyed(); // closing the page ends the share
  assert.deepEqual(messages.at(-1),['share:ended',{id:3}]);
});

test('Reader loads its scripts once in the isolated world and ignores unsupported speech commands', async () => {
  const ipc = mockIpc(), code = [];
  let ready = false;
  const wc = Object.assign(new EventEmitter(),{id:9,isDestroyed:()=>false,getType:()=>'webview',
    executeJavaScriptInIsolatedWorld:async (world,[script]) => {
      assert.equal(world,1999); code.push(script.code);
      if (script.code.startsWith('typeof')) return ready;
      ready = true; return true;
    }});
  const reader = load('main/features/reader.js',{fs:{readFileSync:()=>'fixture'},electron:{webContents:{fromId:()=>wc}},
    '../ipc':ipc,'../paths':require('../../main/paths'),'../i18n':{tl:s=>s}});
  reader.registerReader();
  await ipc.call('reader:open',{},9,{theme:'night'});
  await ipc.call('reader:close',{},9);
  assert.equal(await ipc.call('reader:speech',{},9,'unknown'),null);
  assert.equal(code.filter(c => c.includes('fixture')).length,1);
  assert.equal(code.at(-1),'__konaReader.close()');
});

test('Context menu brings the point into the page, truncates selection and suggestions and rounds image coordinates', async () => {
  const ipc = mockIpc(), sent = [], keys = [], copied = [], pageJs = [];
  const wc = Object.assign(new EventEmitter(),{id:4,getType:()=>'webview',getZoomFactor:()=>1,executeJavaScript:async c=>pageJs.push(c),
    hostWebContents:{executeJavaScript:async()=>[0,52],send:(key,p)=>{keys.push(key);sent.push(p);}},copyImageAt:(...a)=>copied.push(a)});
  const menu = load('main/features/context-menu.js',{electron:{webContents:{fromId:()=>wc}},'../ipc':ipc,'../i18n':{tl:s=>s},'./extensions':{contextItems:()=>[]},'./font-info':{},'./page-font':{},'./color-info':{},'./image-info':{},'./image-save':{},'./style-guide':{},'./screenshot':{}});
  menu.registerContextMenu({});
  menu.watchPage(wc);
  wc.emit('context-menu',{}, {x:30,y:100,selectionText:'x'+' \n'.repeat(3e4)+'x'.repeat(21000),dictionarySuggestions:Array(8).fill('word')});
  await new Promise(r=>setImmediate(r));
  assert.deepEqual([sent[0].params.x,sent[0].params.y],[30,48]); // Chromium's window point, minus where the page sits
  assert.equal(pageJs.length,0); // only a video or audio is kept
  wc.emit('context-menu',{}, {x:30,y:100,mediaType:'video'});
  await new Promise(r=>setImmediate(r));
  for (const type of ['mouseMove','mouseWheel','mouseWheel']) wc.emit('input-event',{}, {type});
  assert.deepEqual(keys,['ctx:page','ctx:page','ctx:scroll']); // a scroll closes the open menu, once
  assert.match(pageJs[0],/kona\.ctxMedia[\s\S]*\)\(30, 48\)/);
  assert.equal(sent[0].params.selectionText,'x \n\n'+'x'.repeat(19996));
  assert.equal(sent[0].params.dictionarySuggestions.length,5);
  await ipc.call('ctx:do',{},4,'copyImage',{x:1.6,y:3.2});
  assert.deepEqual(copied,[[2,3]]);
  assert.equal(await ipc.call('ctx:do',{},4,'unsupported'),false);
});

test('Extension managers are reused per partition and menu callbacks are consumed once', () => {
  const ipc = mockIpc(), preloads = [], clicked = [];
  class Manager {
    constructor(opts) { this.opts=opts; opts.session.manager=this; }
    static fromSession(s) { return s.manager; }
    getContextMenuItems() { return [{visible:false},{type:'separator'},{label:'Parent',submenu:[{label:'Child',click:()=>clicked.push(1)}]}]; }
  }
  const wc={id:3,session:{registerPreloadScript:p=>preloads.push(p.type)}};
  const ext=load('main/features/extensions.js',{electron:{webContents:{fromId:()=>wc}},'../ipc':ipc,
    '../paths':require('../../main/paths'),'electron-chrome-extensions':{ElectronChromeExtensions:Manager}});
  ext.registerExtensions({winFor:()=>null});
  const manager=ext.attach(wc.session,'work');
  assert.equal(ext.attach(wc.session,'work'),manager);
  assert.deepEqual(preloads,['frame','service-worker']);
  const items=ext.contextItems(wc,{});
  assert.equal(items.length,2);
  for (let i=0;i<2;i++) ipc.call('ext:menu-click',{},items[1].submenu[0].id);
  assert.deepEqual(clicked,[1]);
});

test('Extension tabs are created by the UI, selected only on request and tracked per window', async () => {
  const ipc = mockIpc(), sent = [], added = [];
  class Manager {
    constructor(opts) { this.opts = opts; opts.session.manager = this; }
    static fromSession(s) { return s.manager; }
    addTab(...a) { added.push(a); this.opts.selectTab(host); }
    selectTab(wc) { added.push(['select', wc.id]); }
  }
  const host = {id:1, isDestroyed:()=>false, hostWebContents:{send:(...a)=>sent.push(a)}};
  const win = {webContents:{send:(...a)=>sent.push(a)}};
  const wc = {id:3, session:{registerPreloadScript(){}}, isDestroyed:()=>false, hostWebContents:win.webContents};
  const ext = load('main/features/extensions.js',{electron:{webContents:{fromId:id=>id===3?wc:null}},'../ipc':ipc,
    '../paths':require('../../main/paths'),'electron-chrome-extensions':{ElectronChromeExtensions:Manager}});
  ext.registerExtensions({win:()=>win, winFor:()=>win, winOfPartition:()=>null});
  const m = ext.attach(wc.session,'p');
  const created = m.opts.createTab({url:'https://x.test', active:false});
  assert.deepEqual(sent[0],['ext:tab-create',{id:1,url:'https://x.test',active:false}]);
  ipc.call('ext:tab-created',{},1,3);
  assert.deepEqual(await created,[wc,win]);
  const opened = m.opts.createWindow({url:['https://y.test']});
  ipc.call('ext:tab-created',{},2,3);
  assert.equal(await opened, win);
  const missing = m.opts.createTab({});
  ipc.call('ext:tab-created',{},3,99);
  await assert.rejects(missing,/tab not found/);
  ext.trackTab(wc);
  assert.equal(added.length,1);
  assert.equal(sent.at(-1)[0],'ext:tab-create');
  m.opts.selectTab(host); m.opts.removeTab(host);
  assert.deepEqual(sent.slice(-2).map(x=>x[0]),['ext:tab-select','ext:tab-remove']);
  assert.equal(ipc.call('ext:tab-selected',{},3),true);
  assert.deepEqual(added.at(-1),['select',3]);
});

test('Updater checks on schedule and on request, reports its state, logs errors and installs only when requested', async () => {
  const timers=[], notices=[], actions=[], logged=[], ipc=mockIpc();
  let fail=null, newer=null;
  const autoUpdater=Object.assign(new EventEmitter(),{
    checkForUpdates:async()=>{ actions.push('check'); if (fail) throw fail; if (newer) autoUpdater.emit('update-available',{version:newer}); },
    quitAndInstall:(...a)=>actions.push(a),
  });
  const fs={statSync:()=>({size:10}),rmSync:()=>logged.push('rm'),appendFileSync:(_f,line)=>logged.push(line)};
  const updater=load('main/updater.js',{fs,path:require('path'),electron:{app:{isPackaged:true,getPath:()=>'/profile'}},'electron-updater':{autoUpdater},'./ipc':ipc},
    {process:{env:{}},setTimeout:(fn,ms)=>timers.push([fn,ms]),setInterval:(fn,ms)=>timers.push([fn,ms])});
  updater.startUpdater(()=>({webContents:{send:(...a)=>notices.push(a)}}));
  assert.deepEqual(timers.map(x=>x[1]),[15000,14400000]);
  assert.deepEqual(await ipc.call('update:check',{},{}),{status:'idle'}); // just the state: no check
  assert.deepEqual(actions,[]);
  assert.deepEqual(await ipc.call('update:check',{},{check:true}),{status:'latest'});
  fail=new Error('net::ERR_INTERNET_DISCONNECTED\nstack');
  assert.deepEqual(await ipc.call('update:check',{},{check:true}),{status:'error',error:'net::ERR_INTERNET_DISCONNECTED'});
  assert.match(logged.at(-1),/error: .*ERR_INTERNET_DISCONNECTED/);
  fail=null; newer='2.0';
  await timers[0][0]();
  assert.deepEqual(await ipc.call('update:check',{},{check:true}),{status:'downloading',version:'2.0'});
  assert.equal(actions.filter(a=>a==='check').length,3); // no second check while it downloads
  autoUpdater.emit('update-downloaded',{version:'2.0'});
  assert.deepEqual(notices,[['update:ready',{version:'2.0'}]]);
  assert.deepEqual(await ipc.call('update:check',{},{}),{status:'ready',version:'2.0'});
  ipc.call('update:install',{});
  assert.deepEqual(actions.at(-1),[true,true]);
});

test('Updater reports "dev" outside the installed app', async () => {
  const ipc=mockIpc();
  const updater=load('main/updater.js',{fs:{},path:require('path'),electron:{app:{isPackaged:false}},'./ipc':ipc},{process:{env:{}}});
  updater.startUpdater(()=>null);
  assert.deepEqual(await ipc.call('update:check',{},{check:true}),{status:'dev'});
});

test('UI IPC accepts the main interface frame and ignores a webview, a missing frame and a child frame', () => {
  const {pathToFileURL}=require('node:url');
  const paths=require('../../main/paths'), ipc=mockIpc();
  const guard=load('main/ipc.js',{electron:{ipcMain:{on:ipc.onUi,handle:ipc.handleUi}},'./paths':paths});
  const frame={url:pathToFileURL(paths.renderer('index.html')).href+'?profile=test#top'};
  guard.handleUi('read',(_e,value)=>value);
  const sender={getType:()=>'window',mainFrame:frame};
  assert.equal(ipc.call('read',{sender,senderFrame:frame},42),42);
  for (const event of [{sender,senderFrame:null},{sender,senderFrame:{...frame}},{sender:{...sender,getType:()=>'webview'},senderFrame:frame}]) {
    assert.equal(ipc.call('read',event,42),null);
  }
});

test('Extension command shim mirrors Chrome APIs and supplies both callback and promise forms', async () => {
  const chrome={tabs:{}}, browser={};
  const bridge={executeInMainWorld:({func})=>func()};
  load('preload/extension-shims.js',{electron:{contextBridge:bridge}},{globalThis:{chrome,browser},process:{type:'service-worker'}});
  assert.equal(browser.tabs,chrome.tabs);
  assert.deepEqual(await browser.commands.getAll(),[]);
  const result=await new Promise(resolve=>browser.commands.getAll(resolve));
  assert.deepEqual(result,[]);
  assert.equal(browser.commands.onCommand.hasListeners(),false);
});

test('Reader watcher reports article availability, non-web pages and the Esc exit', async () => {
  const sent = [];
  let url = 'about:blank', state = { available: true, active: false };
  const wc = Object.assign(new EventEmitter(),{id:9,isDestroyed:()=>false,getType:()=>'webview',getURL:()=>url,
    hostWebContents:{send:(...a)=>sent.push(a)},
    executeJavaScriptInIsolatedWorld:async (_w,[s]) => s.code.startsWith('typeof') ? true : state});
  const reader = load('main/features/reader.js',{fs:{readFileSync:()=>'x'},electron:{webContents:{fromId:()=>wc}},
    '../ipc':mockIpc(),'../paths':require('../../main/paths'),'../i18n':{tl:s=>s}},{setTimeout:fn=>fn()});
  reader.watchReader(wc);
  wc.emit('did-stop-loading');
  assert.deepEqual(sent.pop(),['reader:state',{id:9,available:false,active:false}]);
  url = 'https://news.test/a';
  wc.emit('did-stop-loading');
  await new Promise(r => setImmediate(r));
  assert.deepEqual(sent.pop(),['reader:state',{id:9,available:true,active:false,host:'news.test'}]);
  state = null;
  wc.emit('did-navigate-in-page',{},url,true);
  wc.emit('did-navigate-in-page',{},url,false);
  await new Promise(r => setImmediate(r));
  assert.equal(sent.pop()[1].available,false);
  wc.emit('console-message',{message:'__kona_reader_closed__'});
  assert.deepEqual(sent.pop(),['reader:state',{id:9,available:true,active:false}]);
  wc.emit('console-message',{message:'other'});
  assert.equal(sent.length,0);
});

test('Screen sharing refuses without a window or video, shares a tab, filters Kona windows and survives reply errors', async () => {
  const ipc = mockIpc(), messages = [], replies = [];
  let request, host = {webContents:{send:(...a)=>messages.push(a)}};
  const tab = {id:6,isDestroyed:()=>false,getType:()=>'webview',mainFrame:{frame:'main'}};
  const captured = [
    {id:'screen:1',name:'Display',thumbnail:{isEmpty:()=>false,toDataURL:()=>'data:thumb'},appIcon:null},
    {id:'window:2',name:'Notes — Kona',thumbnail:{isEmpty:()=>true}},
    {id:'window:3',name:'Editor',thumbnail:{isEmpty:()=>true},appIcon:{isEmpty:()=>false,toDataURL:()=>'data:icon'}},
  ];
  let sources = captured;
  const share = load('main/features/screen-share.js',{electron:{desktopCapturer:{getSources:async()=>{ if (!sources) throw new Error('none'); return sources; }},
    webContents:{fromFrame:f=>f?.bad?(()=>{throw new Error('closed');})():{id:5,isDestroyed:()=>false,send:(...a)=>messages.push(['wc',...a])},fromId:id=>id===6?tab:id===5?{id:5,isDestroyed:()=>false,send:(...a)=>messages.push(['wc',...a]),once(){}}:null}},'../ipc':ipc});
  share.registerShare({winFor:()=>host,broadcast:(...a)=>messages.push(a)});
  share.installShare({setDisplayMediaRequestHandler:fn=>{request=fn;}});
  const ask = (req,cb) => request({frame:{url:'https://meet.test/x'},videoRequested:true,...req},cb||(r=>replies.push(r)));
  await ask({videoRequested:false});
  host = null; await ask({}); host = {webContents:{send:(...a)=>messages.push(a)}};
  assert.deepEqual(replies,[null,null]);
  await ask({frame:{bad:true,url:'not a url'},securityOrigin:''});
  const sourcesMessage = messages.find(m=>m[0]==='share:sources')[1];
  assert.deepEqual(sourcesMessage.sources.map(s=>[s.id,s.type,s.thumb,s.icon]),[['screen:1','screen','data:thumb',null],['window:3','window',null,'data:icon']]);
  ipc.call('share:choice',{},1,null);
  await ask({audioRequested:true});
  ipc.call('share:choice',{},2,{tab:6,audio:true});
  assert.deepEqual(replies.at(-1),{video:tab.mainFrame,audio:'loopback'});
  assert.deepEqual(messages.filter(m=>m[0]==='share:started').at(-1)[1],{id:2,origin:'https://meet.test',wcId:5,what:'tab'});
  await ask({}); ipc.call('share:choice',{},3,{tab:99});
  assert.equal(replies.at(-1),null);
  sources = null; await ask({}); ipc.call('share:choice',{},4,{source:'screen:1'});
  assert.equal(replies.at(-1),null);
  sources = captured; await ask({}); ipc.call('share:choice',{},5,{source:'window:3'});
  assert.equal(messages.filter(m=>m[0]==='share:started').at(-1)[1].what,'window');
  ipc.call('share:choice',{},999,{});
  ipc.call('share:stop',{},5); ipc.call('share:stop',{},123);
  assert.ok(messages.some(m=>m[0]==='wc'&&m[1]==='share:stop'));
  share.shareEndedFrom(5);
  let calls = 0;
  await ask({},()=>{ calls++; throw new Error('answered'); });
  ipc.call('share:choice',{},6,{source:'screen:1'});
  assert.equal(calls,2);
});

test('Context menu runs every page action, ignores bad data and edits the UI fields', async () => {
  const ipc = mockIpc(), calls = [], saves = [];
  const wc = {id:4,getType:()=>'webview',getTitle:()=>'a/b: "c"',getZoomFactor:()=>2,isDevToolsOpened:()=>true,devToolsWebContents:{focus:()=>calls.push('devfocus')},
    session:{addWordToSpellCheckerDictionary:w=>calls.push('learn:'+w)},executeJavaScript:async code=>{calls.push(code);throw new Error('page gone');},
    savePage:async(f,t)=>{saves.push([f,t]);},downloadURL:u=>calls.push('dl:'+u),inspectElement:(...a)=>calls.push('inspect:'+a),print:(o,cb)=>{calls.push('print');cb();},
    pasteAndMatchStyle:()=>calls.push('plain'),replaceMisspelling:w=>calls.push('fix:'+w)};
  for (const k of ['undo','redo','cut','copy','paste','selectAll']) wc[k] = () => calls.push(k);
  let answer = {canceled:false,filePath:'out.html'};
  const dialog = {showSaveDialog:async (_w,o)=>{calls.push('title:'+o.defaultPath);return answer;}};
  const menu = load('main/features/context-menu.js',{electron:{webContents:{fromId:id=>id===4?wc:{getType:()=>'window'}},dialog,clipboard:{readText:async()=>'x'.repeat(9000),writeText:t=>calls.push('clip:'+t.length)}},
    '../ipc':ipc,'../i18n':{tl:s=>s},'./extensions':{contextItems:()=>[]},'./font-info':{},'./page-font':{},'./color-info':{},'./image-info':{},'./image-save':{},'./style-guide':{},'./screenshot':{}});
  menu.registerContextMenu({askNextDownload:u=>calls.push('ask:'+u),win:()=>null});
  const act = (a, d) => ipc.call('ctx:do',{},4,a,d);
  for (const a of ['undo','copy','selectAll','pastePlain']) await act(a);
  await act('replace',{word:'ok'}); await act('replace',{word:5}); await act('learn',{word:'kona'}); await act('learn',{});
  await act('save',{url:'https://x.test/a.png'}); await act('save',{url:'file:///etc/passwd'}); await act('save',{url:5});
  await act('print'); await act('inspect',{x:1,y:2}); await act('media',{x:10,y:20,what:'pip'});
  assert.equal(await ipc.call('ctx:do',{},9,'copy'),false);
  await act('savePage');
  answer = {canceled:true}; await act('savePage');
  answer = {canceled:false,filePath:'late.html'}; wc.savePage = async () => { throw new Error('disk'); }; await act('savePage');
  wc.getTitle = () => ''; await act('savePage');
  assert.deepEqual(saves,[['out.html','HTMLComplete']]);
  assert.ok(calls.includes('fix:ok') && !calls.includes('fix:5') && calls.includes('learn:kona') && !calls.includes('learn:undefined'));
  assert.ok(calls.includes('ask:https://x.test/a.png') && !calls.some(c => c.includes('passwd')));
  assert.ok(calls.includes('title:a b   c.html') && calls.includes('title:page.html') && calls.includes('devfocus'));
  assert.match(calls.find(c => c.includes('elementsFromPoint')),/\)\(5, 10\)/);
  assert.equal(ipc.call('ctx:ui',{sender:wc},'cut'),true);
  ipc.call('ctx:ui',{sender:wc},'pastePlain'); ipc.call('ctx:ui',{sender:wc},'nothing');
  assert.equal((await ipc.call('clipboard:read',{})).length,8192);
  ipc.call('clipboard:write',{},'y'.repeat(1100000)); ipc.call('clipboard:write',{},5);
  assert.deepEqual(calls.filter(c => c.startsWith('clip:')),['clip:1048576']);
});

/* ── "Identify font": the reading, through the page's debugger ── */
const FONTS = [{familyName:'Arial',glyphCount:14},{familyName:'YaHei',glyphCount:3}];
/** A page whose debugger answers like Chromium's; `answers` replaces an answer (a function may throw or never end). */
function fontPage(answers = {}, attached = false, frame = {parent:null,url:'https://a.com/'}, save = {}) {
  const log = [];
  const all = {'Page.getFrameTree':{frameTree:{frame:{id:'F'}}},'Page.createIsolatedWorld':{executionContextId:7},
    'Runtime.evaluate':{result:{objectId:'T'}},'DOM.requestNode':{nodeId:3},
    'Runtime.callFunctionOn':{result:{value:{weight:600,size:17.5,family:'Brand'}}},'CSS.getPlatformFontsForNode':{fonts:FONTS},...answers};
  const dbg = {isAttached:()=>attached,
    attach:()=>{ if (attached) throw new Error('already attached'); attached = true; log.push('attach'); },
    detach:()=>{ if (!attached) throw new Error('not attached'); attached = false; log.push('detach'); },
    sendCommand:async (m,p,s)=>{ if (!attached) throw new Error('detached'); log.push(s ? [m,p,s] : [m,p]); return typeof all[m]==='function' ? all[m](p,s) : all[m] || {}; }};
  const ipc = mockIpc(), wc = new EventEmitter(), font = load('main/features/font-info.js');
  Object.assign(wc,{getType:()=>'webview',getZoomFactor:()=>2,debugger:dbg,hostWebContents:{executeJavaScript:async()=>[0,0],send:()=>{}}});
  const menu = load('main/features/context-menu.js',{electron:{webContents:{fromId:()=>wc}},'../ipc':ipc,'../i18n':{tl:s=>s},
    './extensions':{contextItems:()=>[]},'./font-info':font,'./page-font':{},'./color-info':{},'./image-info':load('main/features/image-info.js',{'./font-info':font}),'./image-save':save,'./style-guide':{},'./screenshot':{}});
  menu.registerContextMenu({}); menu.watchPage(wc); wc.emit('context-menu',{},{x:10,y:20,frame,srcURL:'https://a.com/photo.png'});
  return {log,wc,connections:()=>log.filter(l=>typeof l==='string').join(' '),read:(what='font',data={})=>ipc.call('ctx:do',{sender:'ui'},4,what,{x:10,y:20,...data})};
}

test('Identify font answers the family that draws the most letters, its weight and size, and disconnects', async () => {
  const page = fontPage();
  assert.deepEqual(await page.read(),{name:'Arial',weight:600,size:17.5,google:null});
  assert.equal(page.connections(),'attach detach');
  assert.ok(page.log.find(l=>l[0]==='Runtime.evaluate')[1].expression.endsWith('(5, 10, "")')); // without the zoom
  // the files of one family count together
  const split = fontPage({'CSS.getPlatformFontsForNode':{fonts:[{familyName:'Arial',glyphCount:5},{familyName:'Noto',glyphCount:3},{familyName:'Noto',glyphCount:4}]}});
  assert.equal((await split.read()).name,'Noto');
});

test('A quote card gets the files of the page’s web font from the cache, only those with letters of the text', async () => {
  const page = fontPage({'CSS.getPlatformFontsForNode':{fonts:[{familyName:'Brand',glyphCount:5,isCustomFont:true}]},
    'Runtime.callFunctionOn':{result:{value:{weight:600,italic:true,stretch:75,size:17,family:'My Brand',asked:['Missing','My Brand']}}}}), {wc} = page, asked = [];
  const font = (fontFamily,src,unicodeRange='U+0-10FFFF',platformFontFamily='Brand',fontStretch='normal') => ({fontFamily,src,unicodeRange,platformFontFamily,fontWeight:'100 900',fontStyle:'normal',fontStretch});
  const told = [font('"My Brand"','https://cdn.test/latin','U+0-FF'),font('"My Brand"','https://cdn.test/greek','U+37?'),font('"My Brand"','https://cdn.test/gone','U+41, U+E9'),
    font('"My Brand"','blob:https://a.com/1'),font('"My Brand"','data:font/woff2;base64,AQI='),font('"My Brand"','data:font/woff2;base64,AQI=',undefined,undefined,'75%'),font('Other','https://cdn.test/other')];
  const send = wc.debugger.sendCommand;
  Object.assign(wc.debugger,{events:new EventEmitter(),on(...a){this.events.on(...a);},off(...a){this.events.off(...a);},
    sendCommand:async(m,...rest)=>{ if (m==='CSS.enable') for (const f of [...told,undefined]) wc.debugger.events.emit('message',{},'CSS.fontsUpdated',{font:f}); return send(m,...rest); }});
  wc.session = 'the session';
  const net = {request(options){ const r = new EventEmitter(), headers = {}; asked.push([options.url,options.cache,options.session,headers]); r.setHeader=(k,v)=>{headers[k]=v;}; r.abort=()=>{};
    r.end=()=>setImmediate(()=>{ if (options.url.endsWith('gone')) return r.emit('error',new Error('net::ERR_CACHE_MISS')); const res = Object.assign(new EventEmitter(),{statusCode:200}); r.emit('response',res); res.emit('data',Buffer.from('file')); res.emit('end'); }); return r; }};
  const { pageFont, covers } = load('main/features/page-font.js',{electron:{net},'./font-info':load('main/features/font-info.js')});
  const got = await pageFont(wc,{origin:'https://a.com',parent:null},5,10,'Hé');
  assert.deepEqual([got.family,got.weight,got.italic,got.stretch,got.files.map(f=>f.data.toString('latin1')+f.stretch)],['Brand',600,true,75,['filenormal','\x01\x02normal','\x01\x0275%']]);
  assert.deepEqual(asked,['latin','gone'].map(f=>['https://cdn.test/'+f,'only-if-cached','the session',{Origin:'https://a.com'}])); // never the network
  assert.equal(wc.debugger.events.listenerCount('message'),0);
  assert.deepEqual(['U+0-FF','U+4??','U+41, U+e9','U+100-1FF'].map(r=>covers(r,'é')),[true,false,true,false]);
  assert.equal(await pageFont(wc,null,5,10,'x'),null);
});

test('Identify font tells how Google Fonts spells the drawn font, whatever its case, only when it has it', async () => {
  const google = async (familyName) => (await fontPage({'CSS.getPlatformFontsForNode':{fonts:[{familyName,glyphCount:4}]}}).read()).google;
  assert.equal(await google('open SANS'),'Open Sans');
  assert.equal(await google('Verdana'),null);
  assert.equal(await google('Open Sans Something'),null);
  // the files Google serves carry their weight, and the size they were drawn for, in the name
  for (const [drawn, family] of [['Lato Black','Lato'],['Noto Sans JP Thin Medium','Noto Sans JP'],['DM Sans 9pt ExtraLight','DM Sans'],['Archivo Black','Archivo Black'],
    ['Segoe UI Light',null],['Arial Black',null],['Black',null]]) assert.equal(await google(drawn),family,drawn);
  // Archivo at weight 900 has the name of another family: the one the site asked for tells them apart
  const asked = async (familyName, ...families) => (await fontPage({'Runtime.callFunctionOn':{result:{value:{weight:900,size:16,family:families[0],asked:families}}},
    'CSS.getPlatformFontsForNode':{fonts:[{familyName,glyphCount:4}]}}).read()).google;
  for (const [page, ...names] of [['Archivo','Archivo Black','archivo'],['Archivo','Archivo Black','Inter','Archivo'],['Archivo Black','Archivo Black','Archivo Black','Archivo'],
    ['Archivo Black','Archivo Black','Brand'],['Love Light','Love Light','Love'],[null,'Arial Black','Arial']]) assert.equal(await asked(...names),page,names.join());
});

test('Identify font reads the name the site gave a font without its CSS quotes and escapes', async () => {
  const named = async (fontFamily) => (await fontPage({'CSS.getPlatformFontsForNode':{fonts:[{familyName:'',glyphCount:4}]},
    'Runtime.callFunctionOn':({functionDeclaration})=>({result:{value:new Function('getComputedStyle','document',`return (${functionDeclaration}).call({parentElement:{}})`)(
      ()=>({fontFamily,fontWeight:'400',fontSize:'16px'}),{fonts:[]})}})}).read()).name;
  assert.equal(await named(String.raw`"My \"Brand\" \\ Font", Arial`),String.raw`My "Brand" \ Font`);
  assert.equal(await named('Inter, Arial'),'Inter');
});

test('The Google Fonts list is replaced only by a whole new one', async (t) => {
  const { update } = require('../../scripts/google-fonts.js'), fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'kona-fonts-')), file = path.join(dir,'list.json');
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  fs.writeFileSync(file,'["Old"]');
  const families = (n) => Array.from({length:n},(_,i)=>({family:`Font ${i}`}));
  const reply = (body, ok = true) => async () => ({ok,status:ok ? 200 : 503,text:async()=>body});
  for (const [fetched, why] of [[async()=>{ throw new Error('fetch failed'); },/fetch failed/],[reply('',false),/503/],[reply('<html>'),/JSON/],
    [reply('{}'),/format/],[reply(JSON.stringify({familyMetadataList:families(3)})),/format/],[reply(JSON.stringify({familyMetadataList:[...families(1500),{family:7}]})),/format/]]) {
    await assert.rejects(update(file,fetched),why);
    assert.equal(fs.readFileSync(file,'utf8'),'["Old"]');
  }
  assert.equal(await update(file,reply(JSON.stringify({familyMetadataList:families(1500)}))),1500);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8'))[1],'Font 1');
});

test('Identify font uses the site’s name for a nameless font and cleans what the page controls', async () => {
  const named = (familyName, family) => fontPage({'CSS.getPlatformFontsForNode':{fonts:[{familyName,glyphCount:4}]},
    'Runtime.callFunctionOn':{result:{value:{weight:650,size:18,family}}}}).read();
  assert.equal((await named('','Brand')).name,'Brand');
  assert.equal((await named('OTS derived font','Brand')).name,'Brand'); // Chromium's stand-in for a missing name
  assert.equal((await named('.','BBC Reith Sans')).name,'BBC Reith Sans'); // what some foundries write in place of it
  assert.equal((await named('Copyright Klim Type Foundry','sohne-var')).name,'sohne-var');
  assert.equal((await named(' \u202e\u0007 ','Brand')).name,'Brand');
  assert.equal((await named('A\u202eB\n\tC','x')).name,'AB C');
  assert.equal((await named('🙂'.repeat(500),'x')).name,'🙂'.repeat(100));
  assert.equal(await named('',''),null);
});

test('Identify font fails cleanly: no text, no fonts, a page that goes away, an error, a page that never answers', async (t) => {
  const gone = () => { throw new Error('target closed'); };
  for (const answers of [{'Runtime.evaluate':{result:{subtype:'null'}}},{'CSS.getPlatformFontsForNode':{fonts:[]}},
    {'CSS.getPlatformFontsForNode':gone},{'Runtime.callFunctionOn':{exceptionDetails:{},result:{}}},{'CSS.enable':gone}]) {
    const page = fontPage(answers);
    assert.equal(await page.read(),null);
    assert.equal(page.connections(),'attach detach');
  }
  const closed = fontPage();
  Object.defineProperty(closed.wc,'debugger',{get:gone});
  assert.equal(await closed.read(),null);
  t.mock.timers.enable({apis:['setTimeout']});
  const busy = fontPage({'Runtime.evaluate':()=>new Promise(()=>{})}), answer = busy.read();
  await new Promise(r=>setImmediate(r));
  t.mock.timers.tick(3000);
  assert.equal(await answer,null);
  assert.equal(busy.connections(),'attach detach');
});

test('Identify font leaves a debugger someone else attached, and two readings take turns', async () => {
  const taken = fontPage({},true);
  assert.equal((await taken.read()).name,'Arial');
  assert.equal(taken.connections(),'');
  const page = fontPage();
  assert.deepEqual((await Promise.all([page.read(),page.read()])).map(f=>f?.name),['Arial','Arial']);
  assert.equal(page.connections(),'attach detach attach detach');
});

/** The same page with an iframe at the point, drawn turned upside down at half its size in (2,4)-(102,54). */
function iframePage(answers = {}, attached = false, frame = {parent:{parent:null},url:'https://b.com/'}) {
  const inner = (s,p) => s==='S' || p.contextId===8;
  return fontPage({'Page.createIsolatedWorld':p=>({executionContextId:p.frameId==='F' ? 7 : 8}),
    'Runtime.evaluate':(p,s)=>p.returnByValue ? {result:{value:[200,100]}} : {result:{objectId:inner(s,p) ? 'T' : 'I'}},
    'DOM.describeNode':{node:{frameId:'K'}},
    'DOM.getBoxModel':{model:{content:[102,54,2,54,2,4,102,4]}},'Target.getTargets':{targetInfos:[{targetId:'K'}]},'Target.attachToTarget':{sessionId:'S'},...answers},attached,frame);
}

test('Identify font goes into the clicked iframe, in its own process or not, with the point in its pixels', async () => {
  const last = page => page.log.filter(l=>l[0]==='Runtime.evaluate').at(-1);
  const cross = iframePage();
  assert.equal((await cross.read()).name,'Arial');
  assert.ok(last(cross)[1].expression.endsWith('(194, 88, "https://b.com/")'));
  assert.equal(last(cross)[2],'S');
  assert.equal(cross.log.find(l=>l[0]==='CSS.getPlatformFontsForNode')[2],'S');
  assert.equal(cross.connections(),'attach detach');
  const same = iframePage({'Target.getTargets':{targetInfos:[{targetId:'F'}]}});
  assert.equal((await same.read()).name,'Arial');
  assert.equal(last(same)[2],undefined);
  // written by the page: it has the page's address, Chromium's says about:blank
  const blank = iframePage({},false,{parent:{parent:null},url:'about:blank'});
  await blank.read();
  assert.ok(last(blank)[1].expression.endsWith('(194, 88, "")'));
});

test('Identify font never answers for another frame than the clicked one, and leaves a connection it found as it was', async () => {
  const top = {parent:null,url:'https://a.com/'};
  const over = iframePage({},false,top); // an iframe came over the clicked text
  await over.read();
  assert.ok(over.log.findLast(l=>l[0]==='Runtime.evaluate')[1].expression.endsWith('(5, 10, "")')); // still the page's
  const left = iframePage({'Runtime.evaluate':{result:{subtype:'null'}}}); // the clicked iframe left the point
  assert.equal(await left.read(),null);
  assert.ok(left.log.findLast(l=>l[0]==='Runtime.evaluate')[1].expression.endsWith('(5, 10, null)'));
  assert.equal(await iframePage({'DOM.describeNode':{node:{}},'Page.createIsolatedWorld':p=>{ if (!p.frameId) throw new Error('Invalid parameters'); return {executionContextId:7}; }}).read(),null); // an image in <object>
  const gone = iframePage({},false,{get parent() { throw new Error('Render frame was disposed'); }});
  assert.equal(await gone.read(),null);
  assert.equal(gone.connections(),'attach detach');
  const taken = iframePage({},true);
  assert.equal((await taken.read()).name,'Arial');
  assert.equal(taken.connections(),'');
  assert.deepEqual(taken.log.at(-1),['Target.detachFromTarget',{sessionId:'S'}]);
});

/* ── "Image info": the clicked image, through the same debugger ── */
/** What Kona tells of an image 100 × 50 on the page whose file has these bytes. */
const PHOTO = 'https://a.com/photo.png';
const imageFile = (bytes, value = {}, answers = {}, page = fontPage, address = PHOTO) => page({
  'Runtime.callFunctionOn':(p)=>({result:{value:p.arguments?.length ? value && {real:[400,200],part:[1,1],...value} : p.arguments ? [address,false] : [0,0,999,999]}}),
  'Page.getResourceTree':tree(page===fontPage ? 'F' : 'K'),
  'DOM.getBoxModel':{model:{content:[0,0,100,0,100,50,0,50]}},'Page.getResourceContent':{base64Encoded:true,content:Buffer.from(bytes,'latin1').toString('base64')},...answers});
const tree = (id, contentSize = 9, url = PHOTO) => ({frameTree:{frame:{id:'top'},resources:[],childFrames:[{frame:{id},resources:[{url,contentSize}]}]}});

test('Image info tells the format by the bytes received, whatever the address says', async () => {
  const format = async (bytes) => (await imageFile(bytes).read('image')).format;
  assert.deepEqual(await imageFile('RIFF\x10\0\0\0WEBPVP8 ').read('image'),{real:[400,200],shown:[100,50],bytes:16,format:'WebP'});
  for (const [bytes, name] of [['\x89PNG\r\n\x1a\n','PNG'],['\xff\xd8\xff\xe0','JPG'],['GIF89a','GIF'],['\0\0\0\x1cftypavif','AVIF'],['\0\0\0\x1cftypmif1\0\0\0\0mif1avif','AVIF'],
    ['BM\x46\0','BMP'],['\0\0\x01\0\x01\0','ICO'],['<?xml version="1.0"?><!-- a --><svg xmlns="x">','SVG'],['something else',null]]) assert.equal(await format(bytes),name);
  assert.equal((await imageFile('GIF89a',{},{},fontPage,PHOTO+'#part').read('image')).bytes,6); // the file is the same, whatever part is asked for
  // an SVG comes as text
  const accents = await imageFile('',{},{'Page.getResourceContent':{base64Encoded:false,content:'<svg>é</svg>'}}).read('image');
  assert.deepEqual([accents.bytes,accents.format],[13,'SVG']);
});

test('Image info leaves out what it could not learn, and answers nothing without an image', async () => {
  const uncached = {'Page.getResourceContent':()=>{ throw new Error('Resource was not cached'); }};
  assert.deepEqual(await imageFile('',{},uncached).read('image'),{real:[400,200],shown:[100,50],bytes:null,format:null});
  assert.deepEqual(await imageFile('GIF89a',{real:null}).read('image'),{real:null,shown:[100,50],bytes:6,format:'GIF'});
  assert.equal((await imageFile('GIF89a',{},{'Page.getResourceTree':tree('F',0)}).read('image')).bytes,null); // still arriving
  assert.equal((await imageFile('GIF89a',{},{'DOM.getBoxModel':()=>{ throw new Error('Could not compute box model.'); }}).read('image')).shown,null);
  assert.equal(await imageFile('',{real:null},uncached).read('image'),null); // a broken image
  assert.equal(await imageFile('GIF89a',null).read('image'),null); // the element has another image by now
  const none = imageFile('GIF89a',{},{'Runtime.evaluate':{result:{subtype:'null'}}});
  assert.equal(await none.read('image'),null);
  assert.equal(none.connections(),'attach detach');
});

test('Image info measures the image as drawn, turned or not, and downloads nothing', async () => {
  const turned = await imageFile('GIF89a',{part:[1,.5]},{'DOM.getBoxModel':{model:{content:[0,0,0,100,-50,100,-50,0]}}}).read('image');
  assert.deepEqual(turned.shown,[100,25]);
  const page = imageFile('GIF89a',{},{},iframePage);
  assert.equal((await page.read('image')).format,'GIF');
  const asked = page.log.filter(l=>/^(Network|Page\.(enable|getResource))/.test(l[0]));
  assert.deepEqual(asked.map(l=>[l[0],l[1]?.urls?.length,l[2]]),[['Network.enable',undefined,'S'],['Network.setBlockedURLs',1,'S'],['Page.enable',undefined,'S'],['Page.getResourceTree',undefined,'S'],['Page.getResourceContent',undefined,'S'],['Network.setBlockedURLs',0,'S']]);
  assert.deepEqual(asked[4][1],{frameId:'K',url:PHOTO});
});

test('Image info works out an SVG without a size by its viewBox, and leaves its size on the page out when that is not enough', async () => {
  const told = async (root, address) => { const page = imageFile(root,{real:null},{},fontPage,address); await page.read('image'); return page.log.filter(l=>l[0]==='Runtime.callFunctionOn').at(-1)[1].arguments[2].value; };
  for (const root of ['<svg viewBox="0 0 24 12">','<svg width="100%" height="100%" viewBox="0,0,24,12">','<!-- <svg width="9"> --><svg style="enable-background:new;stroke-width:2" viewBox=\'0 0 24 12\'>'])
    assert.deepEqual(await told(root),[24,12],root);
  for (const root of ['<svg>','<svg width="64" viewBox="0 0 24 12">','<svg style="font-family:\'Arial\';height:9px" viewBox="0 0 24 12">','<svg preserveAspectRatio="none" viewBox="0 0 24 12">','<svg viewBox="0 0 0 0">'])
    assert.deepEqual(await told(root),[],root);
  assert.deepEqual(await told('<svg viewBox="0 0 24 12">',PHOTO+'#view'),[]); // a view may have others
  assert.equal(await told('GIF89a'),null);
  // a file made to hold the search: Kona's windows would stop meanwhile
  const began = performance.now();
  for (const bait of ['<!--','<svg ']) await told(bait.repeat(1e5)+'<svg ');
  assert.ok(performance.now()-began < 2000);
  assert.equal((await imageFile('<svg>',{real:null,part:null}).read('image')).shown,null);
});

/** An image page whose "Save as" runs with this answer of the dialog, and this drawing of the empty page it's converted in. */
function savingPage(bytes, {address, value, answers, chosen = {canceled:false,filePath:'out'}, draw = async () => new Uint8Array([7]), write = async () => {}} = {}) {
  const did = {dialogs:[],drawn:[],written:[],moved:[],removed:[],closed:0};
  const save = load('main/features/image-save.js',{electron:{BrowserWindow:{fromWebContents:w=>'window of '+w},dialog:{showSaveDialog:async (w,o)=>{ did.dialogs.push([w,o]); return chosen; }},
    WebContentsView:class { webContents = {loadURL:async()=>{},executeJavaScript:async c=>{ did.drawn.push(JSON.parse(c.slice(c.lastIndexOf(')({')+2,-1))); return draw(); },close:()=>{ did.closed++; }}; }},
    'fs/promises':{writeFile:async (...a)=>{ await write(); did.written.push(a); },rename:async (...a)=>{ did.moved.push(a); },rm:async (f)=>{ did.removed.push(f); }}},{setTimeout:(f)=>setTimeout(f,50)});
  const page = imageFile(bytes,value,answers,(all)=>fontPage({...all,'Page.getResourceTree':tree('F',9,address),...answers},false,undefined,save),address);
  return {did,log:page.log,read:()=>page.read('image'),save:(as)=>page.read('saveImage',{as})};
}

test('Save as PNG or JPG asks where, with the name of the file, and writes the picture drawn from its bytes', async () => {
  const page = savingPage('GIF89a',{address:'https://a.com/x/My%20photo.svg.webp?w=9'});
  assert.equal(await page.save('png'),false); // not read yet
  const told = await page.read();
  assert.deepEqual(Object.keys(told),['real','shown','bytes','format']); // the file stays out of the interface
  assert.equal(await page.save('jpg'),true);
  assert.deepEqual(page.did.dialogs,[['window of ui',{defaultPath:'My photo.jpg',filters:[{name:'JPG',extensions:['jpg','jpeg']}]}]]);
  assert.deepEqual(page.did.drawn[0],{url:'https://a.com/x/My%20photo.svg.webp?w=9',svg:false,size:null,data:Buffer.from('GIF89a').toString('base64'),type:'image/jpeg'});
  const [[half]] = page.did.written;
  assert.match(half,/^[\da-f-]{36}\.part$/); // a name no file of the person has, and never too long
  assert.deepEqual([page.did.written,page.did.moved],[[[half,Buffer.from([7])]],[[half,'out']]]);
  assert.equal(page.did.closed,1);
  assert.equal(await page.save('gif'),false);
  for (const [address, name] of [['data:image/gif;base64,R0','image.png'],['https://a.com/','image.png'],['https://a.com/100%.png','100.png'],['https://a.com/%25USERNAME%25.webp','USERNAME.png'],['https://a.com/photo.webp%20','photo.png'],['https://a.com/a%2F..%5Cb%3A.png','a .. b.png'],['https://a.com/logo.v2.png','logo.v2.png']]) {
    const other = savingPage('GIF89a',{address}); await other.read(); await other.save('png');
    assert.equal(other.did.dialogs[0][1].defaultPath,name,address);
  }
});

test('An SVG is saved whole at the size the page draws it, with the part of it the address opens', async () => {
  const drawn = async (bytes, more) => { const page = savingPage(bytes,more); await page.read(); await page.save('png'); const {svg,size} = page.did.drawn[0]; return {svg,size}; };
  assert.deepEqual(await drawn('<svg viewBox="0 0 24 12">',{value:{real:null,part:[2,1]}}),{svg:true,size:[200,50]});
  assert.deepEqual(await drawn('<svg width="9" height="9">',{address:PHOTO+'#view'}),{svg:true,size:[100,50]});
  for (const mark of ['\ufeff','']) for (const flip of [false,true]) { // two bytes a letter, in either order
    const file = Buffer.from(mark+'<svg aria-label="丢" viewBox="0 0 24 12">','utf16le'); if (flip) file.swap16();
    const page = savingPage(file,{value:{real:null,part:[2,1]}}); assert.equal((await page.read()).format,'SVG');
    assert.deepEqual(page.log.filter(l=>l[0]==='Runtime.callFunctionOn').at(-1)[1].arguments[2].value,[24,12]);
  }
  assert.deepEqual(await drawn('<svg>',{value:{real:null,part:null}}),{svg:true,size:null}); // its own size, when the page's can't be told
});

test('Giving up writes no file, and a failure to draw, to finish or to write is told', async () => {
  const run = async (more) => { const page = savingPage('GIF89a',more); await page.read(); return [await page.save('png'),page.did.moved.length,page.did.drawn.length,page.did.closed]; };
  assert.deepEqual(await run({chosen:{canceled:true,filePath:''}}),[null,0,0,0]);
  assert.deepEqual(await run({draw:async()=>{ throw new Error('not an image'); }}),[false,0,1,1]);
  assert.deepEqual(await run({draw:()=>new Promise(()=>{})}),[false,0,1,1]);
  assert.deepEqual(await run({write:async()=>{ throw new Error('disk full'); }}),[false,0,1,1]);
  assert.deepEqual(await run({answers:{'Page.getResourceTree':tree('F',0)}}),[false,0,0,0]); // still arriving
});

/* ── "Identify color": the pixel at the click, from a capture of the page ── */
/** A page 101 px wide whose pixels, at a display scale, say where they are: [x, y, 7], in BGRA. */
function colorPage({scale = 1, frame = {parent:null}, selectionText = '', capture, alpha = 255, painted = 1, ink = {}, zoom = 1} = {}) {
  const log = [], ipc = mockIpc(), wc = new EventEmitter();
  const win = {}, doc = {querySelectorAll:()=>[],adoptedStyleSheets:[],getAnimations:()=>[]};
  class CSSStyleSheet { replaceSync(css) { this.css = css; } }
  Object.assign(wc,{id:4,mainFrame:{framesInSubtree:[]},getType:()=>'webview',getZoomFactor:()=>zoom,hostWebContents:{executeJavaScript:async()=>[0,0],send:()=>{}},
    insertCSS:async css=>{ log.push(/fill: transparent/.test(css) ? 'letters' : 'hide'); assert.match(css,/::selection/); return 'K'; }, removeInsertedCSS:async k=>{ log.push('show '+k); },
    executeJavaScript:async code=>{ let frames = 0; const raf = (fn) => setImmediate(() => { if (++frames === 2) log.push('painted'); fn(); });
      return new Function('window','document','CSSStyleSheet','requestAnimationFrame',`return ${code}`)(win,doc,CSSStyleSheet,raf); },
    capturePage:async (r={x:0,y:0,width:101,height:60})=>{ log.push('capture'); if (capture) return capture(r);
      const w = Math.ceil(Math.min(r.width,101-r.x)*scale), h = Math.ceil(Math.min(r.height,60-r.y)*scale), px = [];
      for (let y=0;y<h;y++) for (let x=0;x<w;x++) px.push(...[7,r.y*scale+y,r.x*scale+x].map(v=>v*painted),alpha);
      return {isEmpty:()=>false,getSize:()=>({width:w,height:h}),toBitmap:()=>Buffer.from(px)}; }});
  const color = load('main/features/color-info.js',{electron:{BrowserWindow:{fromWebContents:()=>({getBounds:()=>({})})},screen:{getDisplayMatching:()=>({scaleFactor:scale})}},'./notes':{hideMarks:async (_wc,on)=>{ log.push('marks '+on); }},
    './font-info':{oneAtATime:load('main/features/font-info.js').oneAtATime,inkAt:async (_wc,_f,x,y)=>{ log.push(`ink ${x},${y}`); return ink; }}});
  const menu = load('main/features/context-menu.js',{electron:{webContents:{fromId:()=>wc}},'../ipc':ipc,'../i18n':{tl:s=>s},
    './extensions':{contextItems:()=>[]},'./font-info':{},'./page-font':{},'./color-info':color,'./image-info':{},'./image-save':{},'./style-guide':{},'./screenshot':{}});
  menu.registerContextMenu({}); menu.watchPage(wc); wc.emit('context-menu',{},{x:10,y:20,frame,selectionText});
  return {log,wc,read:(x,y)=>ipc.call('ctx:do',{},4,'color',{x,y}),still:()=>ipc.call('ctx:do',{},4,'still',{x:1,y:2})};
}

test('Identify color answers the pixel under the click, at any display scale, with the selection and Kona’s marks away', async () => {
  const page = colorPage();
  assert.deepEqual(await page.read(10,21),[10,21,7]);
  assert.equal(page.log.filter(l=>l==='capture').length,2); // the first may be of the frame before
  assert.ok(page.log.includes('painted') && page.log.includes('marks true') && page.log.indexOf('painted') < page.log.indexOf('capture') && page.log.indexOf('marks true') < page.log.indexOf('capture'));
  assert.ok(page.log.indexOf('show K') > page.log.lastIndexOf('capture') && page.log.indexOf('marks false') > page.log.lastIndexOf('capture'));
  assert.deepEqual(await colorPage({scale:1.25}).read(10,20),[12,25,7]); // 12 of the screen is 9.6, which Chromium tells as 10
  assert.deepEqual(await colorPage({scale:1.5}).read(33,47),[49,70,7]);
  assert.deepEqual(await colorPage().read(100,59),[100,59,7]); // the last one
  assert.deepEqual(await colorPage({alpha:0,painted:0}).read(10,21),[255,255,255]); // nothing painted: the white behind every page
  assert.deepEqual(await colorPage({alpha:155}).read(10,21),[110,121,107]); // see-through, over that white
});

test('Identify color hides the selection in the clicked iframe and in the ones around it, and puts it back', async () => {
  const log = [], frame = (name,parent) => ({parent,executeJavaScript:async code=>{ log.push(name+(/replaceSync/.test(code) ? ' hide' : ' show')); return true; }});
  const page = colorPage({frame:frame('inner',frame('outer',{parent:null}))});
  assert.deepEqual(await page.read(1,2),[1,2,7]);
  assert.deepEqual(log.sort(),['inner hide','inner show','outer hide','outer show']);
});

test('The place of selected text in an iframe is told in the page’s pixels', async () => {
  const lines = [[0,0,200,100],[20,10,40,30]], ink = {color:'rgb(1, 2, 3)',lines}, top = {parent:{parent:null},url:'https://b.com/'};
  const { inkAt } = load('main/features/font-info.js'), read = (value, page = iframePage({'Runtime.callFunctionOn':(p,s)=>({result:{value:s==='S' ? value : [0,0,999,999]}})})) => inkAt(page.wc,top,5,10);
  assert.deepEqual((await read(ink)).lines,[[2,4,102,54],[82,39,92,49]]); // turned upside down, at half its size
  const clipped = iframePage({'Runtime.callFunctionOn':(p,s)=>({result:{value:s==='S' ? ink : [0,0,300,39]}})}); // the page shows only the top of the iframe
  assert.deepEqual((await read(null,clipped)).lines,[[2,4,102,39]]);
  assert.equal(await read(null,iframePage({'Runtime.callFunctionOn':(p,s)=>({result:{value:s==='S' ? ink : null}})})),null); // the iframe is faded: its colors on the screen are others
  assert.deepEqual(await read({}),{});
  assert.equal(await read(null),null);
});

test('Identify color tells the declared color of selected text and the pixels behind its letters', async () => {
  const text = {color:'rgb(1, 2, 3)',opacity:1,size:16,weight:400,lines:[[2,3,6,5],[2,10,4,11]]};
  const page = colorPage({selectionText:'x',ink:text}), got = await page.read(4,4);
  assert.deepEqual({...got,pixels:null},{color:'rgb(1, 2, 3)',opacity:1,large:false,pixels:null});
  const at = [...got.pixels].reduce((l,v,i,a)=>i%3 ? l : [...l,[a[i],a[i+1]].join()],[]);
  assert.deepEqual(at,['2,3','3,3','4,3','5,3','2,4','3,4','4,4','5,4','2,10','3,10']); // the boxes, and nothing between them
  assert.ok(page.log.includes('letters') && !page.log.includes('hide') && page.log.filter(l=>l==='capture').length === 2 && page.log.includes('show K'));
  const zoomed = colorPage({selectionText:'x',ink:text,zoom:2,scale:1.5});
  assert.deepEqual([...(await zoomed.read(8,8)).pixels].slice(0,2),[6,9]);
  assert.ok(zoomed.log.includes('ink 4,4'));
  for (const [size,weight,large] of [[24,400,true],[23.9,400,false],[18.67,700,true],[18.67,600,false],[18,700,false]]) assert.equal((await colorPage({selectionText:'x',ink:{...text,size,weight}}).read(4,4)).large,large);
  assert.deepEqual(await colorPage({selectionText:'x'}).read(4,4),[4,4,7]); // not on the text: the point
  assert.deepEqual(await colorPage({selectionText:'x',ink:null}).read(4,4),{point:[4,4,7]}); // no color of its own to measure
  assert.deepEqual(await colorPage({selectionText:'x',ink:{...text,lines:[]}}).read(4,4),{point:[4,4,7]});
  const cut = await colorPage({selectionText:'x',ink:{...text,lines:[[-6,-4,3,2],[-9,-9,-1,-1],[99,58,140,90]]}}).read(4,4); // boxes that go past the view
  assert.deepEqual([...cut.pixels].reduce((l,v,i,a)=>i%3 ? l : [...l,[a[i],a[i+1]].join()],[]),['0,0','1,0','2,0','0,1','1,1','2,1','99,58','100,58','99,59','100,59']);
  assert.equal(await colorPage({selectionText:'x',ink:text,capture:()=>({isEmpty:()=>true})}).read(4,4),null);
});

test('The loupe gets the whole page as it is, without the selection', async () => {
  const page = colorPage({selectionText:'x'}), got = await page.still();
  assert.deepEqual([got.width,got.height,got.data.length],[101,60,101*60*4]);
  assert.deepEqual([...got.data.subarray(4,8)],[7,0,1,255]);
  assert.ok(page.log.includes('painted') && page.log.indexOf('painted') < page.log.indexOf('capture') && page.log.includes('show K'));
  assert.equal(await colorPage({capture:()=>({isEmpty:()=>true})}).still(),null);
});

test('The loupe’s picture has no tint in any iframe, and one that refuses or never answers doesn’t hold it', async () => {
  const log = [], frame = (id,answer=async()=>true) => ({frameTreeNodeId:id,parent:{parent:null},executeJavaScript:code=>{ if (!/adoptedStyleSheets = /.test(code)) log.push(id); return answer(); }});
  const clicked = frame(1), page = colorPage({frame:clicked});
  page.wc.mainFrame = {framesInSubtree:[{frameTreeNodeId:0,parent:null},clicked,frame(2),frame(3,async()=>{ throw new Error('no scripts'); }),frame(4,()=>new Promise(()=>{}))]};
  assert.equal((await page.still()).width,101);
  assert.deepEqual(log.sort(),[1,2,3,4]); // once each
});

test('A reading that fails doesn’t stop the next ones', async () => {
  let gone = true; const frame = {get parent() { if (gone) throw new Error('Render frame was disposed'); return null; }}, page = colorPage({frame,selectionText:'x'});
  assert.equal(await page.read(1,2),null);
  assert.equal(await page.still(),null);
  gone = false;
  assert.deepEqual(await page.read(1,2),[1,2,7]);
});

test('Identify color fails cleanly: nothing captured, a page that goes away, an iframe that refuses, one that never answers', async (t) => {
  const gone = async () => { throw new Error('gone'); };
  for (const page of [colorPage({capture:()=>({isEmpty:()=>true})}),colorPage({capture:gone}),colorPage({frame:{parent:{parent:null},executeJavaScript:gone},selectionText:'x'})]) {
    assert.equal(await page.read(1,2),null);
    assert.ok(page.log.includes('show K') && page.log.at(-1) !== 'marks true');
  }
  assert.deepEqual(await colorPage({frame:{parent:{parent:null},executeJavaScript:gone}}).read(1,2),[1,2,7]); // nothing selected in it: no tint to take out
  const pdf = {executeJavaScript:async()=>true,parent:{executeJavaScript:async()=>true,origin:'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai',parent:{parent:null}}};
  assert.equal(await colorPage({frame:pdf,selectionText:'x'}).read(1,2),null); // the PDF viewer paints its own selection
  assert.deepEqual(await colorPage({frame:pdf}).read(1,2),[1,2,7]);
  t.mock.timers.enable({apis:['setTimeout']});
  const busy = colorPage({capture:()=>new Promise(()=>{})}), answer = busy.read(1,2);
  for (let i=0;i<5;i++) await new Promise(r=>setImmediate(r));
  t.mock.timers.tick(3000);
  assert.equal(await answer,null);
  assert.ok(busy.log.includes('show K'));
});

/* ── The Style guide: the reading, frame by frame ── */
/** frames: id → { url, steps: [[color, n]…][], fonts: [{ n, weight, sizes, name, narrow, itself (its own name's font, if another; null: not without a download), picture }], inside: [ids], own (a process of its own), unreadable }; the first one is the page. */
function guidePage(frames, { hang = '', attached = false, clock } = {}) {
  const log = [], ids = Object.keys(frames), at = {};
  const dbg = {isAttached:()=>attached,attach:()=>{ attached = true; log.push('attach'); },detach:()=>{ attached = false; log.push('detach'); },
    sendCommand:async (m,p,s)=>{
      if (!attached) throw new Error('detached');
      if (m === 'Page.getFrameTree') return {frameTree:{frame:{id:ids[0],url:frames[ids[0]].url}}};
      if (m === 'Target.getTargets') return {targetInfos:ids.filter(i=>frames[i].own).map(i=>({targetId:i,url:frames[i].url}))};
      if (m === 'Target.attachToTarget') return {sessionId:'s-'+p.targetId};
      if (m === 'Page.createIsolatedWorld') { log.push(s ? `${p.frameId} in ${s}` : p.frameId); if (frames[p.frameId].gone) throw new Error('No frame'); return {executionContextId:p.frameId}; }
      if (m === 'Runtime.evaluate') return {result:frames[p.contextId].unreadable ? {type:'object'} : {objectId:p.contextId}};
      if (m === 'DOM.describeNode') return {node:{frameId:p.objectId.slice(1),...(frames[p.objectId.slice(1)].own ? {} : {contentDocument:{documentURL:frames[p.objectId.slice(1)].url}})}};
      if (['DOM.enable','CSS.enable','DOM.getDocument','Network.enable','Network.setBlockedURLs'].includes(m)) return {};
      if (m === 'DOM.requestNode') return {nodeId:p.objectId};
      const [, of, i, renamed] = /^(\w+)\/(\d+)(!?)$/.exec(p.objectId || p.nodeId) || [], face = of && frames[of].fonts[i];
      if (m === 'CSS.getPlatformFontsForNode') { if (face.fails) throw new Error('No node'); return {fonts:[{familyName:renamed && face.itself || face.name,glyphCount:9},{familyName:'Emoji',glyphCount:1}]}; }
      if (face) return {result:{value:{weight:400,size:16,family:'Asked',asked:['Asked']}}};
      const f = frames[p.objectId], value = p.arguments[0].value, does = p.functionDeclaration;
      if (does.includes('faces()')) return {result:{value:(f.fonts || []).map(({n,weight,sizes,narrow})=>({n,weight,sizes,normal:!narrow}))}};
      if (does.includes('mixed()')) return {result:{value:f.mixed || []}};
      if (does.includes('sample(')) return {result:{objectId:`${p.objectId}/${value}`}};
      if (does.includes('rename(')) return {result:f.fonts[value[0]].itself === null ? {type:'object'} : {objectId:`${p.objectId}/${value[0]}!`}};
      if (does.includes('draw(')) return {result:{value:f.fonts[value].picture}};
      if (does.includes('tidy(')) { log.push('tidy'); return {result:{}}; }
      if (!p.returnByValue) { const i = f.inside?.[value]; return {result:i ? {objectId:'#'+i} : {type:'undefined'}}; }
      const n = at[p.objectId] = (at[p.objectId] || 0) + 1; clock?.();
      if (hang === p.objectId && n > 1) return new Promise(()=>{});
      return {result:{value:{done:n >= f.steps.length,colors:f.steps[n-1],missed:!!f.missed}}};
    }};
  const wc = {debugger:dbg};
  return {wc,log};
}
function guideFeature(globals = {}) {
  const font = load('main/features/font-info.js',{},globals);
  return load('main/features/style-guide.js',{'./font-info':font,'../security/session-policy':{siteKeyOf:url=>/^https?:/.test(url) ? new URL(url).hostname.split('.').slice(-2).join('.') : ''},
    fs:{readFileSync:()=>'PAGE'},'../paths':{preload:f=>f}},globals).styleGuideOf;
}

test('The Style guide adds up the page and the iframes of its site, nested or in another process, and no other', async () => {
  const red = [['rgb(255, 0, 0)',1]], page = guidePage({
    top:{url:'https://www.a.com/',steps:[red,[['rgb(255, 0, 0)',2],['rgb(0, 0, 0)',1]]],inside:['same','other','blank','apart','away','left','data']},
    same:{url:'https://b.a.com/',steps:[red],inside:['deep']}, deep:{url:'about:srcdoc',steps:[red]}, other:{url:'https://ads.com/',steps:[red]}, blank:{url:'',steps:[red]},
    apart:{url:'https://c.a.com/',own:true,steps:[red],inside:['within']}, within:{url:'about:blank',steps:[red]}, away:{url:'https://ads.com/',own:true,steps:[red]},
    left:{url:'https://a.com/',gone:true}, data:{url:'data:text/html,x',steps:[red]}});
  assert.deepEqual(await guideFeature()(page.wc),{colors:[['rgb(255, 0, 0)',9],['rgb(0, 0, 0)',1]],fonts:[],partial:false});
  assert.deepEqual(page.log.filter(l=>l!=='tidy'),['attach','top','same','blank','apart in s-apart','left','data','deep','within in s-apart','detach']);
});

test('The Style guide trusts nothing a page says to be a color, and stops at a number of them', async () => {
  const page = guidePage({top:{url:'https://a.com/',steps:[[['rgb(1, 2, 3)',1],['oklch(0.5 0.1 200 / 0.5)',1],['red;background:url(//x)',9],['rgb(1)"><img src=x>',9],['url(x)',9],['rgb('+'1'.repeat(500)+')',9]]]}});
  assert.deepEqual((await guideFeature()(page.wc)).colors.map(([c])=>c),['rgb(1, 2, 3)','oklch(0.5 0.1 200 / 0.5)']);
  const endless = await guideFeature()(guidePage({top:{url:'https://a.com/',steps:[Array.from({length:3000},(_,i)=>[`rgb(${i}, 0, 0)`,1])]}}).wc);
  assert.deepEqual([endless.colors.length,endless.partial],[2000,true]);
});

test('The Style guide stops after 3 seconds with what it read, and tells it is partial', async () => {
  let now = 0; const Clock = {now:()=>now}, steps = Array.from({length:50},(_,i)=>[[`rgb(${i}, 0, 0)`,1]]);
  const slow = await guideFeature({Date:Clock})(guidePage({top:{url:'https://a.com/',steps}},{clock:()=>{ now += 500; }}).wc);
  assert.deepEqual([slow.colors.length,slow.partial],[5,true]);
  const odd = await guideFeature()(guidePage({top:{url:'https://a.com/',steps:[[['rgb(1, 1, 1)',1]]],missed:true}}).wc);
  assert.deepEqual([odd.colors.length,odd.partial],[1,true]);
  // a page that stops answering halfway, and one that never did
  const quick = {setTimeout:(fn)=>setTimeout(fn,20),clearTimeout}, stuck = guidePage({top:{url:'https://a.com/',steps}},{hang:'top'});
  assert.deepEqual(await guideFeature(quick)(stuck.wc),{colors:[['rgb(0, 0, 0)',1]],fonts:[],partial:true});
  assert.equal(stuck.log.at(-1),'detach');
});

test('The Style guide adds up the fonts that draw the page and its iframes, with their weights and sizes, each with a picture of its name if it can draw it', async () => {
  const red = [[['rgb(255, 0, 0)',1]]], png = 'data:image/png;base64,AAAA', page = guidePage({
    top:{url:'https://a.com/',steps:red,inside:['in'],mixed:[[[0,2],4],[[1,3],2]],fonts:[{n:9,weight:700,sizes:[24,13.3],name:'Inter',narrow:true,picture:'condensed'},{n:5,weight:400,sizes:[16],name:'Lato\u202e\n Black',picture:png},{n:4,weight:400,sizes:[16,24],name:'Inter',picture:png},
      {n:3,weight:900,sizes:[10],name:'Icons',itself:'Arial',picture:png},{n:2,weight:400,sizes:[11],name:'Partial',itself:null,picture:png},{n:2,weight:400,sizes:[7],name:'Narrow',narrow:true,picture:png},{n:1,weight:400,sizes:[12],name:'Odd',picture:'data:image/svg+xml,<svg onload=x>'}]},
    in:{url:'https://b.a.com/',steps:red,fonts:[{n:7,weight:300,sizes:[8],name:'Lato Black',picture:png},{n:1,weight:400,sizes:[9],name:'OTS derived font',picture:png}]}});
  const got = await guideFeature()(page.wc);
  assert.deepEqual(got.fonts,[ // Lato Black 12, Inter 9: 4 of its 13 are the same elements
    {name:'Lato Black',weights:[300,400],sizes:[8,16],picture:png},{name:'Inter',weights:[400,700],sizes:[13.3,16,24],picture:png},{name:'Icons',weights:[900],sizes:[10],picture:null},
    {name:'Partial',weights:[400],sizes:[11],picture:null},{name:'Narrow',weights:[400],sizes:[7],picture:null},{name:'Odd',weights:[400],sizes:[12],picture:null},{name:'Asked',weights:[400],sizes:[9],picture:png}]);
  assert.equal(got.partial,false);
  assert.equal(page.log.filter(l=>l==='tidy').length,2);
});

test('The Style guide keeps the colors when the fonts can’t be told, and has time for the fonts when the colors take it all', async () => {
  const lost = guidePage({top:{url:'https://a.com/',steps:[[['rgb(1, 1, 1)',1]]],fonts:[{n:1,weight:400,sizes:[9],name:'Inter',fails:true}]}}), got = await guideFeature()(lost.wc);
  assert.deepEqual([got.colors.length,got.fonts,got.partial],[1,[],true]);
  assert.ok(lost.log.includes('tidy'));
  let now = 0; const steps = Array(50).fill([['rgb(1, 1, 1)',1]]);
  const slow = await guideFeature({Date:{now:()=>now}})(guidePage({top:{url:'https://a.com/',steps,fonts:[{n:1,weight:400,sizes:[9],name:'Inter',picture:''}]}},{clock:()=>{ now += 500; }}).wc);
  assert.deepEqual([slow.fonts.map(f=>f.name),slow.partial],[['Inter'],true]);
  const many = Array.from({length:150},(_,i)=>({n:1,weight:400,sizes:[9],name:'Font '+i})), full = await guideFeature()(guidePage({top:{url:'https://a.com/',steps:[[]],fonts:many}}).wc);
  assert.deepEqual([full.fonts.length,full.partial],[100,true]);
});

test('The Style guide of a page that can’t be read is no list at all, and a new reading ends the one before', async () => {
  const of = guideFeature();
  assert.equal(await of(guidePage({top:{url:'https://a.com/x.pdf',unreadable:true}}).wc),null);
  assert.equal(await of(guidePage({top:{url:'https://a.com/',gone:true}}).wc),null);
  const page = guidePage({top:{url:'https://a.com/',steps:Array(40).fill([['rgb(1, 1, 1)',1]])}}), first = of(page.wc), second = of(page.wc);
  assert.equal(await first,null);
  assert.equal((await second).partial,false);
  assert.equal(page.log.filter(l=>l==='top').length,2);
});
