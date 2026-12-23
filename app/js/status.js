// La riga in basso: avvisi, stato e cosa non va nel segnale.
import { DEMO } from './devices.js';
import { h, text } from './dom.js';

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
    let message = 'Collega la chitarra, metti le cuffie e premi Accendi.';
    let warn = false;
    if (host.power === 'starting') message = 'Accendo…';
    else if (host.power === 'on') {
      warn = true;
      if (audio.input === DEMO) { message = 'Suona la chitarra registrata. Per la tua, apri Audio e scegli l\'ingresso.'; warn = false; }
      else if (db < -80) message = 'Non arriva segnale: controlla il cavo, il tasto INST della scheda e il canale in Audio.';
      else if (db > -1) message = 'Segnale troppo forte: abbassa il gain sulla scheda audio.';
      else if (now - limitedAt < 3000) message = 'Volume al massimo: abbassa Output, Master o Level dei pedali.';
      else if (host.usingBuiltIn) message = 'Stai usando il microfono del computer: metti le cuffie, o può fischiare.';
      else { message = 'Acceso.'; warn = false; }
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
