/* Strumenti comuni alle prove jsdom della modalità aula.
   Non serve nessun browser: si caricano le pagine vere del sito in jsdom e al posto del
   broker MQTT c'è un bus in memoria con le stesse regole (trattieni compreso).
   I file si leggono sempre da docs/, cioè dal sito che si pubblica. */
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { webcrypto } = require("node:crypto");

const DOCS = path.join(__dirname, "..", "..", "docs");
const BASE = "https://danilodauria.github.io/grande-quiz/aula/";
const attesa = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/* bus in memoria al posto del broker: consegna i messaggi agli altri client della stessa stanza
   e, se il mittente lo chiede, trattiene l'ultimo per chi arriva dopo */
function creaBus() {
  return {
    stanze: Object.create(null),
    ultimo: Object.create(null),
    collegamenti: [],
    iscrivi(stanza, client, ricevi) {
      (this.stanze[stanza] = this.stanze[stanza] || []).push({ client, ricevi });
      if (this.ultimo[stanza]) setTimeout(() => ricevi(JSON.parse(JSON.stringify(this.ultimo[stanza]))), 0);
    },
    invia(stanza, obj, da, trattieni) {
      if (trattieni) this.ultimo[stanza] = JSON.parse(JSON.stringify(obj));
      (this.stanze[stanza] || []).forEach((x) => {
        if (x.client !== da) setTimeout(() => x.ricevi(JSON.parse(JSON.stringify(obj))), 0);
      });
    },
    togli(client) {
      for (const s in this.stanze) this.stanze[s] = this.stanze[s].filter((x) => x.client !== client);
    },
    /* come fa il WebSocket quando la rete cade: il client muore e arriva «chiuso» */
    rompi(c) {
      c.client.vivo = false;
      c.opz.suStato("chiuso");
      this.togli(c.client);
    },
  };
}

/* una pagina del sito pronta da usare: URL come quello pubblicato, crypto vero, niente rete */
function pagina(file, hash) {
  const url = BASE + file + (hash || "");
  const dom = new JSDOM(fs.readFileSync(path.join(DOCS, "aula", file), "utf8"),
    { url, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w, "crypto", { value: webcrypto, configurable: true });
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  w.scrollTo = () => {};
  w.confirm = () => true;
  const evalFile = (p) => w.eval(fs.readFileSync(path.join(DOCS, p), "utf8"));
  evalFile("assets/comune.js");
  return { dom, w, evalFile };
}

/* al posto di canale.js: nessun broker, solo il bus. Registra i collegamenti in bus.collegamenti
   così le prove possono guardare stanza, chiave e romperli quando serve. */
function canaleFinto(w, bus) {
  const C = w.GQ.canale;
  C.scegli = async () => ({ indice: 0, broker: "wss://finto", ws: { close() {} } });
  C.collega = async (opz) => {
    const client = {
      vivo: true,
      invia: async (o, opt) => {
        if (!client.vivo) return false;
        bus.invia(opz.stanza, o, client, !!(opt && opt.trattieni));
        return true;
      },
      chiudi() { client.vivo = false; bus.togli(client); },
      aperto() { return client.vivo; },
    };
    bus.iscrivi(opz.stanza, client, opz.suMessaggio);
    bus.collegamenti.push({ stanza: opz.stanza, segreto: opz.segreto, client, opz });
    if (opz.suStato) opz.suStato("collegato", "wss://finto");
    return client;
  };
  return C;
}

/* lo schermo dell'aula pronto: qr, dati, canale finto, schermo.js.
   Se serve, `sessione` riporta nella pagina la sessionStorage di una pagina precedente. */
function schermo(bus, sessione) {
  const S = pagina("schermo.html");
  S.evalFile("assets/qr.js");
  S.evalFile("dati/grande-quiz.js");
  S.evalFile("dati/manuale-quiz.js");
  S.evalFile("aula/canale.js");
  canaleFinto(S.w, bus);
  S.avvisi = [];
  S.w.GQ.avviso = (t, tipo) => S.avvisi.push({ t, tipo });
  if (sessione) for (const k of Object.keys(sessione)) S.w.sessionStorage.setItem(k, sessione[k]);
  S.evalFile("aula/schermo.js");
  return S;
}

/* il telefono che apre il link del QR; `memoria` riporta il localStorage di una pagina
   precedente, come quando il browser ricarica la stessa pagina */
function telefono(bus, link, memoria) {
  const P = pagina("telefono.html", new URL(link).hash);
  if (memoria) for (const k of Object.keys(memoria)) P.w.localStorage.setItem(k, memoria[k]);
  P.evalFile("aula/canale.js");
  canaleFinto(P.w, bus);
  P.evalFile("aula/telefono.js");
  return P;
}

/* passa alla domanda successiva: «Prossima domanda» va avanti con un clic solo
   (i conteggi sono un'opzione a parte, con il pulsante «Mostra i conteggi») */
async function prossima(doc, ms = 40) {
  doc.querySelector("#a-avanti").click();
  await attesa(ms);
}

/* il localStorage di una pagina, per farlo ritrovare alla successiva */
function memoriaDi(P) {
  const out = {};
  for (let i = 0; i < P.w.localStorage.length; i++) {
    const k = P.w.localStorage.key(i);
    out[k] = P.w.localStorage.getItem(k);
  }
  return out;
}

function sessioneDi(S) {
  const out = {};
  for (let i = 0; i < S.w.sessionStorage.length; i++) {
    const k = S.w.sessionStorage.key(i);
    out[k] = S.w.sessionStorage.getItem(k);
  }
  return out;
}

module.exports = { DOCS, BASE, attesa, creaBus, pagina, canaleFinto, schermo, telefono, memoriaDi, sessioneDi, prossima };
