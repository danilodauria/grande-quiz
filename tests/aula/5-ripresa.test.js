/* Refresh/crash dello schermo a metà aula: stessa stanza e stessa chiave (quindi stesso QR),
   stessi partecipanti, stesse risposte e stessa domanda in corso.
   Si simula il refresh davvero: si chiude la pagina e se ne apre una nuova con la stessa
   sessionStorage, che è quella che usa il browser. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, sessioneDi, prossima } = require("./aiuto");

(async () => {
  /* ---------- 1. aula aperta, due telefoni, si passa alla domanda 2 ---------- */
  const bus = creaBus();
  const S1 = schermo(bus);
  const sa = S1.w.document;
  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-mescola").checked = false;      // ordine del libro: domanda 2 prevedibile
  sa.querySelector("#a-form").dispatchEvent(new S1.w.Event("submit", { cancelable: true }));
  await attesa(100);
  const link = sa.querySelector(".a-link code").textContent;
  const primo = bus.collegamenti[0];
  assert.ok(primo, "l'aula non si è aperta");

  const P = telefono(bus, link);
  const pa = P.w.document;
  await attesa(40);
  pa.querySelector("#a-nome").value = "Maria Rossi";
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(100);
  pa.querySelectorAll(".a-risp-bt")[1].click();        // Maria risponde alla domanda 1
  await attesa(60);
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent), "la risposta non è arrivata allo schermo");

  const P2 = telefono(bus, link);
  const pa2 = P2.w.document;
  await attesa(40);
  pa2.querySelector("#a-nome").value = "Luca Bianchi";
  pa2.querySelector("#a-entra").dispatchEvent(new P2.w.Event("submit", { cancelable: true }));
  await attesa(100);
  pa2.querySelectorAll(".a-risp-bt")[2].click();       // e Luca alla stessa domanda 1
  await attesa(60);
  assert.ok(/2 risposte/.test(sa.querySelector("#a-risp").textContent), "la risposta di Luca non è arrivata");

  await prossima(sa);                                  // domanda 2
  await attesa(40);
  assert.ok(/Domanda 2 di 10/.test(sa.querySelector(".a-n").textContent), "lo schermo non è alla seconda domanda");
  pa.querySelectorAll(".a-risp-bt")[0].click();        // Maria risponde alla domanda 2
  await attesa(80);

  const nomiPrima = sa.querySelector("#a-nomi").textContent;
  assert.ok(/Maria Rossi/.test(nomiPrima) && /Luca Bianchi/.test(nomiPrima), "i due nomi non sono sullo schermo");
  assert.ok(/2 partecipanti/.test(sa.querySelector("#a-conta").textContent), "il conteggio partecipanti è sbagliato");
  const sessione = sessioneDi(S1);
  assert.ok(sessione["gq.aula.schermo"], "lo stato non è stato salvato nella sessione del browser");
  const salvato = JSON.parse(sessione["gq.aula.schermo"]);
  console.log("salvato: fase", salvato.fase, "| domande", salvato.domande.length, "| i", salvato.i,
    "| partecipanti", Object.keys(salvato.partecipanti).length,
    "| risposte", Object.keys(salvato.risposte).join("+"), "| byte", sessione["gq.aula.schermo"].length);

  /* ---------- 2. crash/refresh: si chiude la pagina e si riapre con la stessa sessione ---------- */
  S1.w.close();                                        // chiude anche il canale, come un refresh vero
  bus.collegamenti.length = 0;
  const S2 = schermo(bus, sessione);
  const sb = S2.w.document;
  await attesa(200);

  assert.ok(/Aula\s*<b class="a-codice">/.test(sb.querySelector("main").innerHTML), "non si è tornati nella vista dell'aula");
  assert.strictEqual(sb.querySelector(".a-link code").textContent, link, "il link (e quindi il QR) è cambiato");
  const dopo = bus.collegamenti[0];
  assert.ok(dopo, "dopo il refresh il canale non è stato riaperto");
  console.log("dopo il refresh — stanza:", dopo.stanza, "| chiave identica:", dopo.segreto === primo.segreto);
  assert.strictEqual(dopo.stanza, primo.stanza, "la stanza è cambiata dopo il refresh");
  assert.strictEqual(dopo.segreto, primo.segreto, "la chiave è cambiata dopo il refresh");

  /* la domanda in corso è la stessa */
  assert.ok(/Domanda 2 di 10/.test(sb.querySelector(".a-n").textContent), "dopo il refresh non è la domanda 2");
  /* alla domanda 2 ha risposto solo Maria: una risposta, non due */
  assert.ok(/1 risposta/.test(sb.querySelector("#a-risp").textContent), "la risposta alla domanda 2 non c'è più: " + sb.querySelector("#a-risp").textContent);
  const nomiDopo = sb.querySelector("#a-nomi").textContent;
  assert.ok(/Maria Rossi/.test(nomiDopo) && /Luca Bianchi/.test(nomiDopo), "i partecipanti non ci sono più");
  assert.ok(/2 partecipanti/.test(sb.querySelector("#a-conta").textContent), "il conteggio partecipanti è cambiato");
  assert.ok(/Collegato/.test(sb.querySelector("#a-canale").textContent), "il canale non risulta collegato dopo il refresh");
  assert.strictEqual(sb.querySelector("#a-riaggancia").hidden, true, "il pulsante Ricollega non deve vedersi col canale su");

  /* il broker ha di nuovo la domanda in corso trattenuta, per chi si ricollega */
  const trattenuto = bus.ultimo[primo.stanza];
  assert.ok(trattenuto && trattenuto.t === "stato" && trattenuto.domanda && trattenuto.domanda.n === salvato.domande[1],
    "dopo il refresh la domanda in corso non è stata ritrasmessa");

  /* ---------- 3. si finisce il quiz: le risposte raccolte prima del crash ci sono ---------- */
  const scaricati = [];
  S2.w.GQ.scaricaFile = (nome, testo) => scaricati.push({ nome, dati: JSON.parse(testo) });
  for (let i = 0; i < 12 && !/Quiz concluso/.test(sb.querySelector("main").textContent); i++) {
    await prossima(sb, 15);
  }
  assert.ok(/Quiz concluso/.test(sb.querySelector("main").textContent), "il quiz non è finito");
  sb.querySelector("#a-tutte").click();
  await attesa(1200);
  assert.strictEqual(scaricati.length, 2, "non sono stati esportati due file");
  const perNome = {};
  scaricati.forEach((f) => { perNome[f.dati.info.nome] = f.dati.answers; });
  console.log("file esportati:", scaricati.map((f) => f.dati.info.nome).join(" | "));
  assert.strictEqual(Object.keys(perNome["Maria Rossi"]).length, 2, "Maria dovrebbe avere due risposte");
  assert.strictEqual(Object.keys(perNome["Luca Bianchi"]).length, 1, "Luca dovrebbe avere una risposta");
  assert.strictEqual(Object.keys(perNome["Luca Bianchi"])[0], String(salvato.domande[0]), "la risposta di Luca non è quella della domanda 1");

  /* ---------- 4. la fine partita si riprende, e «Nuova aula» cancella la sessione ---------- */
  const S3 = schermo(bus, sessioneDi(S2));
  await attesa(120);
  const sc = S3.w.document;
  assert.ok(/Quiz concluso/.test(sc.querySelector("main").textContent), "dopo il refresh la vista di fine non è tornata");
  assert.ok(/Maria Rossi/.test(sc.querySelector("main").textContent) && /Luca Bianchi/.test(sc.querySelector("main").textContent),
    "nella ripresa di fine partita mancano i partecipanti");
  sc.querySelector("#a-nuova").click();
  await attesa(60);
  assert.ok(/Apri l'aula/.test(sc.querySelector("main").textContent), "«Nuova aula» non è tornato alla schermata iniziale");
  assert.strictEqual(sc.querySelector("#a-quante").value, "10", "dopo la ripresa la scelta «10 domande» deve restare impostata");
  assert.strictEqual(S3.w.sessionStorage.getItem("gq.aula.schermo"), null, "dopo «Nuova aula» la sessione deve essere cancellata");

  console.log("PROVE DELLA RIPRESA AULA SUPERATE");
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
