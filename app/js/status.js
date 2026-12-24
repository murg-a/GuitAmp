// La riga in basso: avvisi, stato e cosa non va nel segnale.
import { DEMO } from './devices.js';
import { h, text } from './dom.js';
import { t } from './i18n.js';

// La protezione finale del motore tiene l'uscita a -1 dBFS: da qui in su sta già lavorando.
export const LIMIT = -1.2;

export function statusLine({ host, audio }) {
  const status = h('span', { role: 'status' });
  let noticeUntil = 0;
  function show(message, warn) {
    text(status, message);
    status.classList.toggle('warn', warn);
  }
  function notice(message, warn = false) {
    show(message, warn);
    noticeUntil = performance.now() + 6000;
  }
  /** Cosa dire quando non c'è un avviso: lo stato, o cosa non va nel segnale. */
  let loudest = 0;
  let loudestAt = 0;
  let limitedAt = -Infinity;
  function idle(s) {
    const now = performance.now();
    if (s && (s.input > loudest || now - loudestAt > 4000)) { loudest = s.input; loudestAt = now; }
    if (s && 20 * Math.log10(Math.max(s.left, s.right) + 1e-9) > LIMIT) limitedAt = now;
    if (now < noticeUntil) return;
    const db = 20 * Math.log10(loudest + 1e-9);
    let message = t('Plug in your guitar, put on your headphones and press Turn on.');
    let warn = false;
    if (host.power === 'starting') message = t('Turning on…');
    else if (host.power === 'on') {
      warn = true;
      if (audio.input === DEMO) { message = t('Playing the recorded guitar. For yours, open Options and choose the input.'); warn = false; }
      else if (db < -80) message = t('No signal: check the cable, the INST button on your audio interface and the channel in Options.');
      else if (db > -1) message = t('Signal too loud: turn down the gain on your audio interface.');
      else if (now - limitedAt < 3000) message = t('Volume at the limit: turn down Output, Master or the Level of the pedals.');
      else if (host.usingBuiltIn) message = t('You are using the computer\'s microphone: wear headphones, or it may squeal.');
      else { message = t('On.'); warn = false; }
    }
    show(message, warn);
  }
  /** All'accensione si riparte da capo. */
  function reset() {
    noticeUntil = 0;
    loudest = 0;
    loudestAt = performance.now();
  }
  return { el: status, notice, idle, reset };
}
