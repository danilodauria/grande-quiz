/* I conteggi per opzione sono un'opzione a parte: chi vuole li mostra con un pulsante,
   chi ha fretta passa avanti con un clic solo. Non dicono mai quale è giusta e il
   telefono resta sulla domanda finché non si passa avanti. */
const assert = require("node:assert");
const { creaBus, schermo, telefono, attesa, prossima } = require("./aiuto");

async function entra(P, nome, indiceRisposta) {
  const pa = P.w.document;
  await attesa(30);
  pa.querySelector("#a-nome").value = nome;
  pa.querySelector("#a-entra").dispatchEvent(new P.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const bt = pa.querySelectorAll(".a-risp-bt");
  if (indiceRisposta != null && bt.length) { bt[indiceRisposta].click(); await attesa(60); }
  return pa;
}
const righe = (doc) => Array.from(doc.querySelectorAll(".a-dist-riga")).map((li) => ({
  lettera: li.querySelector(".a-lettera").textContent,
  testo: li.querySelector(".a-dist-testo").textContent,
  conta: li.querySelector(".a-dist-conta b").textContent,
}));

(async () => {
  const bus = creaBus();
  const S = schermo(bus);
  const sa = S.w.document;
  sa.querySelector("#a-quante").value = "10";
  sa.querySelector("#a-mescola").checked = false;
  sa.querySelector("#a-form").dispatchEvent(new S.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const link = sa.querySelector(".a-link code").textContent;

  /* tre partecipanti: due su B, uno su C */
  const pa1 = await entra(telefono(bus, link), "Maria Rossi", 1);
  await entra(telefono(bus, link), "Luca Bianchi", 1);
  await entra(telefono(bus, link), "Anna Verdi", 2);
  assert.ok(/3 risposte/.test(sa.querySelector("#a-risp").textContent), "lo schermo non conta tre risposte");
  const testoDomanda = sa.querySelector(".a-testo").textContent;

  /* con la domanda aperta i conteggi non si vedono: c'è un pulsante per chiederli */
  assert.strictEqual(sa.querySelector("#a-distrib"), null, "i conteggi non devono vedersi da soli");
  const avanti = sa.querySelector("#a-avanti");
  assert.ok(/Prossima domanda/.test(avanti.textContent), "il pulsante avanti dovrebbe dire «Prossima domanda»: " + avanti.textContent);
  const conteggi = sa.querySelector("#a-conteggi");
  assert.ok(/Mostra i conteggi/.test(conteggi.textContent), "manca il pulsante «Mostra i conteggi»: " + conteggi.textContent);

  /* «Mostra i conteggi»: compaiono i conteggi, la domanda resta quella */
  conteggi.click();
  await attesa(60);
  assert.strictEqual(sa.querySelector(".a-testo").textContent, testoDomanda, "la domanda deve restare quella");
  assert.ok(sa.querySelector("#a-distrib"), "manca il riquadro dei conteggi");
  const r = righe(sa);
  console.log("conteggi:", r.map((x) => x.lettera + "=" + x.conta).join(" "));
  assert.deepStrictEqual(r.map((x) => x.lettera), ["A", "B", "C", "D"], "le lettere devono essere A B C D");
  assert.deepStrictEqual(r.map((x) => x.conta), ["0", "2", "1", "0"], "conteggi sbagliati: " + JSON.stringify(r));
  const primaDomanda = S.w.GQ_QUIZ.grande.domande.filter((d) => d.tipo === "mc" || d.tipo === "vf")[0];
  /* gli array del quiz vivono nell'altro realm di jsdom: si confrontano come testo */
  assert.strictEqual(JSON.stringify(r.map((x) => x.testo)), JSON.stringify(Array.from(primaDomanda.opzioni)),
    "i testi delle opzioni non sono quelli della domanda");
  assert.ok(/Nessuna soluzione/.test(sa.querySelector(".a-dist-titolo").textContent), "manca la nota «nessuna soluzione»");
  assert.ok(/Risposte ricevute: 3 su 3 partecipanti/.test(sa.querySelector(".a-dist-titolo").textContent.replace(/\s+/g, " ")),
    "manca il totale: " + sa.querySelector(".a-dist-titolo").textContent);

  assert.ok(/Nascondi i conteggi/.test(sa.querySelector("#a-conteggi").textContent), "il pulsante non è diventato «Nascondi i conteggi»");
  assert.strictEqual(sa.querySelector("#a-conteggi").getAttribute("aria-pressed"), "true", "aria-pressed non dice che i conteggi sono aperti");

  /* niente soluzione da nessuna parte */
  const tutto = sa.querySelector("main").textContent.toLowerCase();
  assert.ok(!/giusta|corretta|soluzione:/.test(tutto.replace("nessuna soluzione", "")), "lo schermo non deve dire quale è giusta");

  /* il telefono resta sulla domanda 1: i conteggi non gli arrivano */
  assert.ok(pa1.querySelector(".a-testo-tel"), "il telefono ha perso la domanda");
  assert.strictEqual(pa1.querySelector(".a-testo-tel").textContent, testoDomanda, "il telefono è passato avanti da solo");

  /* chi risponde in ritardo aggiorna i conteggi, senza cambiare domanda */
  const tardi = telefono(bus, link);
  const pat = await entra(tardi, "Paolo Neri", 3);
  await attesa(80);
  assert.deepStrictEqual(righe(sa).map((x) => x.conta), ["0", "2", "1", "1"], "i conteggi non si aggiornano con chi risponde dopo");

  /* lo stesso pulsante richiude i conteggi e rimette le opzioni */
  sa.querySelector("#a-conteggi").click();
  await attesa(40);
  assert.strictEqual(sa.querySelector("#a-distrib"), null, "«Nascondi i conteggi» non ha nascosto i conteggi");
  assert.ok(sa.querySelector(".a-opzioni"), "le opzioni non sono tornate");
  assert.ok(/Mostra i conteggi/.test(sa.querySelector("#a-conteggi").textContent), "il pulsante non è tornato «Mostra i conteggi»");
  assert.strictEqual(sa.querySelector("#a-conteggi").getAttribute("aria-pressed"), "false", "aria-pressed non dice che i conteggi sono chiusi");

  /* con i conteggi aperti si passa comunque avanti con un clic solo */
  sa.querySelector("#a-conteggi").click();
  await attesa(40);
  sa.querySelector("#a-avanti").click();
  await attesa(80);
  assert.ok(/Domanda 2 di 10/.test(sa.querySelector(".a-n").textContent), "non si è passati alla domanda 2");
  assert.strictEqual(sa.querySelector("#a-distrib"), null, "i conteggi della domanda 1 sono rimasti sullo schermo");
  assert.ok(!/2 risposte/.test(sa.querySelector("#a-risp").textContent), "la domanda 2 eredita le risposte della 1");
  await attesa(80);
  assert.strictEqual(pat.querySelector(".a-testo-tel").textContent, sa.querySelector(".a-testo").textContent, "il telefono non ha ricevuto la domanda 2");
  assert.ok(pa1.querySelectorAll(".a-risp-bt").length >= 2, "il telefono non mostra le risposte della domanda 2");

  /* Vero/Falso: stesse conteggi, lettere V e F */
  const S2 = schermo(creaBus());
  const sb = S2.w.document;
  const vf = S2.w.GQ_QUIZ.manuale.domande.filter((d) => d.tipo === "mc" || d.tipo === "vf");
  const indiceVf = vf.findIndex((d) => d.tipo === "vf");
  assert.ok(indiceVf >= 0, "il quiz del Manuale non ha domande Vero/Falso");
  sb.querySelector('[data-quiz="manuale"]').click();
  await attesa(20);
  sb.querySelector("#a-quante").value = "tutte";
  sb.querySelector("#a-mescola").checked = false;
  sb.querySelector("#a-form").dispatchEvent(new S2.w.Event("submit", { cancelable: true }));
  await attesa(80);
  const link2 = sb.querySelector(".a-link code").textContent;
  await entra(telefono(creaBus(), link2), "Nessuno", null);   // un telefono collegato ma senza risposte: si controllano gli zeri
  for (let k = 0; k < indiceVf; k++) await prossima(sb, 20);
  assert.strictEqual(sb.querySelector(".a-n").textContent, "Domanda " + (indiceVf + 1) + " di " + vf.length,
    "non si è arrivati alla domanda Vero/Falso: " + sb.querySelector(".a-n").textContent);
  assert.ok(sb.querySelector(".a-opzioni-vf"), "la domanda attesa non è Vero/Falso");
  sb.querySelector("#a-conteggi").click();
  await attesa(60);
  const rvf = righe(sb);
  console.log("conteggi Vero/Falso:", rvf.map((x) => x.lettera + "=" + x.conta).join(" "));
  assert.deepStrictEqual(rvf.map((x) => x.lettera), ["V", "F"], "le lettere devono essere V e F");
  assert.deepStrictEqual(rvf.map((x) => x.testo), ["Vero", "Falso"], "le opzioni devono essere Vero e Falso");
  assert.ok(/Nessuna risposta per questa domanda/.test(sb.body.textContent), "senza risposte deve dirlo");

  console.log("PROVE DELLA DISTRIBUZIONE SUPERATE");
})().catch((e) => { console.error("FALLITO:", e.message); process.exit(1); });
