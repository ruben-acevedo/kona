'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { load, memoryFiles } = require('./helpers');

function downloads(fs = memoryFiles()) {
  return load('main/features/downloads.js', { electron: {}, fs, '../ipc': {} });
}

test('Downloads classify the final extension case-insensitively', () => {
  const { riskOf } = downloads();
  assert.equal(riskOf('report.pdf.EXE'), 'file');
  assert.equal(riskOf('report.exe.txt'), null);
});

test('Downloads detect an insecure hop even when the final URL uses HTTPS', () => {
  const { riskOf } = downloads();
  assert.equal(riskOf('report.pdf', ['http://example.test/', 'https://example.test/file']), 'insecure');
  for (const host of ['localhost', '127.0.0.1', '[::1]']) assert.equal(riskOf('report.pdf', ['http://' + host]), null);
});

test('Downloads preserve the extension and skip occupied names', () => {
  const fs = memoryFiles();
  const { uniquePath } = downloads(fs);
  for (const name of ['archive.tar.gz', 'archive.tar (1).gz']) fs.files.set(path.join('downloads', name), '');
  assert.equal(uniquePath('downloads', 'archive.tar.gz'), path.join('downloads', 'archive.tar (2).gz'));
});

test('A held download can only be kept by its owning profile and becomes a known file', async () => {
  const {EventEmitter}=require('node:events');
  const {mockIpc}=require('./helpers');
  const ipc=mockIpc(), fs=memoryFiles(), sent=[];
  const owner={webContents:{send:(...a)=>sent.push(a)}};
  fs.rm=(_file,_opts,callback)=>callback();
  fs.writeFile=(name,data,callback)=>{fs.writeFileSync(name,data); callback();};
  const electron={app:{getPath:k=>k,on(){}},BrowserWindow:{fromWebContents:w=>w}};
  const {registerDownloads,track}=load('main/features/downloads.js',{electron,fs,'../ipc':ipc},{process:{platform:'linux'}});
  registerDownloads({windowsFor:()=>[owner]});
  const file=path.join('held','setup.exe');
  const item=Object.assign(new EventEmitter(),{getSavePath:()=>file,getURL:()=>'https://fixture.test/file',
    getReceivedBytes:()=>10,getTotalBytes:()=>10,isPaused:()=>false,canResume:()=>false,getState:()=>'progressing',getStartTime:()=>1});
  track(item,{partition:'work',danger:'file',finalDir:'downloads'});
  item.emit('updated'); fs.writeFileSync(file,'sample'); item.emit('done',{},'completed');
  assert.equal(sent.at(-1)[1].state,'dangerous');
  assert.equal(await ipc.call('download:keep',{sender:{}},1),null);
  const dest=await ipc.call('download:keep',{sender:owner},1);
  assert.equal(dest,path.join('downloads','setup.exe'));
  assert.equal(fs.readFileSync(dest),'sample');
  assert.equal(sent.at(-1)[1].kept,true);
  assert.deepEqual(ipc.call('download:exists',{},[dest,'other']),[true,false]);
});

function tracker(platform = 'linux') {
  const {EventEmitter}=require('node:events');
  const {mockIpc}=require('./helpers');
  const ipc=mockIpc(), fs=memoryFiles(), sent=[], calls=[], gate={};
  const win={startDrag:o=>calls.push(['drag',o]),webContents:{send:(...a)=>sent.push(a)}};
  fs.rm=(_f,_o,cb)=>cb(); fs.writeFile=(n,d,cb)=>{fs.writeFileSync(n,d);cb();};
  fs.copyFileSync=(a,b)=>fs.writeFileSync(b,fs.readFileSync(a)); fs.mkdirSync=()=>{};
  const icon={isEmpty:()=>gate.emptyIcon,toDataURL:()=>'data:icon'};
  const electron={app:{getPath:k=>k,on:(k,fn)=>{gate[k]=fn;},getFileIcon:async()=>{if(gate.iconFails)throw new Error('x');return icon;}},BrowserWindow:{fromWebContents:w=>w},
    shell:{openPath:async f=>{calls.push(['open',f]);return gate.openError||'';},showItemInFolder:f=>calls.push(['show',f])},
    dialog:{showSaveDialog:async()=>gate.save},nativeImage:{createFromPath:()=>({resize:()=>icon})}};
  const mod=load('main/features/downloads.js',{electron,fs,'../ipc':ipc,'../paths':{asset:n=>n}},{process:{platform}});
  const session={downloadURL:u=>calls.push(['download',u])};
  mod.registerDownloads({windowsFor:()=>[win],sessionFor:()=>session});
  const item=(over={})=>Object.assign(new EventEmitter(),{getSavePath:()=>'',getFilename:()=>'a.bin',getURL:()=>'https://f.test/a',getReceivedBytes:()=>5,getTotalBytes:()=>10,
    isPaused:()=>false,canResume:()=>true,getState:()=>'progressing',getStartTime:()=>0,pause(){calls.push(['pause']);},resume(){calls.push(['resume']);},cancel(){calls.push(['cancel']);}},over);
  return {mod,ipc,fs,sent,calls,gate,win,item,call:(k,...a)=>ipc.call(k,{sender:win},...a)};
}

test('Downloads throttle progress, expose pause, resume and cancel to the owner and mark blocked files', () => {
  const t=tracker();
  const item=t.item();
  t.mod.track(item,{partition:'p'});
  assert.equal(t.sent[0][0],'download:start');
  assert.equal(t.sent[0][1].name,'a.bin');
  item.emit('updated'); item.emit('updated');
  assert.equal(t.sent.filter(s=>s[0]==='download:progress').length,1);
  item.isPaused=()=>true; item.emit('updated');
  assert.equal(t.sent.filter(s=>s[0]==='download:progress').length,2);
  t.call('download:pause',1); t.call('download:resume',1); t.call('download:cancel',1); t.call('download:pause',99);
  assert.deepEqual(t.calls.map(c=>c[0]),['pause','resume','cancel']);
  item.canResume=()=>false; t.call('download:resume',1);
  assert.equal(t.calls.filter(c=>c[0]==='resume').length,1);
  item.getSavePath=()=>'gone.bin'; item.getReceivedBytes=()=>10;
  item.emit('done',{},'interrupted');
  assert.equal(t.sent.at(-1)[1].state,'blocked');
  assert.equal(t.call('download:pause',1),true);
});

test('Downloads remember completed files and only open, show, drag or serve icons for known ones', async () => {
  const t=tracker();
  const item=t.item({getSavePath:()=>'done.txt'});
  t.fs.writeFileSync('done.txt','x');
  t.mod.track(item,{partition:'p',priv:true});
  item.emit('done',{},'completed');
  assert.equal(t.sent.at(-1)[1].state,'completed');
  assert.deepEqual(t.call('download:exists',['done.txt','nope',5]),[true,false,false]);
  assert.deepEqual(t.call('download:exists','bad'),[]);
  assert.equal(await t.call('download:open','done.txt'),true);
  assert.equal(await t.call('download:open','nope'),false);
  t.gate.openError='denied'; assert.equal(await t.call('download:open','done.txt'),false);
  t.call('download:show','done.txt'); t.call('download:show','nope');
  assert.equal(await t.call('download:icon','done.txt'),'data:icon');
  assert.equal(await t.call('download:icon','done.txt'),'data:icon');
  assert.equal(await t.call('download:icon','nope'),null);
  t.gate.emptyIcon=true; t.fs.writeFileSync('x.exe','x'); t.fs.files.set('x.exe','x');
  assert.equal(t.call('download:retry','ftp://x'),false);
  assert.equal(t.call('download:retry','https://again.test/f'),true);
  assert.deepEqual(t.calls.filter(c=>c[0]==='show'||c[0]==='download').map(c=>c[0]),['show','download']);
  await t.ipc.call('download:drag',{sender:t.win},'done.txt');
  await t.ipc.call('download:drag',{sender:t.win},'nope');
  assert.equal(t.calls.filter(c=>c[0]==='drag').length,1);
});

test('Held downloads can be discarded and kept with a chosen path, a copy across disks and the web mark', async () => {
  const t=tracker('win32');
  const held=(name)=>{ const file=path.join('held',name); t.fs.writeFileSync(file,'data'); const item=t.item({getSavePath:()=>file}); t.mod.track(item,{partition:'p',danger:'file',finalDir:'dl',ask:name==='ask.exe'}); item.emit('done',{},'completed'); return item; };
  held('one.exe');
  assert.equal(t.call('download:discard',1),true);
  assert.equal(t.sent.at(-1)[1].discarded,true);
  assert.equal(t.call('download:discard',1),false);
  held('ask.exe');
  t.gate.save={canceled:true};
  assert.equal(await t.call('download:keep',2),null);
  t.gate.save={canceled:false,filePath:path.join('chosen','ask.exe')};
  t.fs.renameSync=()=>{throw new Error('EXDEV');};
  assert.equal(await t.call('download:keep',2),path.join('chosen','ask.exe'));
  assert.equal(t.fs.files.has(path.join('held','ask.exe')),false);
  assert.ok(t.fs.files.has(path.join('chosen','ask.exe:Zone.Identifier')));
  assert.equal(await t.call('download:keep',77),null);
  assert.match(t.mod.holdingPath('../evil.exe'),/evil\.exe$/);
  assert.match(t.mod.holdingPath(),/download$/);
});

test('Closing a private window stops its downloads and discards its undecided files, and only those', () => {
  const t=tracker(), removed=[];
  t.fs.rm=(f)=>removed.push(f);
  const running=(partition)=>{ const stopped=[]; const item=t.item({cancel(){stopped.push(partition); item.emit('done',{},'cancelled');}}); t.mod.track(item,{partition}); return stopped; };
  const undecided=(partition)=>{ const item=t.item({getSavePath:()=>path.join('held',partition,'a.exe')}); t.mod.track(item,{partition,danger:'file'}); item.emit('done',{},'completed'); };
  const mine=running('private'), other=running('p');
  undecided('private'); undecided('p');
  t.mod.dropDownloads('private');
  assert.deepEqual([mine,other],[['private'],[]]);
  assert.deepEqual(removed,[path.join('held','private')]);
  const late=running('private'); // the server only answered after the window closed
  assert.deepEqual([mine,late],[['private'],['private']]);
  assert.equal(t.call('download:discard',3),false);
  assert.equal(t.call('download:discard',4),true);
});

test('A download tried again says whether it was private, and nothing starts without its session', () => {
  const asked=[], {mockIpc}=require('./helpers'), ipc=mockIpc(), fs=memoryFiles();
  fs.rm=()=>{};
  const {registerDownloads}=load('main/features/downloads.js',{electron:{app:{getPath:k=>k,on(){}},BrowserWindow:{}},fs,'../ipc':ipc});
  registerDownloads({windowsFor:()=>[],sessionFor:(_wc,priv)=>{asked.push(priv); return priv?null:{downloadURL(){}};}});
  assert.equal(ipc.call('download:retry',{},'https://a.test/f',true),false);
  assert.equal(ipc.call('download:retry',{},'https://a.test/f'),true);
  assert.deepEqual(asked,[true,false]);
});

test('A private download can be opened but its path is never written, kept risky files included', async () => {
  const t=tracker(), file=path.join('held','a.exe');
  t.fs.writeFileSync('secret.txt','x'); t.fs.writeFileSync(file,'x');
  const plain=t.item({getSavePath:()=>'secret.txt'}), risky=t.item({getSavePath:()=>file});
  t.mod.track(plain,{partition:'private',priv:true}); plain.emit('done',{},'completed');
  t.mod.track(risky,{partition:'private',priv:true,danger:'file',finalDir:'dl'}); risky.emit('done',{},'completed');
  const dest=await t.call('download:keep',2);
  assert.deepEqual(t.call('download:exists',['secret.txt',dest]),[true,true]);
  assert.equal(t.fs.files.has(path.join('userData','downloads-known.json')),false);
});

test('A download the browser gave up on is reported as failed, continues when resumed and is dropped quietly', () => {
  const t=tracker(), last=()=>[t.sent.at(-1)[0],t.sent.at(-1)[1].state];
  const item=t.item();
  t.mod.track(item,{partition:'p'});
  item.emit('updated',{},'progressing');
  item.emit('updated',{},'interrupted'); // right after a progress notice: not held back with them
  assert.deepEqual(last(),['download:done','interrupted']);
  assert.equal(t.call('download:resume',1),true);
  assert.deepEqual(t.calls,[['resume']]);
  item.emit('done',{},'completed');
  assert.deepEqual(last(),['download:done','completed']);
  assert.equal(t.call('download:resume',1),false); // finished: nothing to continue
  t.fs.files.set('cut.bin','12345');
  const other=t.item({getSavePath:()=>'cut.bin',getState:()=>'interrupted',getStartTime:()=>0.01});
  t.mod.track(other,{partition:'p'});
  other.emit('updated',{},'interrupted');
  const count=t.sent.length;
  t.calls.length=0;
  // a window opened later only knows the row's key, which also tells it from a download of another run of Kona
  t.call('download:cancel','dl-2-99'); t.call('download:cancel','dl-2-10');
  assert.deepEqual(t.calls,[['cancel']]);
  assert.deepEqual([t.call('download:resume','dl-2-99'),t.call('download:resume','dl-2-10')],[false,true]);
  other.getState=()=>'progressing'; // one still running or paused in another window isn't stopped from the list
  t.call('download:cancel','dl-2-10');
  assert.equal(t.calls.filter(c=>c[0]==='cancel').length,1);
  other.emit('done',{},'cancelled'); // taken off the list
  assert.equal(t.sent.length,count);
});

test('A failed download only continues, or deletes its file, while the file there is still the one it left', () => {
  const t=tracker(), removed=[];
  t.fs.rmSync=(f)=>removed.push(f);
  const received={'cut.bin':5,'replaced.bin':5,'refused.bin':0,'empty.bin':0,'running.bin':5};
  for (const name of Object.keys(received)) t.mod.track(t.item({getSavePath:()=>name,getStartTime:()=>0.01,getReceivedBytes:()=>received[name],
    getState:()=>name==='running.bin'?'progressing':'interrupted',cancel(){t.calls.push(['cancel',name]);},resume(){t.calls.push(['resume',name]);}}),{partition:name==='running.bin'?'p':'private'});
  t.fs.files.set('cut.bin','12345'); t.fs.files.set('replaced.bin','a complete file'); t.fs.files.set('refused.bin','another file'); t.fs.files.set('empty.bin',''); t.fs.files.set('running.bin','12345');
  t.gate['will-quit']();
  assert.deepEqual(removed,['cut.bin','empty.bin']);
  // Retry starts the others again instead, with a free name; taken off the list, their name's file stays
  assert.deepEqual([1,2,3,4].map(id=>t.call('download:resume',id)),[true,false,false,true]);
  for (const id of [1,2,3,4]) t.call('download:cancel',`dl-${id}-10`);
  assert.deepEqual(t.calls,[['resume','cut.bin'],['resume','empty.bin'],['cancel','cut.bin'],['cancel','empty.bin']]);
});

test('Closing a private window leaves alone a file that took the name of a failed download', () => {
  const t=tracker(), stopped=[];
  for (const name of ['cut.bin','replaced.bin']) t.mod.track(t.item({getSavePath:()=>name,getState:()=>'interrupted',cancel(){stopped.push(name);}}),{partition:'private'});
  t.fs.files.set('cut.bin','12345'); t.fs.files.set('replaced.bin','a complete file');
  t.mod.dropDownloads('private');
  assert.deepEqual(stopped,['cut.bin']);
});
