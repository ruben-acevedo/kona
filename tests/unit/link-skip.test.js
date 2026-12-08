'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Request } = require('@ghostery/adblocker');
const { parseSkip, urlSkip, braveSkip, skip, matchPattern } = require('../../main/security/link-skip');

const page = (url, from = 'https://mail.test/') => Request.fromRawDetails({ url, type: 'main_frame', sourceUrl: from });
let tab = 0;
const go = (lines, url, blocked = false) => skip(lines.map(parseSkip).filter(Boolean), page(url), blocked, ++tab);
const enc = encodeURIComponent;

test("uBlock's $urlskip: the steps extract the real address, as uBlock's urlSkip() does", () => {
  // rules as they are in uBlock's lists
  assert.equal(go(['||shortnest.com/st?$doc,urlskip=?url'], `https://shortnest.com/st?url=${enc('https://dest.test/a?b=1')}`), 'https://dest.test/a?b=1');
  assert.equal(go(['||anylinks.in/full*^url=aHR0c$doc,urlskip=?url -base64'], `https://anylinks.in/full?url=${btoa('https://dest.test/x')}`), 'https://dest.test/x');
  assert.equal(go(['||pelistop.xyz/*&url=http$doc,urlskip=?url +https'], 'https://pelistop.xyz/r?a=1&url=http://dest.test/'), 'https://dest.test/');
  assert.equal(go(['||meong.club/go/?aHR0c*$doc,urlskip=/\\/go\\/\\?(aHR0c.+)/ -base64'], `https://meong.club/go/?${btoa('https://dest.test/m')}`), 'https://dest.test/m');
  assert.equal(go(['||url.roderurl.info/st?$urlskip=?url'], `https://url.roderurl.info/st?url=${enc('https://dest.test/')}`), 'https://dest.test/'); // no type: pages too
  // what doesn't come out as a web address, or a step it doesn't know, leaves the link alone
  assert.equal(go(['||s.test/r?$doc,urlskip=?u'], `https://s.test/r?u=${enc('javascript:alert(1)')}`), null);
  assert.equal(go(['||s.test/r?$doc,urlskip=?u -rot13'], `https://s.test/r?u=${enc('https://dest.test/')}`), null);
  assert.equal(go(['||s.test/r?$doc,urlskip=?u'], 'https://s.test/r?v=1'), null);
  assert.equal(go(['||s.test/r?$media,urlskip=?u'], `https://s.test/r?u=${enc('https://dest.test/')}`), null); // not for pages
  // a page the lists would block is only skipped with -blocked
  assert.equal(go(['||s.test/r?$doc,urlskip=?u'], `https://s.test/r?u=${enc('https://dest.test/')}`, true), null);
  assert.equal(go(['||s.test/r?$doc,urlskip=?u -blocked'], `https://s.test/r?u=${enc('https://dest.test/')}`, true), 'https://dest.test/');
  // exceptions: "@@…$urlskip" undoes them all, "@@…$urlskip=x" only that one
  const both = ['||s.test/r?$doc,urlskip=?u', '||s.test/r?$doc,urlskip=?w'];
  const url = `https://s.test/r?u=${enc('https://u.test/')}&w=${enc('https://w.test/')}`;
  assert.equal(go([...both, '@@||s.test^$doc,urlskip'], url), null);
  assert.equal(go([...both, '@@||s.test^$doc,urlskip=?u'], url), 'https://w.test/');
  // domain= is the page the link was on
  assert.equal(go(['||s.test/r?$doc,domain=mail.test,urlskip=?u'], `https://s.test/r?u=${enc('https://dest.test/')}`), 'https://dest.test/');
  assert.equal(go(['||s.test/r?$doc,domain=other.test,urlskip=?u'], `https://s.test/r?u=${enc('https://dest.test/')}`), null);
  assert.equal(urlSkip('https://p.test/jump.php?https%3A%2F%2Fdest.test%2F', false, ['&1']), 'https://dest.test/');
  assert.equal(parseSkip('||a.test^$doc'), null);
});

test("Brave's debounce rules, as DebounceRule::Apply does (the rules Kona ships)", () => {
  assert.equal(braveSkip(`https://t.cfjump.com/1/2?Url=${enc('https://shop.test/p')}`), 'https://shop.test/p');
  assert.equal(braveSkip(`https://x.ouo.today/go?cr=${Buffer.from('https://shop.test/b').toString('base64url')}`), 'https://shop.test/b'); // base64url, no padding
  assert.equal(braveSkip(`https://a.awstrack.me/L0/${enc('https://shop.test/l')}/1/abc`), 'https://shop.test/l'); // regex on the path
  assert.equal(braveSkip('https://www.shareasale.com/r.cfm?b=1&urllink=shop.test%2Fs'), 'https://shop.test/s'); // scheme prepended
  assert.equal(braveSkip('https://www.shareasale.com/r.cfm?urllink=https%3A%2F%2Fshop.test%2F'), undefined); // ...but a full address there is a broken rule
  assert.equal(braveSkip('https://y2u.be/abc123'), 'https://www.youtube.com/watch?v=abc123'); // template
  assert.equal(braveSkip('https://www.google.com/amp/s/news.test/story.amp'), 'https://news.test/story.amp'); // Google's AMP viewer
  // never to the same site, to a host without a site, or to something that isn't a web address
  assert.equal(braveSkip(`https://t.cfjump.com/1?Url=${enc('https://www.cfjump.com/x')}`), undefined);
  assert.equal(braveSkip(`https://t.cfjump.com/1?Url=${enc('https://intranet/x')}`), undefined);
  assert.equal(braveSkip(`https://t.cfjump.com/1?Url=${enc('file:///c:/x')}`), undefined);
  assert.equal(braveSkip('https://shop.test/?Url=https%3A%2F%2Fother.test%2F'), undefined);
  // match patterns: "*." is the host and its subdomains, the path part covers the query, any port unless one is named
  const re = matchPattern('*://*.lt.acemlna.com/Prod/link-tracker?*');
  assert.deepEqual(['https://lt.acemlna.com/Prod/link-tracker?a', 'http://x.lt.acemlna.com:8080/Prod/link-tracker?b', 'https://xlt.acemlna.com/Prod/link-tracker?a', 'https://lt.acemlna.com/Prod/link-tracker'].map((u) => re.test(u)),
    [true, true, false, false]);
});

test('A load is not sent to the same place twice (a destination that redirects back to the tracker would loop)', () => {
  const rules = ['||s.test/r?$doc,urlskip=?u'].map(parseSkip);
  const url = `https://s.test/r?u=${enc('https://dest.test/')}`;
  assert.equal(skip(rules, page(url), false, 'loop'), 'https://dest.test/');
  assert.equal(skip(rules, page(url), false, 'loop'), null); // the same request, redirected back: it goes to the tracker
  assert.equal(skip(rules, page(url), false, 'another click'), 'https://dest.test/');
});

test("AMP: to the page it is a copy of, as Brave's De-AMP decides", () => {
  const { deAmp } = require('../../main/security/link-skip');
  assert.equal(deAmp('amp1', 'https://news-test.cdn.ampproject.org/c/s/news.test/a', 'https://news.test/a', ''), true);
  assert.equal(deAmp('amp1', 'https://news-test.cdn.ampproject.org/c/s/news.test/a', 'https://news.test/a', ''), false); // the original sent back to it: a loop
  assert.equal(deAmp('amp1', 'https://news.test/b.amp', 'https://news.test/b', ''), true); // another AMP page
  assert.equal(deAmp('amp2', 'https://news.test/a/', 'https://news.test/a', ''), false); // the page itself
  assert.equal(deAmp('amp3', 'https://news.test/amp/a', 'https://news.test/a', 'https://news.test/a'), false); // where the person came from
  assert.equal(deAmp('amp4', 'https://news.test/amp/a', 'javascript:alert(1)', ''), false);
  assert.equal(deAmp('amp5', 'https://news.test/amp/a', 'not an address', ''), false);
});
