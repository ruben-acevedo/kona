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
];
