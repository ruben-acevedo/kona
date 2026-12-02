'use strict';
// Default browser: links opened by other programs become tabs; and, while Kona isn't the
// default browser, a thin bar below the toolbar offers tl("Make default"). Closing the
// bar lasts until Kona is opened again. Windows doesn't let an app make itself the default:
// the button opens Settings on Kona's page, and the bar goes away when the person confirms there.

api?.on('tab:external', (url) => newTab(url, false));

const defaultBar = { dismissed: false, waiting: false };

function showInfobar(on) {
  document.body.classList.toggle('infobar-on', on);
}

async function checkDefault() {
  if (typeof restoreBar !== 'undefined' && restoreBar.open) return; // "Restore tabs" goes first
  if (defaultBar.dismissed || library.isPrivate?.()) { showInfobar(false); return; }
  const st = (await api?.defaultStatus?.()) || { registered: false };
  if (!st.registered || st.isDefault) {
    if (st.isDefault && defaultBar.waiting) toast(tl('Kona is now your default browser'));
    defaultBar.waiting = false;
    showInfobar(false);
    return;
  }
  $('#ib-text').textContent = defaultBar.waiting
    ? tl('In Windows Settings, click “Set default” next to Kona.')
    : tl('Kona isn’t your default browser.');
  $('#ib-yes').textContent = defaultBar.waiting ? tl('Open Settings again') : tl('Make default');
  showInfobar(true);
}

$('#ib-yes').addEventListener('click', async () => {
  if (typeof restoreBar !== 'undefined' && restoreBar.open) return;
  sfx.play('select');
  defaultBar.waiting = true;
  await api?.defaultSet();
  checkDefault();
});
$('#ib-close').addEventListener('click', () => {
  if (typeof restoreBar !== 'undefined' && restoreBar.open) return;
  sfx.play('close');
  defaultBar.dismissed = true;
  showInfobar(false);
});
// back from Windows Settings: check again
api?.on('win:state', ({ focused }) => { if (focused && defaultBar.waiting) checkDefault(); });

hydrateIcons($('#infobar'));
setTimeout(checkDefault, 1500);
