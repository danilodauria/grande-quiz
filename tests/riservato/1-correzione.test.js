/* Un file .json esportato dalla modalità aula passa davvero dal correttore
   dell'area riservata: signica che i campi tolti da `impostazioni`
   (timerSecondi, schedaMinuti, alloScadere) e il nuovo `quante` non rompono la
   correzione. Il correttore si carica dalla pagina vera e apre una cassaforte
   di prova costruita qui (chiavi scelte in modo che si sappia il punteggio). */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");
const { JSDOM } = require("jsdom");
const { webcrypto } = require("node:crypto");
const { DOCS, attesa, creaBus, schermo, telefono, prossima } = require("../aula/aiuto");

const PASSWORD = "prova-cassaforte-2026";
const SEGRETO_TOTP = "JBSWY3DPEHPK3PXP";        // segreto di prova, non è quello vero

/* attende che una condizione diventi vera (le operazioni sono asincrone) */
async function aspetta(come, ms = 20000, cosa = "condizione") {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = come(); if (v) return v; await attesa(25); }
  throw new Error("tempo scaduto in attesa di " + cosa);
}

/* la pagina dell'area riservata, con la cassaforte di prova al posto di cassaforte.bin */
async function paginaRiservata(cassaforte) {
  const dom = new JSDOM(fs.readFileSync(path.join(DOCS, "riservato", "index.html"), "utf8"),
    { url: "https://danilodauria.github.io/grande-quiz/riservato/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w, "crypto", { value: webcrypto, configurable: true });
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  w.scrollTo = () => {};
  w.alert = () => {};
  w.print = () => {};
  const evalFile = (p) => w.eval(fs.readFileSync(path.join(DOCS, p), "utf8"));
  ["assets/comune.js", "assets/cassaforte.js", "dati/grande-quiz.js", "dati/manuale-quiz.js"].forEach(evalFile);

  const byte = await w.GQC.chiudi(cassaforte, PASSWORD);
  w.fetch = () => Promise.resolve({ ok: true,
    arrayBuffer: () => Promise.resolve(byte.buffer.slice(byte.byteOffset, byte.byteOffset + byte.byteLength)) });
  evalFile("riservato/riservato.js");
  return { dom, w };
}

async function main() {
  /* ---------- 1. una prova vera in aula, conclusa con un export ---------- */
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  const N = 10;                                    // le scelte disponibili in aula: 10, 20, 30 o tutte
  sa.querySelector("#a-quante").value = String(N);
  sa.querySelector("#a-mescola").checked = false;
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const link = sa.querySelector(".a-link code").textContent;
  const P = telefono(bus, link);
  const pa = P.w.document;
  await attesa(30);
  pa.querySelector("#a-nome").value = "Maria Rossi";
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(80);

  /* dieci domande: il telefono tocca sempre la prima opzione */
  for (let k = 0; k < N; k++) {
    const bt = pa.querySelectorAll(".a-risp-bt");
    assert.ok(bt.length >= 2, "il telefono non mostra le risposte alla domanda " + (k + 1));
    bt[0].click();
    await attesa(40);
    if (k < N - 1) await prossima(sa, 40);
  }
  sa.querySelector("#a-avanti").click();          // «Termina il quiz»
  await attesa(80);

  const esportati = [];
  S.w.GQ.scaricaFile = (nome, contenuto) => esportati.push({ nome, contenuto });
  sa.querySelector("[data-scarica]").click();
  await attesa(30);
  assert.strictEqual(esportati.length, 1, "lo schermo dell'aula non ha esportato il file");
  const dati = JSON.parse(esportati[0].contenuto);

  console.log("file esportato:", esportati[0].nome, "· impostazioni:", JSON.stringify(dati.impostazioni));
  assert.deepStrictEqual(Object.keys(dati.impostazioni).sort(), ["ambito", "indietro", "modalita", "ordine", "quante"],
    "impostazioni non ha esattamente i campi attesi: " + JSON.stringify(dati.impostazioni));
  for (const tolto of ["timerSecondi", "schedaMinuti", "alloScadere"]) {
    assert.ok(!(tolto in dati.impostazioni), "`impostazioni` contiene ancora " + tolto);
  }
  assert.strictEqual(dati.impostazioni.quante, N, "`quante` non dice quante domande sono state fatte");
  assert.strictEqual(dati.domande.length, N, "il file non elenca le domande fatte");
  assert.deepStrictEqual(Object.keys(dati.answers).map(Number).sort((a, b) => a - b), dati.domande.slice().sort((a, b) => a - b),
    "le risposte non coprono le domande del file");

  /* ---------- 2. la cassaforte con le chiavi: le prime due giuste ---------- */
  const perNumero = new Map(Array.from(S.w.GQ_QUIZ.grande.domande).map((d) => [d.n, d]));
  const sbagliata = (tipo, data) => tipo === "vf" ? (data === "Vero" ? "Falso" : "Vero")
    : ["A", "B", "C", "D"].filter((l) => l !== data)[0];
  const chiavi = {};
  dati.domande.forEach((n, i) => {
    const data = dati.answers[String(n)];
    const tipo = perNumero.get(n).tipo;
    chiavi[String(n)] = { giusta: i < 2 ? data : sbagliata(tipo, data), spiega: "Spiegazione di prova." };
  });
  const cassaforte = { chiavi: { grande: chiavi, manuale: {} },
    sicurezza: { totp: SEGRETO_TOTP, emergenzaHash: "0".repeat(64) } };

  /* ---------- 3. l'area riservata vera: password, Authenticator, correzione ---------- */
  const R = await paginaRiservata(cassaforte);
  const w = R.w, ra = w.document;
  const campo = await aspetta(() => ra.querySelector("#pw"), 20000, "la richiesta della password");
  campo.value = PASSWORD;
  ra.querySelector("#f-pw").dispatchEvent(new w.Event("submit", { cancelable: true }));

  const cifre = await aspetta(() => {
    const c = ra.querySelectorAll("[data-c]");
    return c.length === 6 ? Array.from(c) : null;
  }, 30000, "il codice dell'Authenticator (la cassaforte si sta aprendo)");
  const codice = await w.GQC.totp(SEGRETO_TOTP, Date.now());
  codice.split("").forEach((c, i) => { cifre[i].value = c; });
  ra.querySelector("#f-totp").dispatchEvent(new w.Event("submit", { cancelable: true }));
  await aspetta(() => ra.querySelector("#blocca"), 15000, "il cruscotto dell'area riservata");
  console.log("cassaforte di prova aperta: il cruscotto è visibile");

  /* il file dell'aula, così com'è, passa dal correttore */
  const scheda = w._gqRis.correggi(dati);
  console.log("correzione:", scheda.giuste + "/" + scheda.chiuse, "=", scheda.pct + "%",
    "· modalità:", scheda.modalita, "· timer:", scheda.timer);

  assert.strictEqual(scheda.quiz, "grande", "il correttore non riconosce il quiz del file");
  assert.strictEqual(scheda.chiuse, N, "il correttore non ha valutato tutte le domande del file");
  assert.strictEqual(scheda.voci.length, N, "il dettaglio non ha una voce per domanda");
  assert.strictEqual(scheda.giuste, 2, "punteggio sbagliato: " + scheda.giuste + "/" + scheda.chiuse);
  assert.strictEqual(scheda.pct, 20, "percentuale sbagliata: " + scheda.pct);
  assert.strictEqual(scheda.aperte, 0, "in aula non ci sono domande aperte");
  /* il correttore gira nell'altro realm di jsdom: gli array si confrontano come testo */
  assert.strictEqual(JSON.stringify(Array.from(scheda.voci, (v) => v.esito)), JSON.stringify(["giusta", "giusta"].concat(Array(N - 2).fill("sbagliata"))),
    "esiti sbagliati: " + scheda.voci.map((v) => v.esito).join(","));

  /* i campi tolti da impostazioni non lasciano il correttore a metà */
  assert.strictEqual(scheda.modalita, "aula", "il correttore non legge più la modalità: " + scheda.modalita);
  assert.ok(scheda.timer == null, "il correttore si aspetta ancora timerSecondi: " + scheda.timer);
  assert.strictEqual(scheda.scadute, 0, "le domande scadute dovrebbero essere zero");
  assert.strictEqual(scheda.media, null, "in aula non ci sono tempi: la media deve restare vuota");
  assert.strictEqual(scheda.info.nome, "Maria Rossi", "il correttore non legge il nome dal file");
  assert.strictEqual(scheda.info.gruppo, "Modalità aula", "il correttore non legge il gruppo dal file");
  const livelli = Object.keys(scheda.perLiv);
  assert.ok(livelli.length >= 1, "manca il riepilogo per livello");
  assert.strictEqual(livelli.reduce((s, l) => s + scheda.perLiv[l].totale, 0), N, "i livelli non sommano le domande del file");
  assert.ok(scheda.voci.every((v) => v.giusta), "una voce è senza risposta giusta (chiave non letta)");

  console.log("PROVE DELLA CORREZIONE DEL FILE DELL'AULA SUPERATE");
  process.exit(0);          // la pagina dell'area riservata tiene attivi i suoi timer: si chiude qui
}

main().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
