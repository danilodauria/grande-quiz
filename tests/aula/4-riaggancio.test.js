/* Il canale cade a metà aula: deve comparire «Ricollega», e il pulsante deve riaprire
   la stessa stanza con la stessa chiave senza toccare QR, nomi e risposte già raccolte. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa } = require("./aiuto");

(async () => {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;

  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const link = sa.querySelector(".a-link code").textContent;
  const primo = bus.collegamenti[0];
  assert.ok(primo, "l'aula non si è aperta");

  /* un telefono entra e risponde alla prima domanda */
  const P = telefono(bus, link);
  const pa = P.w.document;
  await attesa(30);
  pa.querySelector("#a-nome").value = "Maria Rossi";
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(80);
  pa.querySelector(".a-risp-bt").click();
  await attesa(60);
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent), "la risposta non è arrivata");
  assert.ok(/Maria Rossi/.test(sa.querySelector("#a-nomi").textContent), "il nome non è arrivato");
  assert.strictEqual(sa.querySelector("#a-riaggancia").hidden, true, "il pulsante non deve vedersi mentre il canale è su");

  /* cade il canale */
  bus.rompi(primo);
  await attesa(40);
  assert.ok(/Canale interrotto/.test(sa.querySelector("#a-canale").textContent), "lo stato non dice che il canale è interrotto");
  const bt = sa.querySelector("#a-riaggancia");
  assert.strictEqual(bt.hidden, false, "con il canale caduto il pulsante «Riprova» deve vedersi");
  assert.strictEqual(bt.textContent.trim(), "Riprova", "il pulsante deve chiamarsi «Riprova: " + bt.textContent + "»");

  bt.click();
  await attesa(120);
  assert.strictEqual(bus.collegamenti.length, 3, "non è stato aperto un secondo collegamento dallo schermo");
  const secondo = bus.collegamenti[2];
  console.log("prima stanza:", primo.stanza, "| dopo:", secondo.stanza);
  assert.strictEqual(secondo.stanza, primo.stanza, "la stanza è cambiata");
  assert.strictEqual(secondo.segreto, primo.segreto, "la chiave è cambiata");
  assert.strictEqual(sa.querySelector(".a-link code").textContent, link, "il QR e il link devono restare gli stessi");
  assert.ok(/Collegato/.test(sa.querySelector("#a-canale").textContent), "lo stato non dice che il canale è tornato");
  assert.strictEqual(sa.querySelector("#a-riaggancia").hidden, true, "a canale su il pulsante deve sparire");

  /* niente perso: nomi, risposte e domanda in corso */
  assert.ok(/Maria Rossi/.test(sa.querySelector("#a-nomi").textContent), "il partecipante è andato perso");
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent), "la risposta è andata persa");
  assert.ok(/Domanda 1 di 10/.test(sa.querySelector(".a-n").textContent), "la domanda in corso è cambiata");
  const trattenuto = bus.ultimo[primo.stanza];
  assert.ok(trattenuto && trattenuto.t === "stato" && trattenuto.fase === "aula", "la domanda in corso non è stata ritrasmessa ai telefoni");
  assert.ok(/Canale riagganciato/.test(S.avvisi.map((a) => a.t).join(" ")), "manca l'avviso di riuscita");

  /* il nuovo canale funziona davvero: una seconda risposta arriva */
  pa.querySelector(".a-risp-bt").click();
  await attesa(60);
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent), "la risposta ora non arriva più");

  /* e se la rete non torna il pulsante resta per riprovare */
  bus.rompi(secondo);
  await attesa(40);
  assert.strictEqual(sa.querySelector("#a-riaggancia").hidden, false, "dopo una nuova caduta il pulsante deve tornare");
  assert.strictEqual(sa.querySelector("#a-riaggancia").textContent.trim(), "Riprova", "il pulsante deve tornare con l'etichetta «Riprova»");
  console.log("PROVE DEL RIAGGANCIO SUPERATE");
  S.dom.window.close();
  P.dom.window.close();
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
