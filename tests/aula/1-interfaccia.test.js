/* Schermo e telefono, dal QR all'esportazione: la prova completa dell'interfaccia aula.
   Senza browser: jsdom, con un bus in memoria al posto del broker. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, prossima } = require("./aiuto");

(async () => {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  assert.strictEqual(sa.querySelectorAll("[data-quiz]").length, 2, "mancano le due scelte di quiz");
  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-mescola").checked = false;
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(60);
  assert.ok(sa.querySelector(".a-codice"), "manca il codice dell'aula");
  assert.match(sa.querySelector(".a-codice").textContent, /^[A-Z0-9]{4}$/);
  assert.ok(sa.querySelector(".a-qr svg"), "manca il QR");
  const link = sa.querySelector(".a-link code").textContent;
  console.log("schermo: aula", sa.querySelector(".a-codice").textContent, "| QR presente |", link.length, "byte");

  const P = telefono(bus, link);
  const pa = P.w.document;
  assert.ok(pa.querySelector("#a-nome"), "il telefono non chiede il nome");
  pa.querySelector("#a-nome").value = "Maria Rossi";
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const testoSchermo = sa.querySelector(".a-testo").textContent;
  assert.ok(pa.querySelector(".a-testo-tel"), "il telefono non mostra la domanda");
  assert.strictEqual(pa.querySelector(".a-testo-tel").textContent, testoSchermo, "telefono e schermo mostrano domande diverse");
  assert.ok(pa.querySelectorAll(".a-risp-bt").length >= 2, "mancano le risposte da toccare");
  console.log("telefono: domanda ricevuta =", testoSchermo.slice(0, 40) + "…");

  pa.querySelector('.a-risp-bt[data-v="B"]').click();
  await attesa(60);
  assert.match(sa.querySelector("#a-risp").textContent, /^1 risposta/, "lo schermo non conta la risposta");
  assert.ok(sa.querySelector("#a-nomi").textContent.includes("Maria Rossi"), "il nome non compare sullo schermo");
  assert.ok(pa.querySelector("#a-inviata").textContent.includes("B"), "il telefono non conferma la risposta");
  console.log("risposta B: arrivata allo schermo (1) e confermata sul telefono");

  pa.querySelector("#a-mano").click();
  await attesa(40);
  assert.ok(sa.querySelector("#a-mani").textContent.includes("Maria Rossi"), "la mano alzata non arriva allo schermo");
  console.log("alzata di mano: il nome compare sullo schermo");

  await prossima(sa);
  assert.strictEqual(pa.querySelector(".a-testo-tel").textContent, sa.querySelector(".a-testo").textContent,
    "il telefono non è passato alla domanda successiva");
  console.log("domanda successiva: telefono aggiornato");

  /* si arriva in fondo: 10 domande, poi la fine */
  for (let i = 1; i < 9; i++) await prossima(sa);
  assert.ok(/Domanda 10 di 10/.test(sa.querySelector(".a-n").textContent), "non si è arrivati alla decima domanda");
  assert.ok(sa.querySelector("#a-avanti").textContent.replace(/\s+/g, " ").includes("Termina il quiz"),
    "l'ultimo pulsante non dice «Termina il quiz»");
  sa.querySelector("#a-avanti").click();          // ultima domanda: si chiude con un clic
  await attesa(80);
  assert.ok(sa.querySelector("[data-scarica]"), "manca il pulsante di scarico per partecipante");
  assert.ok(pa.querySelector("body").textContent.includes("Quiz finito"), "il telefono non vede la fine");

  const scaricati = [];
  S.w.GQ.scaricaFile = (nome, contenuto) => scaricati.push({ nome, contenuto });
  sa.querySelector("[data-scarica]").click();
  await attesa(20);
  assert.strictEqual(scaricati.length, 1, "non è stato esportato il file del partecipante");
  const dati = JSON.parse(scaricati[0].contenuto);
  assert.strictEqual(dati.tipo, "feniceos_grande_quiz_risposte");
  assert.strictEqual(dati.quiz, "grande");
  assert.strictEqual(dati.info.nome, "Maria Rossi");
  assert.strictEqual(dati.answers["1"], "B");
  assert.strictEqual(dati.domande.length, 10);
  assert.strictEqual(dati.impostazioni.modalita, "aula");
  assert.ok(!("giusta" in dati) && !JSON.stringify(dati).includes("spiega"), "il file esportato non deve contenere soluzioni");
  console.log("esportazione:", scaricati[0].nome, "| risposte:", JSON.stringify(dati.answers), "| nessuna soluzione");
  console.log("PROVE DELL'INTERFACCIA AULA SUPERATE");
  S.dom.window.close();
  P.dom.window.close();
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
