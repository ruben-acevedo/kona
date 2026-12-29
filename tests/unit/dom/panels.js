'use strict';
// the sections on failures of the page "See why" opens, by the anchor GitHub gives its heading
const [SEE_WHY, SEE_WHY_COLOR, SEE_WHY_IMAGE, SEE_WHY_GUIDE] = [...require('node:fs').readFileSync(require.resolve('../../../docs/FONTS.md'), 'utf8').matchAll(/^## (.*\bfail\b.*)$/gm)]
  .map(([, heading]) => `https://github.com/ruben-acevedo/kona/blob/main/docs/FONTS.md#${heading.toLowerCase().replace(/[^\w\- ]/g, '').replace(/ /g, '-')}`);
module.exports = [
  ['Page menus show actions appropriate to the clicked content and dispatch spelling replacements', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId();
    const menu=params=>{fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'',pageURL:t.url,...params}});return ctx.items.map(x=>x.label);};
    const blank=menu({}).includes('Print…');
    const image=menu({mediaType:'image',srcURL:t.url,linkURL:t.url}).includes('Copy image');
    const video=menu({mediaType:'video',srcURL:t.url,mediaFlags:{isPaused:true}}).includes('Play');
    const suggestions=menu({isEditable:true,misspelledWord:'teh',dictionarySuggestions:['the']});
    runItem(suggestions.indexOf('the')); await Promise.resolve();
    return [blank,image,video,fixture.calls.find(c=>c[0]==='ctxDo').slice(2)];
  },[true,true,true,['replace',{x:10,y:20,word:'the'}]]],
  ['Identify font shows the font page with the menu still open, and drops an answer that comes late', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const open=async(params)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'a long selected sentence of text',pageURL:t.url,...params}});await tick();return ctx.items.map(x=>x.label);};
    const text=()=>dictEl.classList.contains('show')?[...dictEl.querySelectorAll('.on :is(dd, .cf-fail)')].map(x=>x.textContent):null;
    const choose=async(font)=>{defaults.ctxDo=font;runItem(ctx.items.findIndex(x=>x.label==='Identify font'));await tick();return text();};
    const field=(await open({isEditable:true})).includes('Identify font'), none=(await open({selectionText:' '})).includes('Identify font');
    const items=await open({linkURL:'https://x.test'}), below=items.indexOf('Identify font')-items.findIndex(x=>x?.startsWith('Search'));
    const asked=fixture.calls.some(c=>c[0]==='ctxDo'&&c[2]==='font');
    const named=await choose({name:'<b>Inter</b>',weight:600,size:18}), stays=ctx.open;
    const kept=await choose({name:'Other',weight:400,size:10}); // read once per menu
    await open({}); const plain=await choose({name:'Inter',weight:650,size:13.333});
    await open({}); const failed=await choose(null);
    const here=active(), count=tabs.length; dictEl.querySelector('.on .cd-more').click(); // "See why"
    const why=[dictEl.querySelector('.on .cd-more').textContent,tabs[tabs.indexOf(here)+1].url,tabs.length-count,active()===here,ctx.open]; closeTab(tabs[tabs.indexOf(here)+1].id);
    closeMenu(); const closed=text();
    await open({}); let late; defaults.ctxDo=new Promise(r=>{late=r;});
    runItem(ctx.items.findIndex(x=>x.label==='Identify font')); await tick(); closeMenu(); await open({});
    late({name:'Late',weight:400,size:16}); await tick(); const dropped=text();
    closeMenu(); delete defaults.ctxDo;
    return [field,none,below,asked,named,stays,kept[0],plain,failed,why,closed,dropped];
  },[false,false,1,false,['<b>Inter</b>','Semibold 600','18 px'],true,'<b>Inter</b>',['Inter','650','13.3 px'],['Couldn’t identify this font'],['See why',SEE_WHY,1,true,false],null,null]],
  ['The font page copies the name and the CSS without closing, and opens Google Fonts only for a font it has', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const read=async(font)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'a long selected sentence of text',pageURL:t.url}});defaults.ctxDo=font;runItem(ctx.items.findIndex(x=>x.label==='Identify font'));await tick();return [...pageEls.font.querySelectorAll('button')];};
    const copy=(b)=>{b.click();return fixture.calls.findLast(c=>c[0]==='clipboardWrite')[1];};
    const [name,css,...none]=await read({name:'A "B" \\ <i>C</i>',weight:650,size:13.333,google:null}), copied=[copy(name),copy(css)], stays=[ctx.open,$('#toast').textContent,none.length];
    const here=active(), count=tabs.length, google=(await read({name:'open sans',weight:400,size:16,google:'Open Sans'}))[2], before=tabs.length-count; google.click();
    const next=tabs[tabs.indexOf(here)+1], opened=[google.textContent,before,next.url,tabs.length-count,active()===here,ctx.open]; closeTab(next.id);
    delete defaults.ctxDo;
    return [copied,stays,opened];
  },[['A "B" \\ <i>C</i>','font-family: "A \\"B\\" \\\\ \\3c i>C\\3c /i>";\nfont-weight: 650;\nfont-size: 13.3px;'],[true,'Copied',0],['Google Fonts',0,'https://fonts.google.com/specimen/Open+Sans',1,true,false]]],
  ['Identify color is in every page menu but a field’s, reads once and copies without closing', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const open=async(params)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'',pageURL:t.url,...params}});await tick();return ctx.items.map(x=>x.label);};
    const reads=()=>fixture.calls.filter(c=>c[0]==='ctxDo'&&c[2]==='color').length, from=reads();
    const has=[]; for(const p of [{},{linkURL:'https://x.test'},{mediaType:'image',srcURL:t.url},{mediaType:'video',srcURL:t.url},{isEditable:true}]) has.push((await open(p)).filter(l=>l==='Identify color').length);
    const items=await open({selectionText:'a long selected sentence of text'}), below=items.indexOf('Identify color')-items.indexOf('Identify font'), once=items.filter(l=>l==='Identify color').length;
    const choose=async(rgb)=>{defaults.ctxDo=rgb;runItem(ctx.items.findIndex(x=>x.label==='Identify color'));await tick();};
    const tabsNow=()=>tabsEl.hidden?[]:Object.values(tabEls).filter(b=>!b.hidden).map(b=>b.textContent);
    const unread=reads()-from; await choose([255,0,0]); const withText=tabsNow();
    await open({}); await choose([102,51,153]); const alone=tabsNow();
    const values=[...pageEls.color.querySelectorAll('.cc-copy')].map(b=>b.dataset.copy);
    const copied=[]; for(const b of pageEls.color.querySelectorAll('.cc-copy')){b.click();copied.push(fixture.calls.findLast(c=>c[0]==='clipboardWrite')[1]);}
    const stays=[ctx.open,dictEl.classList.contains('show'),$('#toast').textContent]; const before=reads(); await choose([1,2,3]); const again=reads()-before;
    await open({}); await choose(null); const failed=[pageEls.color.querySelector('.cf-fail').textContent,pageEls.color.querySelector('.cd-more').dataset.url];
    closeMenu(); delete defaults.ctxDo;
    return [has,below,once,unread,withText,alone,values,copied.join()===values.join(),stays,again,failed];
  },[[1,1,1,1,0],1,1,0,['Font','Color'],[],['#663399','rgb(102, 51, 153)','hsl(270, 50%, 40%)','oklch(44.03% 0.1603 303.37)'],true,[true,true,'Copied'],0,['Couldn’t read this page',SEE_WHY_COLOR]]],
  ['Image info is in the menu of an image only, and shows what is known of it next to the color', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const open=async(params)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'',pageURL:t.url,mediaType:'image',srcURL:t.url,...params}});await tick();return ctx.items.filter(x=>x.label==='Image info').length;};
    const read=async(answer)=>{defaults.ctxDo=answer;runItem(ctx.items.findIndex(x=>x.label==='Image info'));await tick();return [...pageEls.image.querySelectorAll('dl > div')].map(d=>[...d.children].map(x=>x.textContent).join(': '));};
    const tabsNow=()=>tabsEl.hidden?[]:Object.values(tabEls).filter(b=>!b.hidden).map(b=>b.textContent);
    const has=[]; for(const p of [{mediaType:'none'},{mediaType:'video'},{mediaType:'canvas'},{linkURL:'https://x.test'},{srcURL:''}]) has.push(await open(p));
    await open(); const all=await read({real:[1920,1080],shown:[640,360],bytes:151552,format:'WebP'}), beside=tabsNow(), stays=ctx.open, heard=dictSay.textContent.includes('1920 × 1080');
    await open(); const some=await read({real:null,shown:[24,24],bytes:null,format:'SVG'});
    await open(); await read(null); const failed=[pageEls.image.querySelector('.cf-fail').textContent,pageEls.image.querySelector('.cd-more').dataset.url];
    await open({selectionText:'a long selected sentence of text'}); await read(null); const selected=tabsNow();
    await open({isEditable:true}); await read(null); const editable=tabsNow();
    closeMenu(); delete defaults.ctxDo;
    return [has,all,beside,stays,heard,some,failed,selected,editable];
  },[[0,0,0,1,1],['Real size: 1920 × 1080 px','Size on page: 640 × 360 px','File size: 148 KB','Format: WebP'],['Image','Color'],true,true,['Size on page: 24 × 24 px','Format: SVG'],['Couldn’t read this image',SEE_WHY_IMAGE],['Font','Image','Color'],[]]],
  ['The image page saves as the formats the file does not have, and tells how it went', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20)), notice=$('#toast');
    const read=async(answer)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'',pageURL:t.url,mediaType:'image',srcURL:t.url}});await tick();defaults.ctxDo=answer;runItem(ctx.items.findIndex(x=>x.label==='Image info'));await tick();return [...pageEls.image.querySelectorAll('[data-save]')];};
    const names=[]; for(const [format,bytes] of [['WebP',9],['PNG',9],['JPG',9],['SVG',9],[null,9],['WebP',null]]) names.push((await read({real:[4,2],shown:null,bytes,format})).map(b=>b.textContent).join());
    const told=[]; for(const saved of [true,false,null]){const [,jpg]=await read({real:[4,2],shown:null,bytes:9,format:'WebP'});notice.textContent='';defaults.ctxDo=saved;jpg.click();await tick();told.push([notice.textContent,ctx.open]);}
    const asked=fixture.calls.filter(c=>c[0]==='ctxDo').at(-1).slice(2); delete defaults.ctxDo;
    return [names,told,asked];
  },[['Save as PNG,Save as JPG','Save as JPG','Save as PNG','Save as PNG,Save as JPG','Save as PNG,Save as JPG',''],[['Image saved',false],['Couldn’t save this image',false],['',false]],['saveImage',{x:10,y:20,as:'jpg'}]]],
  ['The keyboard goes from the menu into the card and back, and reaches everything in it', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const open=async()=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'a long selected sentence of text',pageURL:t.url}});await tick();};
    const key=(k,shiftKey=false)=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,shiftKey,bubbles:true,cancelable:true}));
    const where=()=>{const a=document.activeElement;return a===menuEl?'menu':a.dataset.copy||a.title||a.textContent;};
    await open(); key('Tab'); const none=ctx.open; // no card: Tab closes the menu, as before
    await open(); let answer; defaults.ctxDo=new Promise(r=>{answer=r;}); setSel(ctx.items.findIndex(x=>x.label==='Identify color')); key('Enter'); await tick();
    key('Tab'); const pending=[ctx.open,where()]; answer([255,0,0]); await tick();
    const path=[]; for(let i=0;i<7;i++){key('Tab');path.push(where());}
    const item=ctx.items[ctx.sel].label; key('Tab'); key('Tab',true); const back=where(); key('Tab',true); const last=where(); // around, both ways
    defaults.ctxDo={name:'Inter',weight:400,size:16}; key('ArrowLeft'); await tick(); const left=[where(),dict.page]; key('ArrowRight'); await tick(); const right=[where(),dict.page];
    key('Tab'); key('Tab'); key('ArrowLeft'); const inside=[where(),dict.page];
    await open(); defaults.ctxDo=[255,0,0]; runItem(ctx.items.findIndex(x=>x.label==='Identify color')); await tick(); defaults.ctxDo=new Promise(r=>{answer=r;});
    key('ArrowLeft'); key('Tab',true); key('Tab',true); const waiting=where(); answer({name:'Inter',weight:400,size:16}); await tick(); const arrived=where(); // the button leaves with its page
    key('Escape'); const closed=[ctx.open,dictEl.classList.contains('show')];
    closeMenu(); showMenu([{label:'One',run(){}}],10,10); key('Tab'); const other=ctx.open; // a menu without a card
    closeMenu(); delete defaults.ctxDo;
    return [none,other,pending,path,item,back,last,left,right,inside,waiting,arrived,closed];
  },[false,false,[true,'menu'],['#FF0000','Choose another point','rgb(255, 0, 0)','hsl(0, 100%, 50%)','oklch(62.8% 0.2577 29.23)','Color','menu'],'Identify color','menu','Color',['Font','font'],['Color','color'],['Font','font'],'oklch(62.8% 0.2577 29.23)','Font',[false,false]]],
  ['The color page of selected text: two colors to choose from, their contrast and a color that passes', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const read=async(answer)=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'a long selected sentence of text',pageURL:t.url}});await tick();defaults.ctxDo=answer;runItem(ctx.items.findIndex(x=>x.label==='Identify color'));await tick();};
    const pixels=(...colors)=>Uint8Array.from(colors.flatMap(c=>Array(50).fill(c).flat()));
    const shown=()=>[...pageEls.color.querySelectorAll('.cc-formats .cc-value')].filter(e=>e.checkVisibility()).map(e=>e.textContent).slice(0,2);
    const line=()=>pageEls.color.querySelector('.cc-contrast').innerText.replace(/\s+/g,' ').trim();
    const pressed=()=>[...pageEls.color.querySelectorAll('.cc-side')].map(b=>b.textContent+' '+b.ariaPressed);
    await read({color:'rgb(119, 119, 119)',opacity:1,large:false,pixels:pixels([255,255,255])});
    const text=[pressed(),shown(),line(),pageEls.color.querySelector('.cc-try .cc-copy').dataset.copy], heard=dictSay.textContent.includes('4.47');
    const side=pageEls.color.querySelector('[data-side=back]'); side.focus(); side.click(); const back=[pressed(),shown(),dictSay.textContent.includes('#FFFFFF'),document.activeElement===side,ctx.open];
    await read({color:'oklch(0 0 0 / 0.5)',opacity:.5,large:false,pixels:pixels([255,255,255])}); const faded=[shown()[0],line(),pageEls.color.querySelector('.cc-try')]; // its color changed, it would still be faded
    await read({color:'rgb(0, 0, 0)',opacity:1,large:false,pixels:pixels([255,255,255],[255,255,255],[200,200,200])}); const even=[line(),pageEls.color.querySelector('.cc-try')];
    await read({color:'rgb(0, 0, 0)',opacity:1,large:false,pixels:pixels([255,255,255],[255,255,255],[130,130,130])}); const varied=[line(),pageEls.color.querySelector('.cc-try')];
    await read({point:[1,2,3]}); const none=[pageEls.color.querySelector('.cc-value').textContent,line(),!!pageEls.color.querySelector('.cc-pair')];
    let late; await read(new Promise(r=>{late=r;})); await read([1,2,3]); late([9,9,9]); await tick(); const kept=pageEls.color.querySelector('.cc-value').textContent; // the answer to a menu already closed
    closeMenu(); delete defaults.ctxDo;
    return [text,heard,back,faded,even,varied,none,kept];
  },[[['Text true','Background false'],['#777777','rgb(119, 119, 119)'],'Contrast 4.47 Low','#767676'],true,[['Text false','Background true'],['#FFFFFF','rgb(255, 255, 255)'],true,true,true],['#BFBFBF','Contrast 1.83 Low',null],['Contrast 12.55 Excellent',null],['Contrast 5.46 Good Background varies',null],['#010203','Couldn’t measure the contrast of this text',false],'#010203']],
  ['The loupe aims by mouse and arrows on a still page, and brings back the card with the color chosen or as it was', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20)), k=devicePixelRatio;
    // every pixel tells its place, in BGRA
    const w=300,h=200,data=new Uint8Array(w*h*4); for(let i=0;i<w*h;i++) data.set([7,Math.floor(i/w),i%w%256,255],i*4);
    const open=async()=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:50/k,y:60/k,selectionText:'',pageURL:t.url}});await tick();defaults.ctxDo=[255,0,0];runItem(ctx.items.findIndex(x=>x.label==='Identify color'));await tick();defaults.ctxDo={width:w,height:h,data};};
    const aimNow=async()=>{pageEls.color.querySelector('.cc-aim').click();await tick();};
    const key=(key,shiftKey=false,repeat=false)=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,shiftKey,repeat,bubbles:true,cancelable:true}));
    const hex=()=>loupeHex.textContent, value=()=>pageEls.color.querySelector('.cc-value').textContent, seen=e=>e.checkVisibility({checkVisibilityCSS:true});
    const copies=()=>fixture.calls.filter(c=>c[0]==='clipboardWrite').length, before=copies();
    await open(); await aimNow(); const start=[hex(),seen(loupeEl),seen(menuEl),seen(dictEl),document.activeElement===loupeEl];
    key('ArrowRight'); key('ArrowDown',true); const moved=[hex(),dictSay.textContent]; for(let i=0;i<20;i++) key('ArrowLeft',true); const edge=hex();
    key('Escape'); const back=[value(),seen(loupeEl),seen(menuEl),seen(dictEl),ctx.open];
    await aimNow(); key('ArrowUp'); key('Enter'); const chosen=[value(),seen(loupeEl),seen(menuEl),seen(dictEl),ctx.open,tabsEl.hidden,document.activeElement.dataset.copy,copies()-before];
    key('Escape'); const closed=[ctx.open,dictEl.classList.contains('show')];
    await open(); await aimNow(); const r=loupeEl.getBoundingClientRect(), mouse=(type,x,y)=>loupeEl.dispatchEvent(new MouseEvent(type,{clientX:r.left+(x+.5)/k,clientY:r.top+(y+.5)/k,bubbles:true,cancelable:true}));
    mouse('mousemove',200,100); const first=hex(); mouse('mousemove',201,100); const second=hex(); mouse('mousedown',30,40); mouse('click',30,40); const clicked=value();
    await aimNow(); mouse('mousemove',90,90); mouse('mousemove',91,90); key('ArrowRight'); mouse('click',91,90); const nudged=value(); // what the lens shows, not what is under the pointer
    // a second click at the same spot (double click) is caught before the page and keeps the card open
    const pt=(x,y)=>({clientX:r.left+(x+.5)/k,clientY:r.top+(y+.5)/k,bubbles:true,cancelable:true});
    const shield=$('#loupe-shield'), caught=!!shield&&!shield.hidden;
    if(caught){shield.dispatchEvent(new MouseEvent('mousedown',{...pt(91,90),button:0}));shield.dispatchEvent(new MouseEvent('click',{...pt(91,90),button:0}));shield.dispatchEvent(new MouseEvent('dblclick',{...pt(91,90),button:0}));}
    const afterDbl=[caught,ctx.open,seen(dictEl),!!shield&&shield.hidden];
    // hovering pen keeps an arrow nudge; a pen or finger tapping without hovering aims at the tap
    const pen=(type,x,y,pointerType='pen')=>loupeEl.dispatchEvent(new PointerEvent(type,{...pt(x,y),pointerType}));
    await aimNow(); pen('pointermove',90,90); pen('pointermove',91,90); key('ArrowRight'); pen('pointerdown',91,90); pen('click',91,90); const penNudged=value();
    await aimNow(); pen('pointerdown',30,40); mouse('mousemove',30,40); pen('click',30,40); const penTap=value();
    await aimNow(); pen('click',40,50,'touch'); const finger=value();
    await aimNow(); key('Enter',false,true); const held=[seen(loupeEl),(key('Enter'),!key('Enter',false,true))];
    await open(); let slow; defaults.ctxDo=new Promise(r=>{slow=r;}); await aimNow(); chooseTab('font'); slow({width:w,height:h,data}); await tick(); const turned=seen(loupeEl);
    const gone=[]; for(const leave of [()=>dispatchEvent(new Event('resize')),()=>newTab('https://other.test',false),()=>closeMenu()]){activate(t.id);await open();await aimNow();const on=seen(loupeEl);leave();gone.push([on,seen(loupeEl),ctx.open,dictEl.classList.contains('show'),stillEl.width]);}
    activate(t.id); await open(); defaults.ctxDo=null; await aimNow(); const failed=[$('#toast').textContent,seen(loupeEl),seen(dictEl)];
    let late; defaults.ctxDo=new Promise(r=>{late=r;}); await aimNow(); closeMenu(); late({width:w,height:h,data}); await tick(); const dropped=seen(loupeEl);
    closeMenu(); delete defaults.ctxDo;
    return [start,moved,edge,back,chosen,closed,first,second,clicked,nudged,afterDbl,penNudged,penTap,finger,held,turned,gone,failed,dropped];
  },[['#323C07',true,false,false,true],['#334607','#334607'],'#004607',['#FF0000',false,true,true,true],['#323B07',false,false,true,true,true,'#323B07',0],[false,false],'#323C07','#C96407','#1E2807','#5C5A07',[true,true,true,true],'#5C5A07','#1E2807','#283207',[true,true],false,[[true,false,false,false,0],[true,false,false,false,0],[true,false,false,false,0]],['Couldn’t read this pageSee why',false,true],false]],
  ['The buttons of the screenshot layer: Tab goes around them, a press copies the visible or the full page, and leaving them closes it', async () => {
    const tick=(ms=20)=>new Promise(r=>setTimeout(r,ms)), asked=()=>fixture.calls.filter(c=>c[0]==='ctxDo'&&c[2]==='capture').map(c=>c[3]);
    const t=newTab('https://page.test',false); t.pending=null; for(const e of $$('.sheet.show')) e.classList.remove('show'); t.wv.getBoundingClientRect=()=>new DOMRect(0,50,800,600);
    defaults.ctxDo={cut:false};
    const key=(k,shiftKey=false)=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,shiftKey,bubbles:true,cancelable:true})), at=()=>[shotEl,shotVisible,shotFull].indexOf(document.activeElement);
    shortcut('s',true); const names=[shotVisible.textContent,shotFull.textContent], around=[at()];
    for(const back of [false,false,false,true,true]){key('Tab',back);around.push(at());} const open=!shotEl.hidden;
    const space=key(' ')&&!shotEl.hidden; // left for the button to be pressed with
    shotVisible.click(); shotFull.click(); await tick(); const visible=[asked().at(-1).page,asked().length,shotEl.hidden]; // the second one comes while it is busy
    defaults.ctxDo={cut:true}; shortcut('s',true); key('Tab',true); const last=at();
    shotFull.dispatchEvent(new PointerEvent('pointerdown',{button:0,bubbles:true})); const pressed=shot.from;
    shotFull.click(); await tick(); const full=[asked().at(-1).page,shotEl.hidden,$('#toast').textContent];
    shortcut('s',true); key('Tab'); key('Enter'); shotVisible.click(); await tick(); const held=[shotEl.hidden]; dispatchEvent(new KeyboardEvent('keyup',{key:'Enter'})); await tick(); held.push(shotEl.hidden); // Enter held down stays out of the page
    shortcut('s',true); key('Tab'); key('Escape'); const escaped=shotEl.hidden;
    const out=(relatedTarget)=>{shotVisible.dispatchEvent(new FocusEvent('focusout',{relatedTarget,bubbles:true}));return shotEl.hidden;}; // this window has no focus to lose
    shortcut('s',true); key('Tab'); const left=[out(shotFull),out(null)];
    delete defaults.ctxDo;
    return [names,around,open,space,visible,last,pressed,full,held,escaped,left];
  },[['Visible page','Full page'],[0,1,2,1,2,1],true,true,['visible',1,true],2,null,['full',true,'Page too long: the image was cut'],[false,true],true,[false,true]]],
  ['A quote card cleans its text, counts what a person sees and asks for less instead of cutting', async () => {
    const clean=['  a \t b\u00a0 c  ','one\r\n\r\n \n\n two\nthree  \n','so\u00adft\u0007','\u200b \n '].map(quoteText);
    const wait=()=>new Promise(r=>setTimeout(r,20)), said=async(text,cut=false)=>{await openQuote(quoteText(text),{title:'T',url:'https://x.test/',cut});const got=quoteCanvas.hidden?$('#quote-long').textContent.match(/too long|too many lines/)[0]:'card';closeQuote();await wait();return got;};
    const got=[]; for(const x of ['a'.repeat(400),'a'.repeat(401),'👩🏽‍❤️‍💋‍👨🏽'.repeat(200),'verse\n\n'.repeat(13),'a\n'.repeat(60)]) got.push(await said(x));
    const from=performance.now(); quoteText('x'+'\u200b'.repeat(19990)+'x'); const quick=performance.now()-from<60;
    return [clean,got,await said('a',true),quick];
  },[['a b c','one\n\ntwo\nthree','soft',''],['card','too long','card','card','too many lines'],'too long',true]],
  ['A line of a quote card keeps the punctuation at its ends on the side it has in its paragraph', () => {
    const text='He said القراءة سفر، بلا عجلة، كما قال أحدهم، في كتاب قديم، عن السفر، والقراءة، والحياة and left.', {lines}=layQuote({text,title:'T',host:'x.test'}), marks=lines.filter(l=>l.quote).map(l=>[l.drawn.startsWith('\u061c'),/[\u200e\u061c]$/.exec(l.drawn)?.[0],l.rtl]);
    return [marks.length>2,marks[0],marks[1],marks.at(-1)[1],lines.at(-1).drawn];
  },[true,[false,'\u061c',false],[true,'\u061c',false],null,'x.test']],
  ['The letters of a quote card fit their text, all of it, inside the margins, with the title in two lines at most', () => {
    const lay=(text,title='A title',host='x.test')=>layQuote({text,title,host}), same=(card,text)=>card.lines.filter(l=>l.quote).map(l=>l.text).join('').replace(/\s/g,'')===text.replace(/\s/g,'');
    const words='Words of a passage that somebody chose to share. '.repeat(9).slice(0,400).trim(), tall=(words.slice(0,190)+'\n\n'+words.slice(190,398)).trim();
    const texts=['Short.',words,tall,'https://a.test/'+'x'.repeat(385),'これは長い文章です。'.repeat(40),'مرحبا بالعالم '.repeat(20).trim()], cards=texts.map(x=>lay(x));
    const inside=cards.map((c,i)=>same(c,texts[i])&&c.lines.every(l=>l.x>=87&&l.x+l.width<=993&&l.y>88&&l.y<992));
    const apart=cards.every(c=>{const q=c.lines.filter(l=>l.quote),s=c.lines.filter(l=>!l.quote);return s[0].y-q.at(-1).y>=52;});
    const title=(x)=>lay('Hi',x).lines.filter(l=>!l.quote).map(l=>l.text), longTitle=title('A very long title '.repeat(30)), host=lay('Hi','T','a'.repeat(60)+'.'+'b'.repeat(60)+'.example.com').lines.at(-1).text;
    return [cards[0].size,cards[1].size<cards[0].size&&cards[1].size>=40,inside,apart,longTitle.length,longTitle[1].endsWith('…'),title(''),host.startsWith('…')&&host.endsWith('.example.com'),cards[5].lines[0].rtl,cards[0].lines[0].rtl];
  },[124,true,[true,true,true,true,true,true],true,3,true,['x.test'],true,true,false]],
  ['Quote card: offered for selected text of a web page, in private too, drawn as it is copied, and it keeps the keyboard', async () => {
    const wait=(ms=60)=>new Promise(r=>setTimeout(r,ms)), t=newTab('https://www.page.test/a',false), id=t.wv.getWebContentsId(); t.title='The page';
    const menu=params=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'A  passage\n\nof text',pageURL:t.url,...params}});return ctx.items.map(x=>x.label);};
    const pick=async(params)=>{runItem(menu(params).indexOf('Create quote card'));await wait(200);}, sheet=$('#quote-sheet'), open=()=>sheet.classList.contains('show'), n=(k)=>fixture.calls.filter(c=>c[0]===k), px=()=>[...quoteCanvas.getContext('2d').getImageData(5,5,1,1).data];
    const items=menu({}), place=items[items.indexOf('Create quote card')-1], none=[menu({isEditable:true}),menu({selectionText:' \u200b'})].map(x=>x.includes('Create quote card'));
    library.private='kona-private-'+'0'.repeat(12); const hidden=menu({}), priv=[hidden.includes('Highlight'),hidden.includes('Create quote card')]; library.private=null;
    t.url='file:///x.html'; none.push(menu({}).includes('Create quote card')); t.url='https://www.page.test/a';
    try {
      await pick({}); const shown=[open(),document.activeElement===$('#quote-copy'),quoteCanvas.width,quoteCanvas.height,quoteCanvas.getAttribute('aria-label')], first=px(), pressed=()=>$$('#quote-tone button').map(b=>b.ariaPressed);
      const before=pressed(); $$('#quote-tone button').find(b=>b.ariaPressed==='false').click(); const other=px(), after=pressed();
      defaults.quoteCopy=false; $('#quote-copy').click(); await wait(); const failed=[open(),$('#toast').textContent];
      defaults.quoteCopy=true; $('#quote-copy').click(); await wait(); const sent=n('quoteCopy').at(-1)[1], image=await createImageBitmap(new Blob([sent])), copied=[open(),$('#toast').textContent,image.width,image.height];
      await pick({}); const again=px().join()===first.join();
      defaults.quoteSave=null; $('#quote-save').click(); await wait(); const gaveUp=open(); defaults.quoteSave=true; $('#quote-save').click(); await wait(); const saved=[open(),n('quoteSave').at(-1)[2]];
      await pick({selectionText:'a'.repeat(500)}); const long=[open(),quoteCanvas.hidden,$('#quote-foot').hidden,!$('#quote-long').hidden,document.activeElement===$('#quote-close')];
      $('#perm-sheet').classList.add('show'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); long.push(open()); $('#perm-sheet').classList.remove('show'); // what is over it goes first
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); long.push(open(),quoteCanvas.width);
      await pick({}); const enter=(type)=>$('#quote-close').dispatchEvent(new KeyboardEvent(type,{key:'Enter',bubbles:true,cancelable:true})); enter('keydown'); $('#quote-close').click(); await wait(); const held=[open()]; enter('keyup'); await wait(); held.push(open());
      return [held,place,none,priv,shown,[...new Set([first,other].map(c=>c.join()))].sort(),before.join()!==after.join(),failed,copied,again,gaveUp,saved,long];
    } finally { delete defaults.quoteCopy; delete defaults.quoteSave; closeQuote(); }
  },[[true,false],'Add comment…',[false,false,false],[false,true],[true,true,1080,1080,'Quote card: A passage\n\nof text'],['22,22,24,255','255,255,255,255'],true,[true,'Couldn’t copy this image'],[false,'Image copied',1080,1080],true,true,[false,'https://www.page.test/a'],[true,true,true,true,true,true,false,0]]],
  ['A quote card in every style and format: letters above 4.5:1 inside the margins, on any site and photo', async () => {
    const wait=(ms=30)=>new Promise(r=>setTimeout(r,ms)), was={...settings}, lum=(c)=>lightOf(c), page={title:'A title',url:'https://x.test/a'};
    const flat=(c)=>{const e=document.createElement('canvas');e.width=e.height=8;const x=e.getContext('2d');x.fillStyle=c;x.fillRect(0,0,8,8);return e.toDataURL();};
    const pick=async(key,value)=>{$(`#quote-${key} [data-${key}=${value}]`).click();for(let i=0;i<40;i++){await wait();if($(`#quote-${key} [data-${key}=${value}]`).ariaPressed==='true')return;}};
    /* what is behind the letters, between them and the edge of their box, against the letters */
    const look=()=>{const cx=quoteCanvas.getContext('2d'),{width:w,height:h}=quoteCanvas,s=quote.card.sheet,at=(x,y)=>[...cx.getImageData(x,y,1,1).data].slice(0,3),ink=[1,3,5].map(i=>parseInt(cx.fillStyle.slice(i,i+2),16));
      const backs=[at(s.x+50,s.y+s.height/2),at(s.x+s.width-50,s.y+50),at(s.x+50,s.y+s.height-20)]; return {size:`${w}x${h}`,ratio:Math.min(...backs.map(b=>ratioOf(lum(b),lum(ink)))),inside:quote.card.lines.every(l=>l.x>=s.x+60&&l.x+l.width<=s.x+s.width-60&&l.y>s.y+60&&l.y<s.y+s.height-20)};};
    const got=[], sizes=new Set();
    try {
      for (const color of ['#ffffff','#000000','#f6e7c1','#12324a','#e4572e','#777777','#767676']) { await openQuote('A passage to share.',{...page,color}); await pick('style','site'); for (const f of ['square','tall']) { await pick('format',f); const l=look(); got.push(l.ratio>=4.5&&l.inside); sizes.add(l.size); } closeQuote(); }
      settings.wallpaper='image';
      for (const [photo,tone] of [['#fff','dark'],['#000','dark'],['#fff','light'],['#000','light'],['#00f','light'],['#ff0','dark']]) { Object.assign(settings,{customImage:flat(photo),customImageTone:tone}); await openQuote('A passage to share. '.repeat(20).slice(0,400),{...page}); await pick('style','wall'); for (const f of ['square','tall']) { await pick('format',f); const l=look(); got.push(l.ratio>=4.5&&l.inside); } closeQuote(); }
      Object.assign(settings,{customImage:'data:image/png;base64,broken',customImageTone:isDark?'light':'dark'}); await openQuote('Short.',page); await pick('style','wall'); const instead=await quote.wall, fallback=[!!instead.image,instead.tone===(isDark?'dark':'light')]; closeQuote();
      return [got.length,got.every(Boolean),[...sizes].sort(),fallback];
    } finally { closeQuote(); for(const k of Object.keys(settings)) if(!(k in was)) delete settings[k]; Object.assign(settings,was); saveSettings(); }
  },[26,true,['1080x1080','1080x1920'],[true,true]]],
  ['A quote card: what fits plain fits on the sheet of a photo, and one that takes long never opens over another tab', async () => {
    const refused=[]; for (const title of ['','Short','A title that is one line on a plain card but two lines on it','A very long title '.repeat(12)]) for (let n=28;n<=42;n++) { const o={text:Array(n).fill('A verse.').join('\n'),title,host:'x.test'}; if (layQuote(o)&&!layQuote({...o,style:'wall'})) refused.push([title.length,n]); }
    const was=active(), other=newTab('https://other.test',false), mine=newTab('https://x.test',false), page={title:'T',url:'https://x.test/'}, open=()=>quoteSheet.classList.contains('show'); let answer;
    try {
      const opening=openQuote('Hi',{...page,font:()=>new Promise(r=>{answer=r;})}); activate(other.id); answer(null); await opening; const away=open();
      await openQuote('Hi',page); const here=[open(),quote.wall]; closeQuote(); return [refused,away,here];
    } finally { closeQuote(); if (was) activate(was.id); }
  },[[],false,[true,null]]],
  ['A quote card remembers its style and format, but not from a private window, and lets go of the page’s font', async () => {
    const wait=(ms=60)=>new Promise(r=>setTimeout(r,ms)), was=settings.quoteCard, page={title:'T',url:'https://x.test/'}, saved=()=>JSON.parse(localStorage.getItem(profileKey('settings'))||'{}').quoteCard;
    const on=()=>$$('#quote-sheet .seg button').filter(b=>b.ariaPressed==='true'&&b.checkVisibility()).map(b=>Object.values(b.dataset)[0]).join();
    const press=async(key,value)=>{$(`#quote-${key} [data-${key}=${value}]`).click();await wait();};
    const inter=await (await fetch('../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).arrayBuffer(), files=[{data:new Uint8Array(inter),weight:'100 900',style:'normal',stretch:'normal',unicodeRange:'U+0-FF'}];
    const drawn=()=>quote.card.lines.find(l=>l.quote).font;
    try {
      settings.quoteCard={style:'neutral',format:'square'}; await openQuote('Hi',page); const first=on();
      await press('style','site'); await press('format','tall'); const chosen=[on(),saved()]; closeQuote();
      await openQuote('Hi',{...page,font:async()=>({family:'Brand',weight:700,italic:true,stretch:80,files})}); const again=[on(),drawn().includes('italic 700')&&drawn().includes('Kona quote'),[...document.fonts].some(f=>/Kona quote/.test(f.family))]; closeQuote(); again.push([...document.fonts].some(f=>/Kona quote/.test(f.family)));
      const fonts=[]; for (const font of [async()=>({family:'A "b"',weight:400,files:[{data:new Uint8Array([1,2]),weight:'x'}]}),async()=>null,async()=>{throw new Error('gone');}]) { await openQuote('Hi',{...page,font}); fonts.push(drawn().includes('A \\"b\\"'),drawn().includes('Inter')); closeQuote(); }
      library.private='kona-private-'+'0'.repeat(12); await openQuote('Hi',page); const start=on(); await press('style','neutral'); await press('format','square'); const priv=[start,on(),settings.quoteCard.style,saved().style]; closeQuote();
      return [first,chosen,again,fonts,priv];
    } finally { library.private=null; closeQuote(); settings.quoteCard=was; saveSettings(); }
  },['neutral,square,'+'dark',['site,tall',{style:'site',format:'tall'}],['site,tall',true,true,false],[true,true,false,true,false,true],['site,tall','neutral,square,dark','site','site']]],
  ['A quote card draws narrow letters as wide as it measured them, from the first line on', async () => {
    const was=settings.quoteCard, inter=new Uint8Array(await (await fetch('../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).arrayBuffer());
    const files=[['900','condensed'],['100','normal']].map(([weight,stretch])=>({data:inter,weight,style:'normal',stretch,unicodeRange:'U+0-FF'})); // two widths told apart by their weight
    try {
      settings.quoteCard={style:'neutral',format:'square'}; await openQuote('mmmmmmmm\nmmmmmmmm',{title:'T',url:'https://x.test/',font:async()=>({family:'Brand',weight:400,italic:false,stretch:80,files})});
      const cx=quoteCanvas.getContext('2d'), [r]=cx.getImageData(0,0,1,1).data;
      return quote.card.lines.filter(l=>l.quote).map(l=>{const d=cx.getImageData(0,Math.round(l.y)-8,1080,1).data;let right=0;for(let x=0;x<1080;x++)if(Math.abs(d[x*4]-r)>100)right=x;return Math.abs(l.x+l.width-right)<20;});
    } finally { closeQuote(); settings.quoteCard=was; saveSettings(); }
  },[true,true]],
  ['The thumbnail of a screenshot: it stays while in use, saves with a press, starts a drag, and the next capture takes its place', async () => {
    const later=setTimeout, never=clearTimeout, wait=(ms=20)=>new Promise(r=>later(r,ms)), n=(name)=>fixture.calls.filter(c=>c[0]===name).length, shown=()=>!thumbEl.hidden;
    const t=newTab('https://page.test',false); t.pending=null; for(const e of $$('.sheet.show')) e.classList.remove('show'); t.wv.getBoundingClientRect=()=>new DOMRect(0,50,800,600);
    let due=null; window.setTimeout=(fn,ms,...a)=>ms===6000?(due=fn,-1):later(fn,ms,...a); window.clearTimeout=id=>{if(id===-1) due=null; else never(id);}; const pass=()=>{const fn=due;due=null;fn?.();};
    const point=(type)=>thumbEl.dispatchEvent(new PointerEvent(type)), key=(k)=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
    defaults.ctxDo={cut:false,thumb:'data:image/gif;base64,R0lGODlhAQABAAAAACw='};
    const shoot=async(detail=1)=>{shortcut('s',true);shotVisible.focus();const under=shown();shotVisible.dispatchEvent(new MouseEvent('click',{detail,bubbles:true}));await wait();return under;};
    try {
      await shoot(); const first=[shown(),document.activeElement===thumbSave,thumbEl.ariaLabel.startsWith('Screenshot'),thumbSave.textContent]; pass(); first.push(shown(),n('shotForget'));
      await shoot(); point('pointerenter'); pass(); const over=[shown()]; point('pointerleave'); over.push(!!due); pass(); over.push(shown());
      await shoot(0); const focus=[document.activeElement===thumbSave]; pass(); focus.push(shown()); key('Escape'); focus.push(shown());
      await shoot(); const next=[await shoot(),shown()];
      defaults.shotDrag=true; defaults.shotSave=null; thumbSave.click(); await wait(); const gaveUp=shown(); defaults.shotSave=false; thumbSave.click(); await wait(); const failed=[shown(),$('#toast').textContent];
      let saved; defaults.shotSave=new Promise(r=>{saved=r;}); const asked=n('shotSave'); thumbSave.click(); thumbSave.click(); pass(); const saving=[shown(),n('shotSave')-asked]; saved(true); await wait(); saving.push(shown(),$('#toast').textContent);
      defaults.shotSave=true; await shoot(0); const enter=(repeat)=>thumbSave.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',repeat,bubbles:true,cancelable:true})), held=[enter(false),enter(true)]; thumbSave.click(); await wait(); held.push(shown(),document.activeElement===thumbSave); dispatchEvent(new KeyboardEvent('keyup',{key:'Enter'})); await wait(); held.push(shown()); // Enter held down stays out of the page
      let slow; defaults.shotSave=new Promise(r=>{slow=r;}); await shoot(); thumbSave.click(); await shoot(); const kept=n('shotForget'); slow(true); await wait(); const slowly=[shown(),n('shotForget')-kept]; // the one before was still being written
      const down=new MouseEvent('mousedown',{bubbles:true,cancelable:true}); thumbSave.dispatchEvent(down); slowly.push(down.defaultPrevented);
      await shoot(); const drag=new DragEvent('dragstart',{bubbles:true,cancelable:true}); point('pointerenter'); thumbImg.dispatchEvent(drag); await wait(); const dragged=[drag.defaultPrevented,n('shotDrag'),shown()]; pass(); dragged.push(shown());
      return [first,over,focus,next,gaveUp,failed,saving,held,slowly,dragged];
    } finally { window.setTimeout=later; window.clearTimeout=never; closeThumb(); delete defaults.ctxDo; delete defaults.shotSave; delete defaults.shotDrag; }
  },[[true,false,true,'Save',false,1],[true,true,false],[true,true,false],[false,true],true,[true,'Couldn’t save this image'],[true,1,false,'Image saved'],[true,false,true,true,false],[true,0,true],[true,1,true,false]]],
  ['The screenshot layer: a click takes the element, a drag takes an area whichever way it goes, and leaving takes nothing', async () => {
    const tick=(ms=20)=>new Promise(r=>setTimeout(r,ms)), k=devicePixelRatio, asked=()=>fixture.calls.filter(c=>c[0]==='ctxDo'&&c[2]==='capture').map(c=>c[3]);
    const t=newTab('https://page.test',false); $('#profile-sheet').classList.add('show'); shortcut('s',true); const start=[shotEl.hidden]; // under a window of Kona's own
    t.pending=null; for(const e of $$('.sheet.show')) e.classList.remove('show'); activate(tabs.find(x=>x.url===START).id); shortcut('s',true); start.push(shotEl.hidden); activate(t.id); // and on the new tab
    defaults.ctxDo={box:{x:10*k,y:20*k,width:30*k,height:40*k},scroll:'0,0'};
    t.wv.getBoundingClientRect=()=>new DOMRect(0,50,800,600);
    const at=(type,x,y,button=0)=>{const r=shotEl.getBoundingClientRect();shotEl.dispatchEvent(new PointerEvent(type,{clientX:r.left+x,clientY:r.top+y,button:type==='pointermove'?-1:button,bubbles:true}));};
    const capture=shotEl.setPointerCapture; shotEl.setPointerCapture=()=>{}; // these pointers aren't real
    const drag=async(a,b)=>{shortcut('s',true);at('pointerdown',...a);at('pointermove',...b);const size=shotSize.textContent;at('pointerup',...b);await tick();return [size===`${100*k} × ${50*k}`,...Object.values(asked().at(-1).area).map(v=>v/k),shotEl.hidden];};
    shortcut('s',true); const open=[shotEl.hidden,document.activeElement===shotEl]; at('pointermove',15,25); await tick(80); const aimed=[shotBox.hidden,shotBox.style.left,shotBox.style.width,shotSize.hidden];
    at('pointerdown',15,25); at('pointermove',18,26); at('pointerup',18,26); await tick(); const click=[asked().at(-1).x,asked().at(-1).y,asked().at(-1).area===undefined,shotEl.hidden,$('#toast').textContent];
    const ways=[await drag([100,80],[200,130]),await drag([200,130],[100,80]),await drag([200,80],[100,130]),await drag([100,130],[200,80])];
    const n=asked().length; shortcut('s',true); at('pointerdown',50,50); at('pointermove',90,90); shotEl.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); at('pointerup',90,90); await tick(); const escaped=[shotEl.hidden,asked().length-n];
    shortcut('s',true); at('pointerdown',50,50); at('pointermove',90,90); at('pointerup',90,90,2); at('pointermove',120,120); await tick(); const chord=[shot.from,shot.area,shotEl.hidden,asked().length-n]; closeShot(); // the right button let go last
    defaults.ctxDo=null; shortcut('s',true); at('pointerdown',50,50); at('pointerup',50,50); await tick(); const failed=$('#toast').textContent;
    let late; defaults.ctxDo=new Promise(r=>{late=r;}); shortcut('s',true); at('pointerdown',50,50); at('pointerup',50,50); $('#toast').textContent=''; newTab('https://other.test',false); late({cut:false}); await tick(); const left=[shotEl.hidden,$('#toast').textContent];
    delete defaults.ctxDo; shotEl.setPointerCapture=capture;
    return [start,open,aimed,click,ways,escaped,chord,failed,left];
  },[[true,true],[false,true],[false,'10px','30px',true],[15,25,true,true,'Screenshot copied'],[[true,100,80,100,50,true],[true,100,80,100,50,true],[true,100,80,100,50,true],[true,100,80,100,50,true]],[true,0],[null,null,false,0],'Couldn’t capture this page',[true,'']]],
  ['The card adds a tab for the definition, ends on the last one chosen, and the highlight bar stays away', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=()=>new Promise(r=>setTimeout(r,20));
    const word=async()=>{closeMenu();fixture.emit('ctx:page',{id,params:{x:10,y:innerHeight-40,selectionText:'lava',pageURL:t.url}});await tick();};
    const key=k=>menuEl.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
    const now=()=>[dictEl.classList.contains('show')&&!tabsEl.hidden, dictEl.querySelector('[aria-selected=true]').textContent, dictEl.querySelector('.on').id];
    const bar=()=>{fixture.emit('notes:page',{id,sel:{x:10,y:200,w:40,h:20}});return noteBar.classList.contains('show');};
    let define, font; innerHeight=900; settings.smartAnswers=true; // the view has no window, hence no height
    t.url='https://page.test';
    defaults.smartDefine=new Promise(r=>{define=r;}); defaults.ctxDo=new Promise(r=>{font=r;});
    const before=bar(); await word(); const hidden=!noteBar.classList.contains('show'), late=bar();
    runItem(ctx.items.findIndex(x=>x.label==='Identify font')); await tick();
    define({word:'lava',pos:'Noun',defs:['Molten rock'],url:'https://en.wiktionary.org/wiki/lava'}); await tick(); const waiting=dictEl.classList.contains('show');
    font({name:'Inter',weight:400,size:16}); await tick(); const arrived=now();
    key('ArrowLeft'); const left=now(); await word(); const again=now();
    defaults.ctxDo=new Promise(r=>{font=r;}); key('ArrowRight'); const pending=now(); key('ArrowLeft'); font(null); await tick(); const last=now();
    closeMenu(); delete defaults.ctxDo; delete defaults.smartDefine;
    return [before,hidden,late,waiting,arrived,left,again,pending,last];
  },[true,true,false,false,[true,'Font','cd-font'],[true,'Definition','cd-def'],[true,'Definition','cd-def'],[true,'Font','cd-def'],[true,'Definition','cd-def']]],
  ['The Style guide opens from the menu of an empty area and from ">", and copies each color', async () => {
    const t=newTab('https://page.test',false), id=t.wv.getWebContentsId(), tick=(ms=40)=>new Promise(r=>setTimeout(r,ms)); activate(t.id); await tick();
    const menu=params=>{fixture.emit('ctx:page',{id,params:{x:10,y:20,selectionText:'',pageURL:t.url,...params}});return ctx.items.map(x=>x.label);};
    const has=[{linkURL:'https://x.test'},{mediaType:'image',srcURL:t.url},{selectionText:'words'},{isEditable:true}].map(p=>menu(p).includes('Style guide')), row=!!$('#sbv-main [data-view=guide]');
    const rgb=i=>`rgb(${i}, 0, 0)`, shown=()=>[...$$('#sg .sg-color')].map(b=>b.textContent);
    defaults.ctxDo={colors:[['rgba(0, 0, 255, 0.5)',2],['oklch(1 0 0)',90],...Array.from({length:30},(_,i)=>[rgb(i),60-i])],partial:false};
    runItem(menu({}).indexOf('Style guide')); await tick(60);
    const open=[sidebarOpen(),$('#sb-subtitle').textContent,shown().length,shown().slice(0,3),guideSay.textContent.trim()], asked=fixture.calls.filter(c=>c[0]==='ctxDo').at(-1).slice(1,3).join()===[id,'styleGuide'].join();
    const all=$('[data-act=guide-all]'), label=all.textContent; all.click(); const more=[shown().length,shown().at(-1),!!$('[data-act=guide-all]')];
    $('#sg .sg-color').click(); const copied=[fixture.calls.findLast(c=>c[0]==='clipboardWrite')[1],$('#toast').textContent,sidebarOpen()];
    const node=$('#sg'); render(); await tick(); const still=node===$('#sg'); // a repaint of the sidebar leaves it alone
    toggleSidebar(false); await tick(); const command=konaCommands().find(c=>c.en==='Style guide'); command.run(); await tick(60);
    const again=[sidebarOpen(),shown().length]; toggleSidebar(false); delete defaults.ctxDo;
    return [has,row,open,asked,label,more,copied,still,again];
  },[[false,false,false,false],false,[true,'Style guide',24,['#FFFFFF','#000000','#010000'],'32 colors.'],true,'Show all (32)',[32,'#0000FF80',false],['#FFFFFF','Copied',true],true,[true,24]]],
  ['The Style guide follows the tab and the page in front, drops late answers, and stays open while the page is used', async () => {
    window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),0); // no frames in a headless window
    const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms)), one=newTab('https://one.test/',false), two=newTab('https://two.test',false), start=newTab(); activate(one.id); await tick();
    const reads=()=>fixture.calls.filter(c=>c[0]==='ctxDo'&&c[2]==='styleGuide').length, now=()=>$('#sg').innerText.replace(/\s+/g,' ').trim().replace(/^Colors /,''), go=(t,type,props={})=>t.wv.dispatchEvent(Object.assign(new Event(type),props));
    const say=(...colors)=>({colors:colors.map(c=>[c,1]),partial:false});
    let late; defaults.ctxDo=new Promise(r=>{late=r;}); openSidebarView('guide'); await tick(); const waiting=now();
    defaults.ctxDo=say('rgb(2, 2, 2)'); activate(two.id); await tick(60); const other=now(); late(say('rgb(1, 1, 1)')); await tick(); const dropped=now();
    activate(start.id); await tick(60); const blank=[now(),guideSay.textContent]; activate(one.id); defaults.ctxDo=say('rgb(1, 1, 1)'); await tick(60); const back=now();
    for (const leave of [()=>fixture.emit('page:mousedown'),()=>$('#toolbar').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))]) leave(); const stays=sidebarOpen();
    let n=reads(); go(one,'did-navigate-in-page',{url:'https://one.test/#part',isMainFrame:true}); await tick(); const kept=now(); await tick(660); const hash=[kept,reads()-n];
    defaults.ctxDo=say('rgb(3, 3, 3)'); go(one,'did-navigate-in-page',{url:'https://one.test/next',isMainFrame:true}); await tick(); const pushed=now(); await tick(600); const arrived=now();
    defaults.ctxDo=say(); go(one,'did-start-loading'); go(one,'did-navigate',{url:'https://one.test/next'}); await tick(700); const loading=now();
    defaults.ctxDo=say('rgb(4, 4, 4)'); go(one,'dom-ready'); await tick(); const early=now(); defaults.ctxDo=say('rgb(5, 5, 5)'); go(one,'did-stop-loading'); await tick(); const ended=now();
    n=reads(); go(one,'did-start-loading'); go(one,'did-stop-loading'); await tick(); const adverts=reads()-n; // an iframe that loads later
    defaults.ctxDo=say('rgb(6, 6, 6)'); $('[data-act=guide-refresh]').click(); const busy=!!$('.sg-all.busy'); await tick(); const fresh=now();
    toggleSidebar(false); await tick(); n=reads(); activate(two.id); await tick(60); const closed=reads()-n; toggleSidebar(true); await tick(60); const reopened=reads()-n;
    const tab=newTab(); await tick(60); const opened=[sidebarOpen(),now().startsWith('No page open')]; await openOverview(); const over=ovOpen(); document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); const esc=[over,ovOpen(),sidebarOpen(),sb.view]; closeTab(tab.id); activate(one.id);
    defaults.ctxDo=null; openSidebarView('guide'); await tick(60); one.loading=false; let told=0; const ears=new MutationObserver(()=>{told+=guideSay.textContent==='Couldn’t read this page';}); ears.observe(guideSay,{childList:true}); $('[data-act=guide-refresh]').click(); const retry=now(); await tick(60); ears.disconnect(); const failed=[retry,now(),told];
    openSidebarView('history'); fixture.emit('page:mousedown'); const others=sidebarOpen(); delete defaults.ctxDo;
    return [waiting,other,dropped,blank,back,stays,hash,pushed,arrived,loading,early,ended,adverts,busy,fresh,closed,reopened,opened,esc,failed,others];
  },['Reading…','#020202','#020202',['No page open Open a site to see the colors and fonts it uses.','No page open'],'#010101',true,['#010101',1],'#010101','#030303','Reading…','#040404','#050505',0,true,'#060606',0,1,[true,true],[true,false,true,'guide'],['Reading…','Couldn’t read this page See why',1],false]],
  ['The Style guide keeps its colors while a page rewrites its address, or another one is on its way, and comes back after a warning', async () => {
    window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),0);
    const tick=(ms=40)=>new Promise(r=>setTimeout(r,ms)), t=newTab('https://one.test/',false); activate(t.id); await tick(); t.loading=false;
    const reads=()=>fixture.calls.filter(c=>c[0]==='ctxDo'&&c[2]==='styleGuide').length, now=()=>$('#sg').innerText.replace(/\s+/g,' ').trim().replace(/^Colors /,''), go=(type,props={})=>t.wv.dispatchEvent(Object.assign(new Event(type),props));
    const say=(n)=>({colors:Array.from({length:n},(_,i)=>[`rgb(${i}, 0, 0)`,1]),partial:false}), many=()=>$$('#sg .sg-color').length;
    defaults.ctxDo=say(30); openSidebarView('guide'); await tick(); $('[data-act=guide-all]').click(); let n=reads(), least=many();
    defaults.ctxDo=say(31); for (let i=0;i<24;i++) { go('did-navigate-in-page',{url:'https://one.test/at/'+i,isMainFrame:true}); await tick(100); least=Math.min(least,many()); }
    const map=[least,many(),reads()-n]; await tick(700); const rested=reads()-n;
    n=reads(); go('did-start-loading'); go('did-stop-loading'); await tick(); const advert=reads()-n; // an iframe of a page that had already loaded
    n=reads(); navigate(t,'https://slow.test/'); await tick(700); const coming=[many(),reads()-n];
    let late; defaults.ctxDo=new Promise(r=>{late=r;}); $('[data-act=guide-refresh]').click(); go('did-navigate-in-page',{url:'https://one.test/z',isMainFrame:true}); n=reads(); await tick(700); const twice=reads()-n; late(say(2)); await tick(); const slow=[many(),twice];
    defaults.ctxDo=say(3); const other=newTab('https://two.test',false); fixture.emit('safe:blocked',{wcId:t.wv.getWebContentsId(),url:'https://bad.test/',threat:'phishing'}); activate(other.id); await tick(); activate(t.id); await tick(); const shut=now();
    t.wv.getURL=()=>'https://one.test/'; $('#safe-back').click(); await tick(700); const safe=many();
    $('#sg .sg-color').focus(); $('#sg .sg-color').dispatchEvent(new FocusEvent('focusin',{bubbles:true})); $('#toolbar').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})); document.activeElement.blur(); defaults.ctxDo=say(4); readGuide({keep:true}); await tick(60); const focus=[many(),$('#sidebar').contains(document.activeElement)];
    const fails=async(tab)=>{go2(tab,'did-start-loading');go2(tab,'did-fail-load',{isMainFrame:false,errorCode:-105});go2(tab,'did-fail-load',{isMainFrame:true,errorCode:-105});go2(tab,'did-stop-loading');await tick(700);return now();}, go2=(tab,type,props={})=>tab.wv.dispatchEvent(Object.assign(new Event(type),props));
    defaults.ctxDo=null; navigate(t,'https://gone.test/'); const failed=await fails(t); const fresh=newTab(); await tick(); navigate(fresh,'https://gone.test/'); const born=await fails(fresh);
    toggleSidebar(false); delete defaults.ctxDo;
    return [map,rested,advert,coming,slow,shut,safe,focus,failed,born];
  },[[30,31,1],2,0,[31,0],[2,0],'Couldn’t read this page See why',3,[4,false],'Couldn’t read this page See why','Couldn’t read this page See why']],
  ['The Style guide says when the reading is partial, empty or impossible, and draws nothing a site writes', async () => {
    const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms)), t=newTab('https://page.test',false); activate(t.id); t.loading=false; await tick();
    const read=async(answer)=>{defaults.ctxDo=answer;openSidebarView('guide');await tick();return $('#sg').innerText.replace(/\s+/g,' ').trim().replace(/Colors (?=#)/,'');}, PART='Kona couldn’t read the whole page: some colors or fonts may be missing.';
    const partial=await read({colors:[['rgb(1, 2, 3)',1]],partial:true}), heard=guideSay.textContent;
    const none=await read({colors:[],partial:false}), failed=await read(null), count=tabs.length; $('[data-act=guide-why]').click(); const why=tabs.find(x=>x.url.includes('FONTS.md'))?.url, front=active()===t;
    const hostile=await read({colors:[['rgb(1, 2, 3)"><img src=x>',9],['rgb(4, 5, 6)',1]],partial:false}); toggleSidebar(false); delete defaults.ctxDo;
    return [partial===`${PART} #010203`,heard===`1 color. ${PART}`,none,failed,why,front,hostile,document.querySelectorAll('#sb-list img').length];
  },[true,true,'No colors or fonts found This page shows no text, backgrounds, borders or icons yet.','Couldn’t read this page See why',SEE_WHY_GUIDE,true,'#040506',0]],
  ['The Style guide lists the fonts, each in itself or in Kona’s font, and copies one or everything as CSS', async () => {
    const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms)), t=newTab('https://page.test',false), css=()=>$('[data-act=guide-css]'), clip=()=>fixture.calls.findLast(c=>c[0]==='clipboardWrite')[1]; activate(t.id); t.loading=false; await tick();
    const bad='"><img src=x>\\', png='data:image/png;base64,AAAA';
    let late; defaults.ctxDo=new Promise(r=>{late=r;}); openSidebarView('guide'); await tick(); const early=css().hidden;
    late({colors:Array.from({length:30},(_,i)=>[`rgb(${i}, 0, 0)`,60-i]),fonts:[{name:'Inter',weights:[400,650,700],sizes:[13.3,16],picture:png},{name:bad,weights:[400],sizes:[12],picture:null}],partial:false}); await tick();
    const rows=[...$$('#sg .sg-font')], drawn=rows.map(r=>!!$('.sg-drawn',r)), text=rows.map(r=>r.innerText.replace(/\s+/g,' ').trim()), label=$('button',rows[0]).getAttribute('aria-label'), said=guideSay.textContent.trim(), heads=[...$$('#sg [role=heading]')].map(h=>h.textContent);
    $('button',rows[1]).click(); const one=clip(); css().click(); const all=clip().split('\n'), sheet=new CSSStyleSheet(); sheet.replaceSync(clip()); const st=sheet.cssRules[0].style;
    const valid=[sheet.cssRules.length,st.length,st.getPropertyValue('--color-30'),CSS.supports('font-family',st.getPropertyValue('--font-2'))];
    defaults.ctxDo={colors:[],fonts:[{name:'Inter',weights:[400],sizes:[16],picture:null}],partial:false}; $('[data-act=guide-refresh]').click(); await tick(); const alone=[[...$$('#sg [role=heading]')].map(h=>h.textContent),guideSay.textContent.trim(),css().hidden];
    defaults.ctxDo=null; $('[data-act=guide-refresh]').click(); await tick(); const gone=css().hidden, images=$$('#sb-list img').length; toggleSidebar(false); delete defaults.ctxDo;
    return [early,heads,drawn,text,label,said,one===bad,[all.length,all[1],all[31]],valid,alone,gone,images];
  },[true,['Colors','Fonts'],[true,false],['Regular 400 · 650 · Bold 700 13.3 · 16 px','"><img src=x>\\ Regular 400 12 px'],'Copy Inter','30 colors, 2 fonts.',true,[34,'  --color-1: #000000;','  --font-1: "Inter";'],[1,32,'#1D0000',true],[['Fonts'],'1 font.',false],true,0]],
  ['Overview keyboard navigation activates the selected tab and returns focus to the page', async () => {
    const first=active();
    newTab('https://example.test',false);
    openSettings();
    await openOverview();
    overviewKey({key:'Home'}); overviewKey({key:'ArrowRight'}); overviewKey({key:'Enter'});
    const selected=active().url;
    shortcut('1');
    return [selected,first===active(),ovOpen(),$('#ov-count').textContent];
  },['https://example.test',true,false,'3 Tabs']],
  ['The startup warm-up leaves the focus, the text and the suggestions of the address bar alone', async () => {
    newTab(); const input=$('#tabs .tab.active input');
    omnibox.open(input,active()); input.value='k'; omnibox.update();
    const raf=window.requestAnimationFrame; let kept=true;
    // no frames in a headless window; at each one, the keys must still be going to the bar
    window.requestAnimationFrame=(fn)=>setTimeout(()=>{ kept&&=document.activeElement===input; fn(performance.now()); },10);
    await warmUp();
    window.requestAnimationFrame=raf;
    return [kept,input.value,omnibox.isOpen()];
  },[true,'k',true]],
  ['A dialog that opens during the warm-up still takes the focus', async () => {
    const raf=window.requestAnimationFrame, sheet=$('#profile-sheet'); let n=0;
    window.requestAnimationFrame=(fn)=>setTimeout(()=>{ if(++n===3) sheet.classList.add('show'); fn(performance.now()); },10);
    await warmUp(); await new Promise(r=>setTimeout(r,40));
    window.requestAnimationFrame=raf;
    const inside=sheet.contains(document.activeElement);
    sheet.classList.remove('show');
    return inside;
  },true],
  ['A private window does not offer to delete the profile it belongs to', async () => {
    const second=PROFILES.create({name:'Extra',avatar:{type:'preset',id:'pine'}});
    const hidden=(id)=>{ openProfileSheet('edit',id); const h=$('#pf-delete').hidden; closeSheet('#profile-sheet'); return h; };
    const normal=hidden(PROFILES.current);
    library.private='kona-private-'+'0'.repeat(12);
    const own=hidden(PROFILES.current), other=hidden(second.id);
    library.private=null; PROFILES.remove(second.id);
    return [normal,own,other];
  },[false,true,false]],
  ['Profile editor bounds names and protects the last profile from deletion', async () => {
    openProfileSheet('edit',PROFILES.current);
    const protectedLast=$('#pf-delete').hidden;
    $('#pf-name').value='x'.repeat(45);
    await saveProfile();
    toggleProfilePop(true);
    const name=PROFILES.currentProfile().name;
    const inMenu=$('#pf-list').textContent.includes(name);
    toggleProfilePop(false);
    const second=PROFILES.create({name:'Extra',avatar:{type:'preset',id:'pine'}});
    const pending=deleteProfile(second.id);
    answerAsk(true);
    await pending;
    return [protectedLast,name.length,inMenu,PROFILES.list.length];
  },[true,32,true,1]],
  ['Extensions pin automatically, unpin on demand and direct popup activation to the current profile', async () => {
    defaults.extList=[{id:'abc',name:'Fixture extension',options:'options.html'}];
    defaults.extActionState={actions:[{id:'abc',text:'4',title:'Four'}]};
    await refreshExtensions(); autoPin(); await refreshExtActions();
    const badge=$('#ext-pinned .ext-badge').textContent;
    $('#btn-ext').click();
    $('#ext-pop [data-pin]').click();
    const cleared=!$('#ext-pinned [data-ext]');
    $('#ext-pop .ext-pop-row').click();
    const call=fixture.calls.find(c=>c[0]==='extActionActivate');
    return [badge,cleared,call[1],call[2].extensionId];
  },['4',true,'persist:kona','abc']],
  ['App install sheet uses the manifest name and opens the installed app from its scope', async () => {
    const t=newTab('https://app.test/path',false);
    defaults['apps.inspect']={name:'Notebook',icon:'data:image/png;base64,YQ==',scope:'https://app.test/',startUrl:'https://app.test/path'};
    defaults['apps.install']={id:'demo',name:'Notes'};
    await openInstallSheet(t);
    const initial=$('#app-name').value;
    $('#app-name').value='Notes'; await installFromSheet();
    fixture.emit('apps:changed',[{id:'demo',name:'Notes',partition:t.partition,scope:'https://app.test/'}]);
    const [item]=appMenuItems(t);
    item.run();
    return [initial,fixture.calls.find(c=>c[0]==='apps.install')[1].name,fixture.calls.find(c=>c[0]==='apps.open').slice(1)];
  },['Notebook','Notes',['demo','https://app.test/path']]],
  ['Print preview keeps the sheet open after canceling Save as PDF', async () => {
    const t=newTab('https://doc.test',false);
    defaults['print.preview']={url:'about:blank',pages:3,total:3};
    defaults['print.pdf']={ok:false,reason:'canceled'};
    await openPrint(t);
    preview(true);
    await new Promise(resolve=>setTimeout(resolve,12));
    const label=$('#pr-count').textContent;
    await doPrint();
    const retry=pr.t===t && !$('#pr-go').disabled;
    closePrint();
    return [label,retry,pr.wv,fixture.calls.some(c=>c[0]==='print.done')];
  },['3 pages',true,null,true]],
  ['License viewer expands the selected notice and issue drafts exclude tab history', async () => {
    const notice={name:'Kona',license:'MIT',text:'Fixture notice',url:'https://project.test'};
    defaults.appLicenses={kona:notice,electron:{...notice,name:'Electron'},packages:[],data:[]};
    await openLicenses();
    $('#lic-list .lic-head').click();
    const expanded=$('#lic-list .lic-head').getAttribute('aria-expanded');
    browseHistory.addVisit('https://private-history.test','Private');
    await reportProblem();
    const url=new URL(active().url), body=url.searchParams.get('body');
    return [expanded,url.hostname,body.includes('Kona: test'),body.includes('private-history')];
  },['true','github.com',true,false]],
  ['Site search editor rejects duplicate shortcuts and saves normalized keywords', () => {
    openSiteSearchSheet();
    $('#ss-add').click();
    const row=$$('.ss-row').at(-1);
    const edit=(field,value)=>{const el=row.querySelector('[data-f="'+field+'"]'); el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));};
    edit('name',' Custom '); edit('keyword','W'); edit('url','https://custom.test/?q=%s');
    $('#ss-save').click();
    const duplicate=$('#ss-sheet').classList.contains('show');
    edit('keyword',' C X '); $('#ss-save').click();
    return [duplicate,settings.siteSearch.at(-1).keyword,keywordFor('cx').site.name];
  },[true,'cx','Custom']],
  ['Permission prompts queue by arrival and remember the selected origin', async () => {
    const req={origin:'https://perm.test',partition:library.partition(),kinds:['camera']};
    fixture.emit('perm:ask',{...req,id:1}); fixture.emit('perm:ask',{...req,id:2,kinds:['microphone']});
    $('#perm-yes').click(); await new Promise(resolve=>setTimeout(resolve,260)); $('#perm-no').click();
    return [settings.sites[req.origin].camera,settings.sites[req.origin].microphone];
  },['allow','block']],
  ['Link drops at the end create a new tab and reject local file URLs', () => {
    const send=url=>{
      const dataTransfer=new DataTransfer(); dataTransfer.setData('text/uri-list',url);
      for (const type of ['dragover','drop']) $('#tabs').dispatchEvent(new DragEvent(type,{dataTransfer,clientX:20000,bubbles:true,cancelable:true}));
    };
    send('# comment\nhttps://link.test');
    send('file:///ignored');
    return [tabs.length,active().url];
  },[2,'https://link.test']],
  ['Find and zoom controls apply to the active site and restore the default zoom', () => {
    const t=newTab('https://search.test',false);
    shortcut('f'); $('#fb-input').value='needle'; findBar.search(true,true);
    findBar.setCount({matches:3,activeMatchOrdinal:2});
    const count=$('#fb-count').textContent;
    findBar.close(); shortcut('+'); const enlarged=zoomFor(t.url)>1;
    shortcut('0');
    return [count,enlarged,zoomFor(t.url),findBar.isOpen()];
  },['2 of 3',true,1,false]],
  ['Choices made for a site in a private window override the profile and are never saved', async () => {
    const t=newTab('https://secret.test',false); t.tr={web:true,lang:'fr'};
    settings.siteZoom={'secret.test':2}; settings.translate={never:{'secret.test':true}}; saveSettings();
    const before=localStorage.getItem(profileKey('settings'));
    const choose=async () => {
      setSiteZoom(t,1.5);
      await renderReaderPop(); $('#reader-pop [data-auto]').click();
      $('#translate-pop').classList.add('show'); renderTranslatePop(); $('#translate-pop [data-act="never"]').click();
      sp.open=true; sp.t=t; sp.site='secret.test'; sp.url=t.url; renderSitePop(); $('#site-pop [data-si="keep"]').click();
    };
    const state=() => [zoomFor(t.url),readsAuto('secret.test'),neverTranslated('secret.test'),keepActiveList().includes('secret.test')];
    library.private='kona-private-'+'0'.repeat(12);
    await choose();
    const inside=state(); settings.keepActive=['added.test']; const later=keepActiveList(); settings.keepActive=[]; // the profile's later changes still count
    const untouched=localStorage.getItem(profileKey('settings'))===before;
    const images=[pageImage('https://secret.test/i.png'),pageImage('data:image/png;base64,AA')];
    library.private=null;
    const outside=state();
    await choose(); // in a normal window the same buttons save in the profile
    const saved=JSON.parse(localStorage.getItem(profileKey('settings')));
    return [inside,later,untouched,images,outside,pageImage('https://secret.test/i.png'),[saved.siteZoom['secret.test'],saved.readerAuto['secret.test'],saved.translate.never['secret.test']||false,saved.keepActive]];
  },[[1.5,true,false,true],['added.test','secret.test'],true,['kona-icon://site/?p=kona-private-000000000000&u=https%3A%2F%2Fsecret.test%2Fi.png','data:image/png;base64,AA'],[2,false,true,false],'https://secret.test/i.png',[1.5,true,false,['secret.test']]]],
];
