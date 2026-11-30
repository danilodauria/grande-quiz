/* Il telefono che ricarica la pagina non deve diventare un partecipante nuovo:
   rientra con lo stesso identificativo, un solo nome sullo schermo, e ritrova le
   risposte già date (che restano contate una volta sola). */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, prossima, memoriaDi } = require("./aiuto");

async function nome(pa, chi) {
  await attesa(30);
  pa.querySelector("#a-nome").value = chi;
  pa.querySelector("#a-entra").dispatchEvent(new pa.defaultView.Event("submit", { cancelable: true }));
  await attesa(80);
}

(async () => {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-mescola").checked = false;
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const link = sa.querySelector(".a-link code").textContent;
  const stanza = bus.collegamenti[0].stanza;

  /* Maria entra e risponde alla domanda 1, poi la domanda passa alla 2 e risponde anche lì */
  const P = telefono(bus, link);
  const pa = P.w.document;
  await nome(pa, "Maria Rossi");
  pa.querySelectorAll(".a-risp-bt")[0].click();
  await attesa(60);
  const prima = pa.querySelector(".a-inviata").textContent;
  assert.ok(/Risposta inviata:/.test(prima), "il telefono non ha confermato la risposta: " + prima);
  await prossima(sa, 60);
  pa.querySelectorAll(".a-risp-bt")[0].click();
  await attesa(60);

  assert.strictEqual(sa.querySelectorAll("#a-nomi li").length, 1, "dovrebbe esserci un solo partecipante prima del rientro");
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent), "lo schermo non conta la risposta della domanda 2");
  const idPrima = bus.collegamenti[0] ? memoriaDi(P)["gq.aula.id." + stanza] : null;
  assert.ok(idPrima && /^p/.test(idPrima), "il telefono non ha salvato il proprio identificativo per la stanza: " + idPrima);
  assert.ok(memoriaDi(P)["gq.aula.scelte." + stanza], "il telefono non ha salvato le risposte date");

  /* il browser ricarica: la pagina riparte da zero ma ritrova il localStorage */
  const P2 = telefono(bus, link, memoriaDi(P));
  const pa2 = P2.w.document;
  await attesa(250);

  /* 1. un solo nome sullo schermo, non due */
  const nomi = Array.from(sa.querySelectorAll("#a-nomi li")).map((li) => li.textContent.trim());
  console.log("nomi sullo schermo dopo il rientro:", JSON.stringify(nomi));
  assert.strictEqual(nomi.length, 1, "dopo il rientro ci sono due partecipanti: " + JSON.stringify(nomi));
  assert.ok(/Maria Rossi/.test(nomi[0]), "il nome è cambiato dopo il rientro: " + nomi[0]);
  assert.ok(/<b>1<\/b> partecipante/.test(sa.querySelector("#a-conta").innerHTML.replace(/\s+/g, " ")),
    "lo schermo non dice un solo partecipante: " + sa.querySelector("#a-conta").textContent);

  /* 2. le risposte già date sono ancora lì, e contate una volta sola */
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent),
    "il rientro ha perso la risposta della domanda 2: " + sa.querySelector("#a-risp").textContent);
  const inviata = pa2.querySelector(".a-inviata").textContent;
  console.log("telefono dopo il rientro:", inviata.replace(/\s+/g, " ").trim());
  assert.ok(/Risposta inviata:/.test(inviata), "il telefono non ricorda di avere già risposto: " + inviata);
  assert.strictEqual(pa2.querySelectorAll(".a-scelta-fatta").length, 1, "la risposta data non è evidenziata sul telefono");

  /* 3. cambiando risposta si aggiorna lo stesso partecipante, non se ne aggiunge un altro */
  pa2.querySelectorAll(".a-risp-bt")[1].click();
  await attesa(80);
  assert.strictEqual(sa.querySelectorAll("#a-nomi li").length, 1, "cambiando risposta è comparso un altro partecipante");
  assert.ok(/1 risposta/.test(sa.querySelector("#a-risp").textContent),
    "cambiando risposta il conteggio si è sbagliato: " + sa.querySelector("#a-risp").textContent);

  /* 4. l'identificativo salvato è lo stesso con cui si è riannunciata */
  const salvato = memoriaDi(P2)["gq.aula.id." + stanza];
  assert.strictEqual(salvato, idPrima, "il rientro ha cambiato identificativo: " + salvato + " invece di " + idPrima);

  console.log("PROVE DEL RIENTRO DEL TELEFONO SUPERATE");
  process.exit(0);              // la pagina ricaricata tiene attivi i suoi timer
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
