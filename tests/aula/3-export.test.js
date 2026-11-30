/* L'export dell'aula deve dire quello che è stato fatto, con le stesse parole del quiz normale.
   "ambito" è sempre "tutte"; "quante" dice quante domande sono state fatte (10 oppure 56);
   timer, scheda e scadenza non esistono in aula, quindi non si esportano. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, prossima } = require("./aiuto");

async function scenario({ quiz, quante }) {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  /* quante domande rispondibili ha quel quiz: mc + vf */
  const disponibili = S.w.GQ_QUIZ[quiz].domande.filter((d) => d.tipo === "mc" || d.tipo === "vf").length;
  const quanteAttese = quante === "tutte" ? disponibili : Number(quante);

  if (quiz !== "grande") sa.querySelector('[data-quiz="' + quiz + '"]').click();
  await attesa(20);
  sa.querySelector("#a-quante").value = quante;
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
  pa.querySelector(".a-risp-bt").click();
  await attesa(50);

  for (let i = 0; i < quanteAttese; i++) await prossima(sa, 10);
  assert.ok(/Quiz concluso/.test(sa.querySelector("main").textContent), "lo schermo non è alla fine");
  const scaricati = [];
  S.w.GQ.scaricaFile = (nome, testo) => scaricati.push({ nome, dati: JSON.parse(testo) });
  sa.querySelector("[data-scarica]").click();
  await attesa(50);

  const f = scaricati[0];
  assert.ok(f, "nessun file esportato");
  const imp = f.dati.impostazioni;
  console.log(quiz + " · quante=" + quante + " → " + JSON.stringify(imp) +
    " | elencate " + f.dati.domande.length + " su " + f.dati.totaleDomande);
  assert.strictEqual(imp.ambito, "tutte", "ambito deve essere la parola «tutte»");
  assert.ok(!("alcune" in imp), "la parola «alcune» non deve comparire");
  assert.strictEqual(imp.indietro, true, "in aula si può tornare indietro: indietro deve essere true");
  assert.deepStrictEqual(Object.keys(imp).sort(), ["ambito", "indietro", "modalita", "ordine", "quante"],
    "impostazioni deve contenere solo i campi che hanno senso in aula: " + JSON.stringify(imp));
  assert.strictEqual(imp.quante, quanteAttese, "quante sbagliato");
  assert.strictEqual(f.dati.domande.length, quanteAttese, "numero di domande elencate sbagliato");
  assert.strictEqual(Object.keys(f.dati.answers).length, 1, "manca la risposta");
  S.dom.window.close();
  P.dom.window.close();
}

(async () => {
  await scenario({ quiz: "grande", quante: "10" });
  await scenario({ quiz: "manuale", quante: "tutte" });
  console.log("PROVE DELL'EXPORT AULA SUPERATE (entrambi i casi)");
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
