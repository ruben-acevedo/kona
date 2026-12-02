const fixture = {
  calls: [], handlers: new Map(),
  receive(key, value) { this.handlers.get(key)({}, value); },
};
window.process = {isMainFrame:true,type:'renderer'};
window.require = key => {
  if (key !== 'electron') throw new Error('Unexpected module ' + key);
  return {
    ipcRenderer: { send:(...args)=>fixture.calls.push(args), on:(key,fn)=>fixture.handlers.set(key,fn) },
    contextBridge: { executeInMainWorld:({func,args=[]})=>func(...args) },
  };
};
window.Readability = class {
  parse() { return {title:'Test article',content:'<p>Article text</p>',textContent:'Article text', length:12}; }
};
window.isProbablyReaderable = () => true;
