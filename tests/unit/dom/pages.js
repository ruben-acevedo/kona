'use strict';
module.exports = [
  ['Card form fills the expiration date and leaves the security code alone', () => {
    document.body.innerHTML = '<form><input autocomplete="cc-number"><input autocomplete="cc-exp"><input autocomplete="cc-csc"></form>';
    const [number, expiry, cvv] = document.querySelectorAll('input');
    number.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
    fixture.receive('af:fill',{kind:'card',data:{number:'4111111111111111',expMonth:8,expYear:2030}});
    cvv.value = '321';
    document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true}));
    return [number.value,expiry.value,cvv.value,fixture.calls[0][1].kind,JSON.stringify(fixture.calls).includes('321')];
  }, ['4111111111111111','08/30','321','card',false], 'page-autofill.js'],
  ['Address fields split names and notify the page after filling them', () => {
    document.body.innerHTML = '<form><input autocomplete="given-name"><input autocomplete="family-name"><input autocomplete="address-line1"><input autocomplete="address-level2"></form>';
    const fields = [...document.querySelectorAll('input')];
    let changes = 0;
    document.addEventListener('change',()=>changes++);
    fields[0].dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
    fixture.receive('af:fill',{kind:'address',data:{name:'Ana Silva',street:'Oak',number:'8',city:'Town'}});
    return [fields.map(f=>f.value),changes];
  }, [['Ana','Silva','Oak, 8','Town'],4], 'page-autofill.js'],
  ['Login form fills the selected account and submits its current values', () => {
    document.body.innerHTML = '<form><input autocomplete="username"><input type="password"></form>';
    const [user,pass] = document.querySelectorAll('input');
    pass.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));
    fixture.receive('pw:fill',{username:'Ana',password:'fixture'});
    document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true}));
    return [user.value,pass.value,fixture.calls.at(-1)];
  }, ['Ana','fixture',['pw:submit',{username:'Ana',password:'fixture'}]], 'page-passwords.js'],
  ['Media action callbacks receive the registered action and current metadata', () => {
    const actions = [];
    navigator.mediaSession.metadata = new MediaMetadata({title:'Radio',artist:'DJ'});
    navigator.mediaSession.setActionHandler('nexttrack',d=>actions.push(d.action));
    fixture.receive('media:query');
    fixture.receive('media:action','nexttrack');
    const data = fixture.calls.at(-1)[1];
    return [data.title,data.artist,data.actions,actions];
  }, ['Radio','DJ',['nexttrack'],['nexttrack']], 'page-media.js'],
  ['Screen stop goes to the page and track end goes back to the host', () => {
    let count = 0;
    window.addEventListener('__kona_share_stop',()=>count++);
    fixture.receive('share:stop');
    window.dispatchEvent(new Event('__kona_share_ended'));
    return [count,fixture.calls];
  }, [1,[['share:ended-page']]], 'page-share.js'],
  ['Reader overlay opens, reapplies preferences and closes without replacing the document', () => {
    document.body.innerHTML = '<article>Original</article>';
    const r = window.__konaReader;
    const available = r.check(), opened = r.open({theme:'sepia',size:6}).active;
    r.apply({font:'georgia',theme:'night'});
    const closed = r.close().active;
    return [available,opened,closed,document.querySelector('article').textContent];
  }, [true,true,false,'Original'], 'reader-page.js'],
  ['Translation keeps links in the translated sentence, skips code and restores the original nodes', () => {
    document.documentElement.lang = 'en';
    document.title = 'Hello';
    document.body.innerHTML = '<p>Read the <a href="/x">full guide</a> now.</p><pre>keep</pre><img alt="A beach" src="data:,">';
    const tr = window.__konaTranslate, link = document.querySelector('a');
    let clicks = 0; link.addEventListener('click', e => { e.preventDefault(); clicks++; });
    const pieces = tr.collect();
    // the "translator": the link moves inside the sentence, as Google returns it
    tr.apply(['Lee la <x id="0">guía completa</x> ahora.', 'Una playa', 'Hola']);
    const p = document.querySelector('p'), a = p.querySelector('a');
    a.click();
    const after = [p.textContent, a === link, a.getAttribute('href'), document.querySelector('img').alt, document.title, tr.isOn()];
    const again = tr.collect().length; // nothing new to send
    tr.restore();
    return [tr.lang(), pieces, after, clicks, again, p.innerHTML, document.querySelector('img').alt, document.title, document.querySelector('pre').textContent];
  }, ['en', ['Read the <x id="0">full guide</x> now.', 'A beach', 'Hello'],
    ['Lee la guía completa ahora.', true, '/x', 'Una playa', 'Hola', true], 1, 0,
    'Read the <a href="/x">full guide</a> now.', 'A beach', 'Hello', 'keep'], 'translate-page.js'],
  ['Chrome compatibility supplies app installation state and timing APIs', () =>
    [chrome.app.isInstalled,typeof chrome.csi().onloadT,typeof chrome.loadTimes().startLoadTime],
    [false,'number','number'], 'page-preload.js'],
  ['The page hears no new size while a picture of it is made, and one that did change just after', async () => {
    window.requestAnimationFrame = (fn) => setTimeout(fn, 0); // no frames in a headless window
    let heard = 0; const tell = () => dispatchEvent(new Event('resize')), later = (ms) => new Promise((r) => setTimeout(r, ms)), said = [];
    for (const t of [window, visualViewport]) t.addEventListener('resize', () => heard++);
    tell(); said.push(heard);
    konaDeaf(20000); tell(); konaDeaf(30); tell(); await later(150); said.push(heard); tell(); said.push(heard);
    const { innerWidth } = window; konaDeaf(30); window.innerWidth = innerWidth + 1; tell(); said.push(heard); await later(150); said.push(heard);
    return said;
  }, [1, 1, 2, 2, 4], 'page-preload.js'],
  ['The Style guide counts each visible element once per color it declares', () => {
    const read = (html, setup) => { document.body.innerHTML = html; setup?.(document.body); const guide = __konaStyleGuide(); let all = {}, n = 0; for (let done = false; !done && n < 1e4; n++) { const r = guide.step(0.2); done = r.done; for (const [c, k] of r.colors) all[c] = (all[c] || 0) + k; } delete all['rgb(0, 0, 0)']; return [all, guide.frames.length]; };
    const one = (...a) => read(...a)[0];
    const box = 'width:20px;height:20px;';
    return {
      text: one('<p style="color:red">a</p><p style="color:red">b <b>c</b></p><p style="color:lime"> </p><p style="color:lime;font-size:0">d</p>'),
      once: one(`<p style="color:red;background:red;border:2px solid red">a</p>`),
      box: one(`<div style="${box}background:rgba(255,0,0,.5);border:1px solid lime;border-left:0 solid blue;border-top:3px none blue"></div><div style="${box}background:rgba(255,0,0,0);outline:2px solid blue"></div>`),
      gradient: one(`<div style="${box}background:url('data:,rgb(9, 9, 9)'),linear-gradient(red, rgba(0,255,0,.5) 20%, transparent)"></div>`),
      modern: one(`<div style="${box}background:oklch(0.5 0.1 200 / 0.5)"></div><div style="${box}background:color-mix(in srgb, red, blue)"></div>`),
      hidden: one(`<div style="display:none"><p style="color:red">a</p></div><div style="opacity:0"><p style="color:red">a</p></div><div style="visibility:hidden;color:red">a<b style="visibility:visible;color:lime">b</b></div>
        <div style="height:0;overflow:hidden"><p style="color:red">closed</p></div><div style="position:absolute;width:1px;height:1px;overflow:hidden"><p style="color:red">for readers</p></div><div style="position:absolute;left:-9999px;color:red">away</div><div style="background:red"></div>`),
      far: one(`<div style="height:9000px"></div><p style="color:red">below</p>`),
      contents: one(`<div style="display:contents;color:red;background:lime">a<p style="color:blue">b</p></div>`),
      icons: one(`<svg width="0" height="0"><symbol id="a"><path fill="currentColor" d="M0 0h9v9"/></symbol><symbol id="b"><path fill="blue" stroke="#010203" d="M0 0h9v9"/></symbol><symbol id="c"><path d="M0 0h9v9"/></symbol></svg>
        <svg width="20" height="20"><defs><path fill="#040506" d="M0 0h9v9"/></defs><path fill="red" d="M0 0h9v9"/><line stroke="lime" x2="9" y2="0"/><path fill="none" stroke="none" d="M0 0h9v9"/></svg>
        <svg width="20" height="20" style="color:teal"><use href="#a"/></svg><svg width="20" height="20"><use href="#b"/></svg><svg width="20" height="20" fill="gold"><use href="#c"/></svg><svg width="20" height="20"><use href="/x.svg#c"/></svg>`),
      pseudo: one(`<style>.i::before{content:"\\e001";color:red}.d::after{content:"";background:lime;position:absolute;width:5px;height:5px}.n::before{color:blue;background:blue}</style><i class="i"></i><i class="d"></i><i class="n"></i>`),
      fields: one(`<input value="a" style="border:0;background:none;color:red"><input style="border:0;background:none;color:red" placeholder="b"><input type="checkbox" style="appearance:none;border:0;color:lime"><style>::placeholder{color:blue}</style>`),
      shadow: one('<div id="h" style="color:lime"><b>slotted</b><i style="color:#010203">left out</i>loose</div>', (b) => { b.querySelector('b').slot = 'x'; b.querySelector('#h').attachShadow({ mode: 'open' }).innerHTML = '<p style="color:red">in <slot name="x" style="color:blue">none came</slot></p>'; }),
      scrolled: one(`<div id="s" style="width:50px;height:50px;overflow:auto"><p style="color:red">above</p><div style="height:9000px"></div></div><div id="c" style="width:50px;height:50px;overflow:auto;display:flex;flex-direction:column-reverse"><div style="flex:none;height:9000px"></div><p style="color:lime">older</p></div><a style="position:fixed;top:-60px;color:blue">skip</a><div style="height:9000px"></div>`, () => { document.querySelector('#s').scrollTop = 5000; scrollTo(0, 3000); }),
      closed: one('<div id="h"><p style="color:red">slotted</p></div>', (b) => { b.querySelector('#h').attachShadow({ mode: 'open' }).innerHTML = '<div style="height:0;overflow:hidden"><slot></slot></div>'; }),
      flat: one(`<style>u::after{content:"";position:absolute;height:2px;background:red}.w::after{width:0}.x::after{width:9px;transform:scaleX(0)}.y::after{width:9px;scale:0 1}.t::after{width:0;height:0;background:none;border:4px solid transparent;border-top-color:lime}</style><u class="w"></u><u class="x"></u><u class="y"></u><u class="t"></u><div style="transform:scale(0);color:red">menu</div><div style="width:0;height:2px;background:red"></div>`),
      faded: one(`<svg width="20" height="20"><path fill="red" fill-opacity=".5" stroke="rgba(0,0,255,.5)" stroke-opacity=".5" d="M0 0h9v9"/></svg>`),
      stops: one(`<svg width="20" height="20"><defs><linearGradient id="p"><stop stop-color="red"/><stop offset="1" stop-color="lime" stop-opacity=".5"/></linearGradient><linearGradient id="q" href="#p"/></defs><path fill="url(#q)" d="M0 0h9v9"/></svg>`),
      sheet: one(`<style>.k{fill:red}.m{fill:currentColor}</style><svg width="0" height="0" style="color:#111;fill:#222"><symbol id="k"><path class="k" d="M0 0h9v9"/></symbol><symbol id="m"><path class="m" d="M0 0h9v9"/></symbol></svg><svg width="20" height="20"><use href="#k"/></svg><svg width="20" height="20" style="color:lime"><use href="#m"/></svg>`),
      native: one('<input><input type="submit"><textarea></textarea><select><option>a</select><button>b</button><input style="background:#010203"><input style="border:1px solid red;background:white">'),
      kona: one('<kona-live-text style="display:block;color:red">a</kona-live-text>'),
      frames: read('<iframe style="border:0"></iframe><iframe style="border:0;display:none"></iframe><iframe style="border:0;width:1px;height:1px"></iframe>')[1],
      page: (() => { document.body.style.background = 'red'; const r = one(''); document.body.style.background = ''; return r; })(),
    };
  }, {
    text: { 'rgb(255, 0, 0)': 3 }, once: { 'rgb(255, 0, 0)': 1 }, box: { 'rgba(255, 0, 0, 0.5)': 1, 'rgb(0, 255, 0)': 1 },
    gradient: { 'rgb(255, 0, 0)': 1, 'rgba(0, 255, 0, 0.5)': 1 }, modern: { 'oklch(0.5 0.1 200 / 0.5)': 1, 'color(srgb 0.5 0 0.5)': 1 },
    hidden: { 'rgb(0, 255, 0)': 1 }, far: { 'rgb(255, 0, 0)': 1 }, contents: { 'rgb(255, 0, 0)': 1, 'rgb(0, 0, 255)': 1 },
    icons: { 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1, 'rgb(0, 128, 128)': 1, 'rgb(0, 0, 255)': 1, 'rgb(1, 2, 3)': 1, 'rgb(255, 215, 0)': 1 },
    pseudo: { 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1 }, fields: { 'rgb(255, 0, 0)': 1, 'rgb(0, 0, 255)': 1 },
    scrolled: { 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1 }, closed: {}, flat: { 'rgb(0, 255, 0)': 1 }, faded: { 'rgba(255, 0, 0, 0.5)': 1, 'rgba(0, 0, 255, 0.25)': 1 },
    stops: { 'rgb(255, 0, 0)': 1, 'rgba(0, 255, 0, 0.5)': 1 }, sheet: { 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1 }, native: { 'rgb(1, 2, 3)': 1, 'rgb(255, 0, 0)': 1, 'rgb(255, 255, 255)': 1 },
    shadow: { 'rgb(255, 0, 0)': 1, 'rgb(0, 0, 255)': 1 }, kona: {}, frames: 1, page: { 'rgb(255, 0, 0)': 1 },
  }, 'style-guide-page.js'],
  ['The Style guide writes a sample of each style and alphabet, with the elements, weight and sizes that use it', () => {
    const read = (html, setup) => { document.body.innerHTML = html; setup?.(); const guide = __konaStyleGuide(); while (!guide.step(50).done); const faces = guide.faces(); const all = faces.map((f, i) => [guide.sample(i).data, f.n, f.weight, f.sizes.join()]); const left = document.querySelectorAll('html > div').length; guide.tidy(); return [all, left, document.querySelectorAll('html > div').length]; };
    const one = (...a) => read(...a)[0];
    document.body.style.font = '16px Arial';
    const got = {
      groups: read('<p>One</p><p style="font-size:20.04px">Longer</p><p style="font-weight:700">Bold</p><p style="font-family:Georgia">Other</p><p style="font-style:italic">Slanted</p><p> </p><p style="display:none">Hidden</p><p style="font-size:0">None</p>'),
      alphabets: one('<p>Words</p><p>日本語 A</p><p>かな</p><p>Привет, a</p><p>1 234</p><p>Olá é ê</p><p>—</p>'),
      fields: one('<input value="typed" style="font:700 15px Arial"><input type="password" value="secret" style="font:14px Georgia"><input placeholder="hint" style="font:13px Verdana"><select style="font:12px Tahoma"><option>picked</select>'),
      pseudo: one('<style>.i::before{content:"\\e001";font:900 18px Icons}.e::before{content:""}</style><i class="i"></i><i class="e"></i>').map(([t, ...r]) => [t.codePointAt().toString(16), ...r]),
      shadow: one('<div id="h"></div>', () => { document.querySelector('#h').attachShadow({ mode: 'open' }).innerHTML = '<p style="font:600 17px Georgia">in</p>'; }),
      langs: (() => { document.documentElement.lang = 'ja'; document.body.innerHTML = '<p>Hello</p><p lang="ko">Hello</p><div id="h"></div>'; document.querySelector('#h').attachShadow({ mode: 'open' }).innerHTML = '<p>漢字</p>'; const guide = __konaStyleGuide(); while (!guide.step(50).done); const out = guide.faces().map((_, i) => [guide.sample(i).data, guide.sample(i).parentElement.lang]); guide.tidy(); document.documentElement.removeAttribute('lang'); return out; })(),
      drawn: one('<style>.a::before{content:"\\e001" / "Star";font-family:Icons}.b::before{content:url("data:,x");font-family:Foo}.c::before{counter-increment:n;content:counter(n) ".";font-family:Nums}</style><i class="a"></i><i class="b"></i><i class="c"></i><video style="font-family:Foo">Not supported</video>').map(([t]) => t.replace('\ue001', 'icon')),
      mixed: one('<p>Hello<br>日本語<br>again</p>'),
      quotes: one('<style>.q::before{content:open-quote;font-family:Brand}.q::after{content:no-close-quote;font-family:Foo}.g::before{quotes:"«" "»";content:open-quote;font-family:Other}.n::before{quotes:none;content:open-quote;font-family:Foo}</style><i class="q"></i><i class="g"></i><i class="n"></i>').map(([t]) => t),
      cap: one('<style>.d::first-letter{font:700 40px Georgia}</style><p class="d">Once upon</p><p>Plain</p>'),
    };
    const all = (html) => { document.body.innerHTML = html; const guide = __konaStyleGuide(); let missed = false; for (let r = {}; !r.done;) { r = guide.step(50); missed ||= r.missed; } const faces = guide.faces(); return { guide, faces, missed }; };
    const spaces = all('<style>input::first-letter{font-size:40px}</style><input value="   ">'); got.spaces = spaces.missed; spaces.guide.tidy();
    const shared = all('<p>Price<br>100<br>\u2014</p><p>Price<br>100<br>\u2014</p><p>Alone</p>'); got.shared = [shared.faces.map((f) => f.n), shared.guide.mixed()]; shared.guide.tidy();
    const starred = all('<style>*::first-letter{font-size:200px}</style><p>x</p>'), range = document.createRange(); range.selectNode(starred.guide.sample(starred.faces.findIndex((f) => f.sizes[0] === 16))); got.starred = range.getBoundingClientRect().height < 40; starred.guide.tidy();
    const narrow = all('<p style="font-stretch:75%">narrow</p><p>normal</p>'); got.narrow = narrow.faces.map((f) => f.normal); narrow.guide.tidy();
    const trap = all('<style>@font-face{font-family:Trap;src:url(/trap)}</style><p>text</p>'); got.trap = [trap.guide.rename([0, 'Trap'])]; trap.guide.sample(0); document.body.getBoundingClientRect(); got.trap.push([...document.fonts].map((f) => f.status).join()); trap.guide.tidy();
    document.body.innerHTML = '<p style="font:700 20px Arial">a</p>'; const guide = __konaStyleGuide(); while (!guide.step(50).done); guide.faces();
    got.renamed = guide.rename([0, 'Arial']).data; got.picture = /^data:image\/png;base64,.{200,}$/.test(guide.draw(0)); guide.tidy(); document.body.style.font = '';
    return got;
  }, {
    groups: [[['Longer', 2, 400, '16,20'], ['Bold', 1, 700, '16'], ['Other', 1, 400, '16'], ['Slanted', 1, 400, '16']], 1, 0],
    alphabets: [['Olá é ê', 2, 400, '16'], ['日本語 A', 2, 400, '16'], ['Привет, a', 1, 400, '16'], ['1 234', 1, 400, '16'], ['—', 1, 400, '16']],
    fields: [['typed', 1, 700, '15'], ['•', 1, 400, '14'], ['hint', 1, 400, '13'], ['picked', 1, 400, '12']],
    pseudo: [['e001', 1, 900, '18']], shadow: [['in', 1, 600, '17']], renamed: 'Arial', picture: true, quotes: ['“', '«'], spaces: false, shared: [[3, 2, 2], [[[0, 1, 2], 2]]], starred: true, narrow: [false, true], trap: [null, 'unloaded'],
    langs: [['Hello', 'ja'], ['Hello', 'ko'], ['漢字', 'ja']], drawn: ['icon', '1.'], mixed: [['Hello', 1, 400, '16'], ['日本語', 1, 400, '16']], cap: [['Once upon', 2, 400, '16'], ['O', 1, 700, '40']],
  }, 'style-guide-page.js'],
  ['The Style guide leaves out what only the browser colors, and keeps what the site chose for a field', () => {
    const read = (html, setup) => { document.body.innerHTML = html; const guide = __konaStyleGuide(), all = {}; let missed = false; for (let done = false, n = 0; !done; n++) { const r = guide.step(setup ? 0.01 : 50); done = r.done; missed ||= r.missed; for (const [c, k] of r.colors) all[c] = (all[c] || 0) + k; if (setup && all['rgb(255, 0, 0)']) { setup(); setup = () => {}; } } return setup || missed ? [all, missed] : all; };
    const bare = '<input placeholder="a"><input type="submit"><textarea placeholder="b"></textarea><select><option>a</select><select multiple><option>a<option selected>b</select><button>b</button><input type="color"><input type="range"><input type="checkbox"><input type="radio">', off = bare.replace(/<(input|textarea|select|button)/g, '<$1 disabled');
    const scheme = (s, html) => { document.documentElement.style.colorScheme = s; const r = read(html); document.documentElement.style.colorScheme = ''; return r; };
    return {
      light: scheme('light', bare), dark: scheme('dark', bare), off: scheme('light', off), offDark: scheme('dark', off),
      white: read('<input style="border:1px solid #fff;background:#fff"><button style="border:1px solid #fff;background:#010203;color:red">b</button>'),
      under: read('<input value="a" style="border:none;border-bottom:2px solid red;color:#fff;background:#010203">'),
      tint: read('<input style="border-color:red">'),
      hint: read('<style>::placeholder{color:blue}</style><input placeholder="a">'),
      grayed: read('<button disabled style="border:0;background:none;color:#aaa">a</button><button disabled style="border:0;background:none;color:#808080"><b>b</b></button><input disabled value="c" style="border:0;background:none;color:#aaa">'),
      // the grays of Windows, that this test may not run on
      windows: read('<style>button{background:rgb(240,240,240)}select{color:rgb(109,109,109)}</style><button>a</button><select multiple disabled><option>a</select>'),
      offOption: ['light', 'dark'].map((s) => scheme(s, '<select multiple style="color:red"><option disabled>a</select><select multiple style="color:red"><optgroup disabled><option>b</optgroup></select>')),
      offChosen: read('<select multiple style="color:red"><option disabled style="color:#aaa">a</select>'),
      chosen: read('<style>option{color:red!important;background:lime!important}</style><select multiple><option selected>a</select>'),
      thin: read('<div style="transform:scale(.8)"><hr style="border:0;border-top:1px solid red;width:50px"></div>'),
      line: read('<svg width="20" height="20"><line stroke="red" x2="9" y2="5"/><path stroke="lime" d="M0 5h9"/></svg><svg width="0" height="0"><symbol id="l"><line stroke="blue" x2="9" y2="5"/></symbol></svg><svg width="20" height="20"><use href="#l"/></svg>'),
      moved: read('<p style="color:red;margin:0">a</p>'.repeat(300) + '<div style="height:9000px"></div>', () => scrollTo(0, 8000))[0],
      form: read('<form style="color:red"><input name="matches" type="hidden"><b style="color:blue">b</b></form><p style="color:lime">c</p>'),
    };
  }, {
    light: { 'rgb(0, 0, 0)': 5 }, dark: { 'rgb(255, 255, 255)': 6 }, off: {}, offDark: {},
    white: { 'rgb(255, 255, 255)': 2, 'rgb(1, 2, 3)': 1, 'rgb(255, 0, 0)': 1 }, under: { 'rgb(255, 0, 0)': 1, 'rgb(255, 255, 255)': 1, 'rgb(1, 2, 3)': 1 },
    tint: { 'rgb(255, 0, 0)': 1, 'rgb(255, 255, 255)': 1 }, hint: { 'rgb(0, 0, 255)': 1 }, thin: { 'rgb(255, 0, 0)': 1 }, windows: { 'rgb(0, 0, 0)': 1 }, offOption: [{}, {}], offChosen: { 'rgb(170, 170, 170)': 1 }, chosen: { 'rgb(0, 0, 0)': 1, 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1 }, grayed: { 'rgb(170, 170, 170)': 2, 'rgb(128, 128, 128)': 1 },
    line: { 'rgb(255, 0, 0)': 1, 'rgb(0, 255, 0)': 1, 'rgb(0, 0, 255)': 1 }, moved: { 'rgb(255, 0, 0)': 300 }, form: [{ 'rgb(0, 0, 255)': 1, 'rgb(0, 255, 0)': 1 }, true],
  }, 'style-guide-page.js'],
];
