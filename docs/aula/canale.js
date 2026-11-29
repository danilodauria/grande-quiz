/* ==========================================================================
   IL GRANDE QUIZ DELL'INFORMATICA — Modalità aula · canale cifrato
   Un piccolo client MQTT 3.1.1 su WebSocket, senza librerie, che passa da un
   broker pubblico gratuito (HiveMQ, EMQX, Mosquitto o, per le reti che aprono
   soltanto la 443, shiftr.io: il primo che risponde).
   Ogni messaggio è cifrato con AES-GCM 256: la chiave viaggia solo nel QR, il
   broker vede soltanto testo illeggibile e il nome casuale della stanza.
   Adattato dal «Tutor Digitale» di Danilo D'Auria.
   Codice: © 2026 Danilo D'Auria · licenza MIT
   ========================================================================== */

window.GQ = window.GQ || {};

(function () {
  "use strict";

  /* Ogni broker porta la sua porta; l'ultimo (indice 3) viaggia sulla 443 con
     credenziali pubblicate dallo stesso broker: serve alle reti scolastiche che
     lasciano passare solo la 443. Lì il timeout è più breve perché è l'ultima
     spiaggia: meglio dirlo subito se non risponde. */
  const BROKER = [
    { url: "wss://broker.hivemq.com:8884/mqtt" },
    { url: "wss://broker.emqx.io:8084/mqtt" },
    { url: "wss://test.mosquitto.org:8081/mqtt" },
    { url: "wss://public.cloud.shiftr.io:443", utente: "public", parola: "public", timeout: 4500 }
  ];
  const RADICE = "grandequiz/aula/v1/";
  /* il broker che ha funzionato si ricorda: la volta dopo si prova per primo */
  const CHIAVE_BROKER = "gq.aula.broker";
  function ricorda(i) { try { localStorage.setItem(CHIAVE_BROKER, BROKER[i].url); } catch (e) { /* niente memoria */ } }
  function indiceRicordato() {
    let u = null;
    try { u = localStorage.getItem(CHIAVE_BROKER); } catch (e) { /* niente memoria */ }
    for (let i = 0; u && i < BROKER.length; i++) if (BROKER[i].url === u) return i;
    return 0;
  }
  const ALFABETO = "abcdefghjkmnpqrstuvwxyz23456789";
  const enc = new TextEncoder(), dec = new TextDecoder();
  /* lo standard vuole frame binari, ma qualche broker manda pezzi di pacchetto in frame di testo */
  function byteDi(e) { return typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data); }

  /* ------------------------------------------------------------ pacchetti MQTT */
  function lung(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
  function str(s) { const b = enc.encode(s); return [b.length >> 8, b.length & 255].concat(Array.from(b)); }
  function pacchetto(tipo, corpo) { return new Uint8Array([tipo].concat(lung(corpo.length)).concat(corpo)); }
  /* 0x02 = sessione pulita; se il broker vuole credenziali si aggiungono username e
     password (0x80 | 0x40): per il broker della 443 sono «public» / «public», scritte
     qui nel pacchetto CONNECT, mai in chiaro nei messaggi cifrati */
  function connect(idCliente, keepAlive, cred) {
    let flag = 2, extra = [];
    if (cred && cred.utente) { flag |= 0xc0; extra = str(cred.utente).concat(str(cred.parola || "")); }
    const corpo = str("MQTT").concat([4, flag, keepAlive >> 8, keepAlive & 255]).concat(str(idCliente)).concat(extra);
    return pacchetto(0x10, corpo);
  }
  function subscribe(id, topic) { return pacchetto(0x82, [id >> 8, id & 255].concat(str(topic)).concat([0])); }
  function publish(topic, dati, trattieni) { return pacchetto(trattieni ? 0x31 : 0x30, str(topic).concat(Array.from(dati))); }
  /* estrae i pacchetti completi da un buffer: [{tipo, corpo}], resto */
  function leggiPacchetti(buf) {
    const out = []; let i = 0;
    while (i < buf.length) {
      let molt = 1, n = 0, j = i + 1, b;
      do { if (j >= buf.length) return { pacchetti: out, resto: buf.slice(i) }; b = buf[j++]; n += (b & 127) * molt; molt *= 128; } while (b & 128);
      if (j + n > buf.length) return { pacchetti: out, resto: buf.slice(i) };
      out.push({ tipo: buf[i] >> 4, corpo: buf.slice(j, j + n) });
      i = j + n;
    }
    return { pacchetti: out, resto: new Uint8Array(0) };
  }

  /* ------------------------------------------------------------ cifratura */
  function b64u(u) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function deb64u(t) { const s = atob(String(t).replace(/-/g, "+").replace(/_/g, "/")); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
  /* 16 byte casuali (22 caratteri): stanno nel QR insieme alla stanza */
  function nuovaChiave() { return b64u(crypto.getRandomValues(new Uint8Array(16))); }
  /* la stanza porta il broker scelto dallo schermo (b0-…-b3-): chi apre il QR
     finisce sullo stesso broker, non su uno a caso */
  function nuovaStanza(indice) {
    const r = crypto.getRandomValues(new Uint8Array(12));
    const s = Array.from(r).map(function (x) { return ALFABETO[x % ALFABETO.length]; }).join("");
    const i = Number(indice);
    return i >= 0 && i < BROKER.length ? "b" + i + "-" + s : s;
  }
  function indiceStanza(stanza) { const m = /^b([0-9])-/.exec(String(stanza || "")); const i = m ? Number(m[1]) : -1; return i >= 0 && i < BROKER.length ? i : -1; }
  /* si parte dal broker scritto nella stanza (b0-, b1-, b2-, b3-) e poi si prova in
     cerchio; senza stanza si parte da quello che ha funzionato l'ultima volta.
     Restituisce gli indici, non gli indirizzi. */
  function ordineBroker(stanza) {
    const i = indiceStanza(stanza);
    const inizio = i >= 0 ? i : indiceRicordato();
    return BROKER.map(function (_, k) { return (inizio + k) % BROKER.length; });
  }
  async function chiaveAes(segreto) {
    const impronta = await crypto.subtle.digest("SHA-256", deb64u(segreto));   // 16 byte → 32 byte
    return crypto.subtle.importKey("raw", impronta, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }
  async function cifra(chiave, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, chiave, enc.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return out;
  }
  async function decifra(chiave, dati) {
    const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: dati.slice(0, 12) }, chiave, dati.slice(12));
    return JSON.parse(dec.decode(new Uint8Array(p)));
  }

  /* ------------------------------------------------------------ collegamento */
  function provaBroker(b, idCliente) {
    const url = b.url;
    return new Promise(function (ok, ko) {
      let ws; try { ws = new WebSocket(url, "mqtt"); } catch (e) { ko(e); return; }
      ws.binaryType = "arraybuffer";
      const t = setTimeout(function () { try { ws.close(); } catch (e) {} ko(new Error("timeout " + url)); }, b.timeout || 7000);
      ws.onopen = function () { ws.send(connect(idCliente, 45, b)); };
      ws.onerror = function () { clearTimeout(t); ko(new Error("errore " + url)); };
      let buf = new Uint8Array(0);
      ws.onmessage = function (e) {
        const n = byteDi(e), u = new Uint8Array(buf.length + n.length); u.set(buf); u.set(n, buf.length);
        const r = leggiPacchetti(u); buf = r.resto;
        if (!r.pacchetti.length) return;               // CONNACK non ancora completo
        const p = r.pacchetti[0];
        clearTimeout(t); ws.onmessage = null; ws.onerror = null;
        if (p.tipo === 2 && p.corpo[1] === 0) { ws._resto = buf; ok(ws); }
        else { ws.close(); ko(new Error("rifiutato " + url)); }
      };
    });
  }

  /* opz: { stanza, segreto, connessione, suMessaggio(obj), suStato(testo) } */
  async function collega(opz) {
    if (!window.crypto || !crypto.subtle) throw new Error("Serve una connessione sicura (https) o l'app installata.");
    const io = "gq" + nuovaStanza();
    const chiave = await chiaveAes(opz.segreto);
    const elenco = opz.broker || ordineBroker(opz.stanza);
    let ws = null, usato = "";
    if (opz.connessione && opz.connessione.ws) { ws = opz.connessione.ws; usato = opz.connessione.broker || ""; }
    else for (const i of elenco) {
      try { ws = await provaBroker(BROKER[i], io); usato = BROKER[i].url; ricorda(i); break; } catch (e) { /* prova il successivo */ }
    }
    if (!ws) throw new Error("Nessun canale raggiungibile: serve Internet su entrambi i dispositivi.");
    const topic = RADICE + opz.stanza;
    let buffer = ws._resto || new Uint8Array(0), aperto = true, idSub = 1, visti = {};
    ws.send(subscribe(idSub++, topic));
    const ping = setInterval(function () { if (ws.readyState === 1) ws.send(new Uint8Array([0xC0, 0])); }, 25000);
    ws.onmessage = async function (e) {
      const nuovo = byteDi(e);
      if (buffer.length + nuovo.length > 2 * 1024 * 1024) { buffer = new Uint8Array(0); return; }   // pacchetto anomalo: si scarta
      const tutto = new Uint8Array(buffer.length + nuovo.length);
      tutto.set(buffer); tutto.set(nuovo, buffer.length);
      const r = leggiPacchetti(tutto); buffer = r.resto;
      for (const p of r.pacchetti) {
        if (p.tipo !== 3) continue;
        const lt = (p.corpo[0] << 8) | p.corpo[1];
        const dati = p.corpo.slice(2 + lt);
        try {
          const m = await decifra(chiave, dati);
          if (!m || m.__da === io || !opz.suMessaggio) continue;
          /* contro la ripetizione: messaggi vecchi o già visti si scartano */
          const eta = Math.abs(Date.now() - Number(m.__t || 0));
          if (eta > 15 * 60 * 1000) continue;
          const firma = m.__da + "|" + m.__n;
          if (visti[firma]) continue;
          visti[firma] = 1; visti._n = (visti._n || 0) + 1;
          if (visti._n > 5000) { visti = {}; }
          opz.suMessaggio(m);
        } catch (err) { /* messaggio non nostro o alterato: ignorato */ }
      }
    };
    ws.onclose = function () { clearInterval(ping); if (aperto && opz.suStato) opz.suStato("chiuso"); aperto = false; };
    if (opz.suStato) opz.suStato("collegato", usato);
    return {
      broker: usato,
      /* trattieni = il broker conserva l'ultimo messaggio e lo consegna a chi si collega dopo */
      invia: async function (obj, o) {
        if (ws.readyState !== 1) return false;
        ws.send(publish(topic, await cifra(chiave, Object.assign({}, obj, { __da: io, __t: Date.now(), __n: nuovaStanza() })), !!(o && o.trattieni)));
        return true;
      },
      chiudi: function () { aperto = false; clearInterval(ping); try { ws.send(new Uint8Array([0xE0, 0])); ws.close(); } catch (e) {} },
      aperto: function () { return ws.readyState === 1; }
    };
  }

  /* scelta del broker fatta dallo schermo: la stanza nasce con l'indice scelto */
  async function scegli() {
    const io = "gq" + nuovaStanza();
    for (const i of ordineBroker("")) {
      try { const ws = await provaBroker(BROKER[i], io); ricorda(i); return { indice: i, broker: BROKER[i].url, ws: ws }; }
      catch (e) { /* prova il successivo */ }
    }
    return null;
  }

  /* ------------------------------------------------------------ QR, link, etichette */
  function link(stanza, segreto, base) {
    const cartella = base || new URL("./", location.href).href;
    return cartella + "telefono.html#" + stanza + "." + segreto;
  }
  /* accetta un indirizzo intero o solo il pezzo dopo il cancelletto */
  function leggiHash(testo) {
    const m = /(b[0-3]-[a-z0-9]{6,20})\.([A-Za-z0-9_-]{16,64})/.exec(String(testo || ""));
    return m ? { stanza: m[1], segreto: m[2] } : null;
  }
  function etichetta(stanza) { return String(stanza || "").replace(/^b[0-9]-/, "").slice(-4).toUpperCase(); }
  /* il QR del sito arriva a 106 byte: se l'indirizzo è più lungo si mostra il link da aprire */
  function entraInQr(testo) { return enc.encode(String(testo)).length <= 106; }

  GQ.canale = { collega: collega, scegli: scegli, nuovaStanza: nuovaStanza, nuovaChiave: nuovaChiave, link: link,
    leggiHash: leggiHash, etichetta: etichetta, entraInQr: entraInQr, indiceStanza: indiceStanza, ordineBroker: ordineBroker,
    BROKER: BROKER, RADICE: RADICE,
    _test: { connect: connect, subscribe: subscribe, publish: publish, leggiPacchetti: leggiPacchetti, cifra: cifra, decifra: decifra, chiaveAes: chiaveAes } };
})();
