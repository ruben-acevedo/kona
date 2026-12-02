'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const {DatabaseSync} = require('node:sqlite');
const {load,mockIpc} = require('./helpers');

test('Chromium import reads isolated fixtures, prunes unsupported bookmarks and converts legacy addresses', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'kona-import-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const profile = path.join(root,'.config','google-chrome','Default');
  fs.mkdirSync(profile,{recursive:true});
  fs.writeFileSync(path.join(profile,'Bookmarks'),JSON.stringify({roots:{bookmark_bar:{children:[
    {type:'url',name:'Web',url:'https://fixture.test'},{type:'url',url:'about:blank'},
    {type:'folder',name:'Folder',children:[{type:'url',url:'https://nested.test'}]},
  ]}}}));
  for (const [file,sql] of [
    ['History',"CREATE TABLE urls(id,url,title,visit_count,last_visit_time,hidden); INSERT INTO urls VALUES(1,'https://fixture.test','Page',4,13300000000000000,0),(2,'https://hidden.test','',1,1,1);"],
    ['Web Data',"CREATE TABLE autofill_profiles(guid,company_name,street_address,dependent_locality,city,state,zipcode,country_code,use_count); INSERT INTO autofill_profiles VALUES('p','','Pine Road','','Town','','','US',3);"],
  ]) {
    const db = new DatabaseSync(path.join(profile,file));
    try { db.exec(sql); } finally { db.close(); }
  }
  const ipc=mockIpc();
  const importer=load('main/data/importer.js',{fs,os:{homedir:()=>root,tmpdir:()=>root},electron:{},'../i18n':{tl:s=>s},
    'node:sqlite':{DatabaseSync},'electron-chrome-web-store':{}},{process:{platform:'linux',pid:0}});
  importer.registerImporter(ipc.handleUi,{});
  assert.equal(ipc.call('import:sources',{})[0].id,'chrome:Default');
  assert.equal(await ipc.call('import:read',{},'missing'),null);
  const d=await ipc.call('import:read',{},'chrome:Default');
  assert.equal(d.bookmarkCount,2);
  assert.deepEqual(d.errors,[]);
  assert.deepEqual(d.history.visits.map(v=>v.url),['https://fixture.test']);
  assert.deepEqual(d.addresses.map(a=>[a.street,a.city]),[['Pine Road','Town']]);
  assert.deepEqual(fs.readdirSync(root),['.config']);
});

test('Chromium import lists store extensions, current-format addresses and installs by valid id', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'kona-import-ext-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const chrome = path.join(root,'.config','google-chrome');
  const profile = path.join(chrome,'Work');
  const ext = (id,v,manifest) => {
    const dir = path.join(profile,'Extensions',id,v);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    return dir;
  };
  const store = 'https://clients2.google.com/service/update2/crx';
  const a = 'a'.repeat(32), b = 'b'.repeat(32), c = 'c'.repeat(32), d = 'd'.repeat(32);
  ext(a,'1.0',{name:'Zed',update_url:store});
  const bDir = ext(b,'1.0',{name:'__MSG_title__',default_locale:'en',update_url:store});
  fs.mkdirSync(path.join(bDir,'_locales','en'),{recursive:true});
  fs.writeFileSync(path.join(bDir,'_locales','en','messages.json'),JSON.stringify({TITLE:{message:'Alpha'}}));
  ext(c,'1.0',{name:'Theme',theme:{},update_url:store});
  ext(d,'1.0',{name:'Default',update_url:store});
  fs.mkdirSync(path.join(profile,'Extensions','not-an-id'),{recursive:true});
  fs.writeFileSync(path.join(profile,'Preferences'),JSON.stringify({extensions:{settings:{
    [a]:{disable_reasons:[1]}, [d]:{was_installed_by_default:true}}}}));
  fs.writeFileSync(path.join(chrome,'Local State'),JSON.stringify({profile:{info_cache:{Work:{name:'Job'},'bad/dir':{},Missing:{}}}}));
  const db = new DatabaseSync(path.join(profile,'Web Data'));
  try { db.exec(`CREATE TABLE addresses(guid,use_count); CREATE TABLE address_type_tokens(guid,type,value);
    INSERT INTO addresses VALUES('g',1),('empty',9);
    INSERT INTO address_type_tokens VALUES('g',3,'Ana'),('g',5,'Lima'),('g',30,'Rua 1'),('g',31,'Apt 2'),('g',33,'Rio'),('g',999,'x'),('g',9,'');`); } finally { db.close(); }
  const installed = [];
  const ipc = mockIpc();
  const nativeImage = {createFromPath:()=>({isEmpty:()=>true})};
  const importer = load('main/data/importer.js',{fs,os:{homedir:()=>root,tmpdir:()=>root},electron:{app:{getLocale:()=>'en-US'},nativeImage},
    '../i18n':{tl:s=>s},'node:sqlite':{DatabaseSync},
    'electron-chrome-web-store':{installExtension:async(id,o)=>{ if (id[0]==='b') throw new Error('nope'); installed.push([id,o]); }}},
    {process:{platform:'linux',pid:0,versions:{chrome:'1'}},fetch:async()=>({status:204})});
  importer.registerImporter(ipc.handleUi,{sessionFor:s=>s+'s',extensionsPathFor:s=>s+'p'});
  assert.deepEqual(importer.sources().map(s=>[s.id,s.profile]),[['chrome:Work','Job']]);
  const data = await ipc.call('import:read',{},'chrome:Work');
  assert.deepEqual(data.extensions.map(e=>[e.name,e.enabled,e.available]),[['Alpha',true,false],['Zed',false,false]]);
  assert.deepEqual(data.addresses.map(x=>[x.name,x.street,x.complement,x.city]),[['Ana Lima','Rua 1','Apt 2','Rio']]);
  assert.equal(await ipc.call('import:extension',{sender:'w'},'short'),false);
  assert.equal(await ipc.call('import:extension',{sender:'w'},a),true);
  assert.deepEqual(installed,[[a,{session:'ws',extensionsPath:'wp'}]]);
  const error = console.error; console.error = () => {};
  try { assert.equal(await ipc.call('import:extension',{sender:'w'},b),false); } finally { console.error = error; }
});

test('Chromium import looks for Windows browsers under LOCALAPPDATA', () => {
  const dirs = [];
  const importer = load('main/data/importer.js',{fs:{existsSync:p=>{dirs.push(p);return false;}},os:{homedir:()=>'h'},electron:{},'../i18n':{},
    'electron-chrome-web-store':{}},{process:{platform:'win32',env:{LOCALAPPDATA:'L'}}});
  assert.deepEqual(importer.sources(),[]);
  assert.equal(dirs.length,3);
  assert.match(dirs[1],/Edge/);
});

test('Chromium import maps other roots, history limits, search terms and the old address tables', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'kona-import-more-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const profile = path.join(root,'.config','microsoft-edge','Default');
  fs.mkdirSync(profile,{recursive:true});
  fs.writeFileSync(path.join(profile,'Bookmarks'),'﻿'+JSON.stringify({roots:{
    bookmark_bar:{children:[{type:'url',url:'https://bar.test'},{type:'folder',children:[]}]},
    other:{children:[{type:'url',name:'Other',url:'https://other.test'}]},
    synced:{children:[]}}}));
  let rows = '';
  for (let i = 0; i < 700; i++) rows += `${i ? ',' : ''}(${i + 1},'https://h${i}.test','',${i % 3 ? i : 'NULL'},${13300000000000000 + i * 1000000},0)`;
  const history = new DatabaseSync(path.join(profile,'History'));
  try { history.exec(`CREATE TABLE urls(id,url,title,visit_count,last_visit_time,hidden); INSERT INTO urls VALUES ${rows};
    CREATE TABLE keyword_search_terms(url_id,term,normalized_term); INSERT INTO keyword_search_terms VALUES(5,'Cats','cats'),(6,'','x'),(7,'Dogs','dogs');`); } finally { history.close(); }
  const web = new DatabaseSync(path.join(profile,'Web Data'));
  try { web.exec(`CREATE TABLE autofill_profiles(guid,company_name,street_address,dependent_locality,city,state,zipcode,country_code,use_count);
    CREATE TABLE autofill_profile_names(guid,full_name); CREATE TABLE autofill_profile_emails(guid,email); CREATE TABLE autofill_profile_phones(guid,number);
    INSERT INTO autofill_profiles VALUES('a','Org','Main St\nSuite 4','Hood','City','ST','123','US',5),('b','','','','','','','',1);
    INSERT INTO autofill_profile_names VALUES('a','Ana Lima'); INSERT INTO autofill_profile_emails VALUES('a','a@x.test'); INSERT INTO autofill_profile_phones VALUES('a','555');`); } finally { web.close(); }
  const importer = load('main/data/importer.js',{fs,os:{homedir:()=>root,tmpdir:()=>root},electron:{app:{getLocale:()=>'pt-BR'}},'../i18n':{tl:s=>s},
    'node:sqlite':{DatabaseSync},'electron-chrome-web-store':{}},{process:{platform:'linux',pid:1,versions:{chrome:'1'}},fetch:async()=>({status:200})});
  const data = importer.read('edge:Default');
  assert.deepEqual(data.bookmarks.map(b=>b.title),['https://bar.test','Folder','Other favorites']);
  assert.equal(data.bookmarkCount,2);
  assert.equal(data.history.visits.length,600);
  assert.ok(data.history.visits.every(v=>v.n >= 1 && v.title === ''));
  assert.deepEqual(data.history.searches.map(s=>s.q).sort(),['Cats','Dogs']);
  assert.deepEqual(data.addresses.map(a=>[a.name,a.org,a.street,a.complement,a.neighborhood,a.tel,a.email]),[['Ana Lima','Org','Main St','Suite 4','Hood','555','a@x.test']]);
  assert.deepEqual(data.errors,[]);
  fs.rmSync(path.join(profile,'Web Data'));
  fs.writeFileSync(path.join(profile,'Web Data'),'not a database');
  fs.writeFileSync(path.join(profile,'History'),'not a database');
  const broken = importer.read('edge:Default');
  assert.deepEqual(broken.errors.map(e=>e.split(':')[0]),['history','addresses']);
  assert.deepEqual([broken.history.visits,broken.addresses],[[],[]]);
});

test('Chromium extension import keeps store extensions only, names them from preferences and reads the right locale', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'kona-import-ext2-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const profile = path.join(root,'.config','BraveSoftware','Brave-Browser','Default');
  const store = 'https://clients2.google.com/service/update2/crx';
  const id = c => c.repeat(32);
  const write = (extId,version,manifest,extra={}) => {
    const dir = path.join(profile,'Extensions',extId,version);
    fs.mkdirSync(dir,{recursive:true});
    if (manifest) fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));
    for (const [rel,body] of Object.entries(extra)) { fs.mkdirSync(path.dirname(path.join(dir,rel)),{recursive:true}); fs.writeFileSync(path.join(dir,rel),body); }
  };
  write(id('a'),'1.0',{name:'Old',update_url:store}); write(id('a'),'2.0',{name:'__MSG_n__',default_locale:'fr',update_url:store,icons:{16:'i16.png',128:'i128.png'}},
    {'_locales/pt_BR/messages.json':JSON.stringify({other:{message:'x'}}),'_locales/fr/messages.json':JSON.stringify({N:{message:'Nom'}})});
  write(id('b'),'1.0',{name:'Named',update_url:store}); write(id('c'),'1.0',{name:'Sideloaded',update_url:store}); write(id('d'),'1.0',{name:'No store',update_url:'https://x.test'});
  write(id('e'),'1.0',{name:'Gone',update_url:store}); fs.rmSync(path.join(profile,'Extensions',id('e'),'1.0','manifest.json'));
  write(id('f'),'1.0',{name:'__MSG_zzz__',update_url:store,icons:{256:'big.png'}});
  fs.writeFileSync(path.join(profile,'Secure Preferences'),JSON.stringify({extensions:{settings:{
    [id('b')]:{manifest:{name:'Pref name'},state:0},[id('c')]:{location:4},[id('a')]:{disable_reasons:0}}}}));
  const ipc = mockIpc();
  const image = {isEmpty:()=>false,resize:()=>({toDataURL:()=>'data:icon'})};
  const importer = load('main/data/importer.js',{fs,os:{homedir:()=>root,tmpdir:()=>root},electron:{app:{getLocale:()=>'pt-BR'},nativeImage:{createFromPath:()=>image}},'../i18n':{tl:s=>s},
    'node:sqlite':{DatabaseSync},'electron-chrome-web-store':{}},{process:{platform:'linux',pid:1,versions:{chrome:'1'}},
    fetch:async url => { if (url.includes(id('b'))) throw new Error('offline'); return {status:url.includes(id('a')) ? 404 : 200}; }});
  importer.registerImporter(ipc.handleUi,{});
  const data = await ipc.call('import:read',{},'brave:Default');
  assert.deepEqual(data.extensions.map(e=>[e.name,e.enabled,e.icon,e.available]),[['__MSG_zzz__',true,null,true],['Nom',true,'data:icon',false],['Pref name',false,null,null]]);
});
