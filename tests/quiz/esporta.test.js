/* Export del quiz normale (docs/quiz/quiz.js), pilotato con jsdom: nessun browser.
   Controlla che `impostazioni.quante` dica quante domande sono state fatte davvero,
   con lo stesso significato dell'aula: numero reale, anche quando sono tutte. */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");
const { JSDOM } = require("jsdom");

const DOCS = path.join(__dirname, "..", "..", "docs");
const attesa = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function impostazioniDi(quante) {
  return { quiz: "grande", modo: "scheda", ambito: "tutte", capitoli: [], livelli: [], quante: quante,
    ordine: "sequenza", mescolaRisposte: true, timer: false, secondi: 20, scadenza: "avanti", indietro: false,
    pausa: true, suono: false, schedaTimer: false, schedaMinuti: 10,
    info: { nome: "Maria Rossi", centro: "", gruppo: "", data: "2026-11-28", livello: "", note: "" } };
}

async function esportaCon(quante) {
  /* le pagine vere del sito, senza i loro <script src>: gli script si eseguono a mano, in ordine */
  const html = fs.readFileSync(path.join(DOCS, "quiz", "index.html"), "utf8").replace(/<script[^>]*><\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://danilodauria.github.io/grande-quiz/quiz/index.html",
    runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {} });
  w.localStorage.setItem("gq.impostazioni", JSON.stringify(impostazioniDi(quante)));
  const evalFile = (p) => w.eval(fs.readFileSync(path.join(DOCS, p), "utf8"));
  evalFile("assets/comune.js");
  evalFile("dati/grande-quiz.js");
  evalFile("dati/manuale-quiz.js");
  const scaricati = [];
  evalFile("quiz/quiz.js");
  w.GQ.scaricaFile = (nome, testo) => scaricati.push({ nome, dati: JSON.parse(testo) });

  const d = w.document;
  const clic = (sel) => { const b = d.querySelector(sel); if (b) { b.click(); return true; } return false; };
  for (let i = 0; i < 6 && clic('[data-az="avanti"]'); i++) await attesa(20);
  clic('[data-az="inizia"]');
  await attesa(120);
  /* modalità scheda: «Ho finito» chiede conferma e poi porta alla consegna */
  for (let i = 0; i < 6 && !d.querySelector('[data-az="esporta"]'); i++) {
    clic('[data-az="concludi"]');
    await attesa(60);
    clic(".velo [data-si]");
    await attesa(80);
  }
  assert.ok(d.querySelector('[data-az="esporta"]'), "non si è arrivati alla schermata di consegna");
  clic('[data-az="esporta"]');
  await attesa(80);
  assert.strictEqual(scaricati.length, 1, "non è stato esportato il file");
  w.close();
  return scaricati[0].dati;
}

(async () => {
  const cinque = await esportaCon(5);
  console.log("5 domande scelte →", JSON.stringify(cinque.impostazioni), "| domande nel file:", cinque.domande.length);
  assert.strictEqual(cinque.impostazioni.quante, 5, "quante deve dire 5");
  assert.strictEqual(cinque.domande.length, 5, "il file deve elencare 5 domande");
  assert.strictEqual(cinque.impostazioni.ambito, "tutte", "ambito deve restare la parola «tutte»");
  assert.strictEqual(cinque.impostazioni.modalita, "scheda", "modalita sbagliata");
  assert.ok(!JSON.stringify(cinque).includes("giusta"), "il file esportato non deve contenere soluzioni");

  const tutte = await esportaCon(0);          // 0 = tutte, come nel questionario delle impostazioni
  console.log("tutte le domande →", JSON.stringify(tutte.impostazioni), "| domande nel file:", tutte.domande.length);
  assert.strictEqual(tutte.impostazioni.quante, tutte.domande.length, "quante deve essere il numero reale di domande fatte");
  assert.ok(tutte.impostazioni.quante > 200, "con «tutte» quante non può essere 0: deve dire quante ne sono state fatte");

  console.log("PROVE DELL'EXPORT DEL QUIZ SUPERATE");
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
