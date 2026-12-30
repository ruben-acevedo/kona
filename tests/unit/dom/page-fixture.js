const fixture = {
  calls: [], handlers: new Map(),
  // a page of results for page-results.js, and the hosts hidden from it
  hidden: ['pin.test'], sync: {
    'results:start': () => [{ path: '/', query: { udm: ['', '14'] }, results: [{ item: '.res', link: '.title a', cite: 'cite', name: '.name' }, { item: '.thumb', link: 'a', icon: 'img', name: '.name' }], groups: '.group' }],
    'results:hidden': hosts => hosts.filter(h => fixture.hidden.some(s => h === s || h.endsWith('.' + s) || h === s.split('.')[0])),
  },
  receive(key, value) { this.handlers.get(key)({}, value); },
};
window.process = {isMainFrame:true,type:'renderer'};
window.require = key => {
  if (key !== 'electron') throw new Error('Unexpected module ' + key);
  return {
    ipcRenderer: { sendSync:(key,...args)=>{ fixture.calls.push([key,...args]); return fixture.sync[key]?.(...args) ?? null; }, send:(...args)=>fixture.calls.push(args), on:(key,fn)=>fixture.handlers.set(key,fn) },
    webFrame: { insertCSS:css=>{ document.addEventListener('readystatechange',()=>{ const s=document.createElement('style'); s.textContent=css; document.head.append(s); },{once:true}); } },
    contextBridge: { executeInMainWorld:({func,args=[]})=>func(...args) },
  };
};
window.Readability = class {
  parse() { return {title:'Test article',content:'<p>Article text</p>',textContent:'Article text', length:12}; }
};
window.isProbablyReaderable = () => true;
