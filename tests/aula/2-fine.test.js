/* Caso «fine»: dopo l'ultima domanda lo schermo chiude il quiz e il telefono mostra
   la fine, senza domanda né pulsanti di risposta. Chi entra a quiz iniziato deve
   ricevere la domanda trattenuta. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, prossima } = require("./aiuto");

(async () => {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-mescola").checked = false;
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(60);
  const link = sa.querySelector(".a-link code").textContent;

  const P = telefono(bus, link);
  const pa = P.w.document;
  await attesa(30);
  pa.querySelector("#a-nome").value = "Maria Rossi";
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(60);
  assert.ok(pa.querySelector(".a-risp-bt"), "il telefono non mostra le risposte");

  /* un secondo telefono entra a quiz già iniziato: deve vedere la domanda corrente */
  const P2 = telefono(bus, link);
  await attesa(30);
  P2.w.document.querySelector("#a-nome").value = "Luca Bianchi";
  P2.w.document.querySelector("#a-entra").dispatchEvent(new P2.w.Event("submit", { cancelable: true }));
  await attesa(80);
  assert.ok(P2.w.document.querySelector(".a-risp-bt"), "chi entra dopo non vede la domanda trattenuta");

  /* si consumano le 10 domande: l'ultima chiude il quiz */
  for (let i = 0; i < 10; i++) await prossima(sa);
  assert.ok(/Quiz concluso/.test(sa.querySelector("main").textContent), "lo schermo non è alla schermata finale");
  const testoTelefono = pa.querySelector("main").textContent;
  assert.ok(/Quiz finito/.test(testoTelefono), "il telefono non mostra la fine: " + testoTelefono.replace(/\s+/g, " ").slice(0, 120));
  assert.strictEqual(pa.querySelectorAll(".a-risp-bt").length, 0, "il telefono mostra ancora i pulsanti a quiz finito");
  console.log("fine partita: schermo «Quiz concluso», telefono «Quiz finito» senza pulsanti");
  console.log("PROVE DELLA FINE AULA SUPERATE");
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
