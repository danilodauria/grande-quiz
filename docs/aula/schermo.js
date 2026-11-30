/* ==========================================================================
   IL GRANDE QUIZ DELL'INFORMATICA — Modalità aula · schermo
   Chi conduce apre questa pagina sul computer collegato al monitor o alla TV:
   sceglie il quiz, mostra il QR e fa scorrere le domande. Le risposte arrivano
   dai telefoni, cifrate, e si raccolgono in un file .json per partecipante:
   la correzione resta nell'area riservata, qui non passa nessuna soluzione.
   Codice: © 2026 Danilo D'Auria · licenza MIT
   ========================================================================== */

(function () {
  "use strict";
  const QUIZ = window.GQ_QUIZ || {};
  const C = window.GQ.canale;
  const app = document.getElementById("app");

  const H = { fase: "pronto", quiz: "grande", quante: "tutte", mescola: true, domande: [], i: 0,
    stanza: "", segreto: "", indice: -1, canale: null, partecipanti: Object.create(null),
    risposte: Object.create(null), mani: Object.create(null), avvio: null, errore: "", riaggancio: false,
    distribuzione: false };

  const $ = function (s) { return app.querySelector(s); };
  const esc = function (s) { return GQ.esc(String(s == null ? "" : s)); };

  /* ------------------------------------------------------ ripresa della partita */
  /* Se la pagina si ricarica o il browser si riavvia a metà aula, lo stato resta nella
     sessione del browser: al ritorno si riapre la stessa stanza con la stessa chiave
     (QR e link identici) e si ritrovano partecipanti, risposte e domanda in corso. */
  const CHIAVE = "gq.aula.schermo";
  const SCADENZA = 12 * 60 * 60 * 1000;            // oltre mezza giornata è un'altra lezione

  function salva() {
    try {
      if (H.fase !== "aula" && H.fase !== "fine") { sessionStorage.removeItem(CHIAVE); return; }
      sessionStorage.setItem(CHIAVE, JSON.stringify({ v: 1, quando: Date.now(), fase: H.fase,
        quiz: H.quiz, quante: H.quante, mescola: H.mescola, domande: H.domande.map(function (d) { return d.n; }),
        i: H.i, stanza: H.stanza, segreto: H.segreto, indice: H.indice, avvio: H.avvio,
        distribuzione: !!H.distribuzione,
        partecipanti: H.partecipanti, risposte: H.risposte, mani: H.mani }));
    } catch (e) { /* sessione non disponibile o piena: si continua senza ripresa */ }
  }

  function riprendi() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(CHIAVE) || "null"); } catch (e) { return false; }
    if (!s || s.v !== 1 || !QUIZ[s.quiz] || (s.fase !== "aula" && s.fase !== "fine")) return false;
    if (!s.stanza || !s.segreto || !(Date.now() - Number(s.quando || 0) < SCADENZA)) return false;
    const perNumero = Object.create(null);
    disponibili(s.quiz).forEach(function (d) { perNumero[d.n] = d; });
    const domande = (s.domande || []).map(function (n) { return perNumero[n]; }).filter(Boolean);
    if (!domande.length) return false;
    H.quiz = s.quiz; H.quante = String(s.quante || "tutte");
    H.mescola = !!s.mescola; H.domande = domande;
    H.i = Math.min(Math.max(0, Number(s.i) || 0), domande.length - 1);
    H.stanza = s.stanza; H.segreto = s.segreto; H.indice = Number(s.indice); if (!isFinite(H.indice)) H.indice = -1;
    H.avvio = s.avvio || new Date().toISOString(); H.fase = s.fase;
    H.distribuzione = !!s.distribuzione && s.fase === "aula";
    H.partecipanti = s.partecipanti || Object.create(null);
    H.risposte = s.risposte || Object.create(null);
    H.mani = s.mani || Object.create(null);
    return true;
  }

  /* ------------------------------------------------------------ domande */
  function disponibili(id) {
    return (QUIZ[id] ? QUIZ[id].domande : []).filter(function (d) { return d.tipo === "mc" || d.tipo === "vf"; });
  }
  function mescola(a) {
    const r = crypto.getRandomValues(new Uint32Array(a.length));
    for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function preparaDomande() {
    H.domande = disponibili(H.quiz).slice();
    if (H.mescola) mescola(H.domande);
    if (H.quante !== "tutte") H.domande = H.domande.slice(0, Number(H.quante));
  }

  /* ------------------------------------------------------------ canale */
  /* al telefono serve solo cosa mostrare: niente quiz, niente conteggi */
  function stato() {
    const d = H.fase === "aula" ? H.domande[H.i] : null;
    return { t: "stato", fase: H.fase, n: H.i + 1, totale: H.domande.length,
      domanda: d ? { n: d.n, testo: d.testo, tipo: d.tipo, opzioni: d.opzioni || [] } : null };
  }
  function trasmetti() { if (H.canale) H.canale.invia(stato(), { trattieni: true }).catch(function () {}); }

  function partecipante(id, nome) {
    if (!id) return;
    const p = H.partecipanti[id] || (H.partecipanti[id] = { nome: "", visto: 0 });
    if (nome) p.nome = String(nome).slice(0, 40);
    p.visto = Date.now();
  }
  function ricevi(m) {
    if (!m || !m.t) return;
    const d = H.fase === "aula" ? H.domande[H.i] : null;
    /* chi entra trova già lo stato trattenuto dal broker: non c'è niente da rimandare */
    if (m.t === "entra") partecipante(m.id, m.nome);
    else if (m.t === "risposta") {
      if (!d || Number(m.n) !== d.n) return;                       // risposta a una domanda già passata
      partecipante(m.id, m.nome);
      const ok = d.tipo === "vf" ? (m.scelta === "Vero" || m.scelta === "Falso") : /^[A-D]$/.test(String(m.scelta));
      if (!ok) return;
      (H.risposte[d.n] = H.risposte[d.n] || {})[m.id] = m.scelta;
    } else if (m.t === "mano") { partecipante(m.id, m.nome); H.mani[m.id] = Date.now(); }
    else return;
    aggiornaVivo();
    salva();
  }

  async function apriAula() {
    H.fase = "collegamento"; H.errore = ""; preparaDomande(); disegna();
    try {
      const scelta = await C.scegli();
      H.indice = scelta ? scelta.indice : -1;
      H.stanza = C.nuovaStanza(H.indice);
      H.segreto = C.nuovaChiave();
      H.canale = await C.collega({ stanza: H.stanza, segreto: H.segreto, connessione: scelta,
        suMessaggio: ricevi, suStato: function (s) { if (s === "chiuso") { aggiornaCanale(); } } });
      H.fase = "aula"; H.i = 0; H.distribuzione = false; H.avvio = new Date().toISOString();
      trasmetti(); disegna(); salva();
    } catch (e) {
      try { if (H.canale) H.canale.chiudi(); } catch (x) { /* già chiuso */ }
      H.canale = null; H.fase = "pronto"; H.errore = e.message; disegna();
    }
  }

  /* «Riprova»: se il canale cade a metà non si chiude l'aula, si riapre lo stesso canale con
     la stessa stanza e la stessa chiave. Il QR e i link già inquadrati restano validi, e
     partecipanti, nomi e risposte già raccolti restano in H (qui non si tocca niente). */
  async function riaggancia() {
    if (H.riaggancio || H.fase !== "aula" || !H.stanza || !H.segreto) return;
    H.riaggancio = true; aggiornaCanale();
    try { if (H.canale) H.canale.chiudi(); } catch (e) { /* era già caduto */ }
    H.canale = null;
    try {
      H.canale = await C.collega({ stanza: H.stanza, segreto: H.segreto, suMessaggio: ricevi,
        suStato: function (s) { if (s === "chiuso") aggiornaCanale(); } });
      trasmetti();   // il broker trattiene di nuovo la domanda in corso: i telefoni la ritrovano
      GQ.avviso("Canale riagganciato: il QR è sempre lo stesso.", "ok");
    } catch (e) {
      GQ.avviso("Non riesco a riagganciare: " + e.message, "errore");
    }
    H.riaggancio = false; aggiornaCanale(); salva();
  }

  function chiudiAula() {
    try { if (H.canale) H.canale.chiudi(); } catch (e) { /* già chiuso */ }
    H.canale = null; H.fase = "pronto"; H.domande = []; H.i = 0;
    H.partecipanti = Object.create(null); H.risposte = Object.create(null); H.mani = Object.create(null);
    H.stanza = ""; H.segreto = ""; H.indice = -1; H.avvio = null; H.errore = ""; H.riaggancio = false; H.distribuzione = false;
    disegna();
  }

  /* ------------------------------------------------------------ viste */
  function vistaPronta() {
    const occupato = H.fase === "collegamento";
    const quanti = function (id) { return disponibili(id).length; };
    const scelta = function (id, titolo, testo, icona) {
      return '<button type="button" class="a-scelta' + (H.quiz === id ? " a-scelta-on" : "") + '" data-quiz="' + id + '" aria-pressed="' + (H.quiz === id) + '">' +
        '<span class="a-scelta-ico">' + GQ.icona(icona) + "</span><b>" + esc(titolo) + "</b><span>" + esc(testo) + "</span>" +
        '<em>' + quanti(id) + " domande a scelta multipla o Vero/Falso</em></button>";
    };
    app.innerHTML =
      '<header class="a-testa"><span class="a-occhiello">Modalità aula · lo schermo</span>' +
      "<h1>Le domande qui, le risposte dal telefono</h1>" +
      "<p>Aprite l'aula, mostrate il QR: ognuno risponde dal proprio telefono. Le domande cambiano quando passate alla successiva. " +
      "Le soluzioni non arrivano mai su questo schermo.</p></header>" +
      '<form class="a-scheda" id="a-form">' +
      '<fieldset><legend>Quale quiz</legend><div class="a-scelte">' +
      scelta("grande", "Il Grande Quiz", "264 domande in 12 capitoli, tre livelli.", "trofeo") +
      scelta("manuale", "Quiz del Manuale FeniceOS", "Le domande della Parte V del manuale.", "libro") +
      "</div></fieldset>" +
      '<div class="a-riga">' +
      '<label class="a-campo">Quante domande<select id="a-quante"' + (occupato ? " disabled" : "") + ">" +
      [["10", "10 domande"], ["20", "20 domande"], ["30", "30 domande"], ["tutte", "Tutte"]].map(function (o) {
        return '<option value="' + o[0] + '"' + (H.quante === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select></label>" +
      '<label class="a-spunta"><input type="checkbox" id="a-mescola"' + (H.mescola ? " checked" : "") + (occupato ? " disabled" : "") + "> Mescola le domande</label>" +
      "</div>" +
      (H.errore ? '<p class="a-errore" role="alert">' + esc(H.errore) +
        "<br><b>Se la rete blocca le porte 8884, 8084 e 8081</b> dei broker, l'aula non si apre: serve una rete che le lasci passare, " +
        "oppure che lasci passare almeno la 443 (shiftr.io).</p>" : "") +
      '<button class="a-bt a-bt-primario a-bt-grande" id="a-apri" type="submit"' + (occupato ? " disabled" : "") + ">" +
      GQ.icona("telefono") + (occupato ? "Apro il canale…" : "Apri l'aula") + "</button>" +
      "</form>" +
      '<aside class="a-nota"><b>Come funziona</b> In questa modalità i messaggi tra schermo e telefoni passano <b>cifrati</b> da un broker pubblico ' +
      "(HiveMQ, EMQX, Mosquitto; con la sola 443, shiftr.io): il broker vede solo testo illeggibile. Non serve installare niente e non si inviano nomi di file o soluzioni. " +
      "Serve Internet su questo dispositivo e sui telefoni; per tutto il resto il sito funziona anche senza rete.</aside>";

    app.querySelectorAll("[data-quiz]").forEach(function (b) {
      b.onclick = function () { H.quiz = b.getAttribute("data-quiz"); vistaPronta(); };
    });
    const sel = $("#a-quante"); if (sel) sel.onchange = function () { H.quante = sel.value; };
    const mes = $("#a-mescola"); if (mes) mes.onchange = function () { H.mescola = mes.checked; };
    $("#a-form").onsubmit = function (e) {
      e.preventDefault();
      if (H.fase === "collegamento") return;
      H.quante = $("#a-quante") ? $("#a-quante").value : H.quante;
      H.mescola = $("#a-mescola") ? $("#a-mescola").checked : H.mescola;
      const s = $("#a-quante"); if (s) s.blur();
      apriAula();
    };
  }

  function qrHtml(link) {
    if (!C.entraInQr(link)) {
      return '<div class="a-senzaqr"><b>Il QR non entra in questa pagina</b><span>Aprite l\'indirizzo qui sotto dal browser del telefono.</span></div>';
    }
    try { return '<div class="a-qr">' + PD.qr.svg(link, 250) + "</div>"; }
    catch (e) { return '<div class="a-senzaqr"><b>QR non disponibile</b><span>Aprite l\'indirizzo qui sotto dal telefono.</span></div>'; }
  }

  function elencoNomi() {
    const ids = Object.keys(H.partecipanti).sort(function (a, b) {
      return (H.partecipanti[a].nome || "").localeCompare(H.partecipanti[b].nome || "");
    });
    if (!ids.length) return '<li class="a-vuoto">Nessuno ancora collegato.</li>';
    const d = H.domande[H.i], adesso = Date.now();
    return ids.map(function (id) {
      const p = H.partecipanti[id], risposto = d && (H.risposte[d.n] || {})[id];
      const mano = H.mani[id] && adesso - H.mani[id] < 60000;
      return "<li" + (p.visto && adesso - p.visto < 20000 ? "" : ' class="a-assente"') + ">" + esc(p.nome || "Senza nome") +
        (risposto ? ' <span class="a-fatto" title="ha risposto">' + GQ.icona("ok") + "</span>" : "") +
        (mano ? ' <span class="a-mano" title="alza la mano">&#9995;</span>' : "") + "</li>";
    }).join("");
  }

  function opzioniHtml(d) {
    if (d.tipo === "vf") {
      return '<div class="a-opzioni a-opzioni-vf">' + ["Vero", "Falso"].map(function (v) {
        return '<div class="a-op"><span class="a-lettera">' + v.charAt(0) + "</span><span>" + v + "</span></div>";
      }).join("") + "</div>";
    }
    return '<div class="a-opzioni">' + d.opzioni.map(function (o, i) {
      return '<div class="a-op"><span class="a-lettera">' + "ABCD"[i] + "</span><span>" + esc(o) + "</span></div>";
    }).join("") + "</div>";
  }

  /* A fine domanda: quante risposte ha ricevuto ogni opzione, mai quale è giusta.
     Sono solo conteggi, così si può discutere in classe senza svelare la soluzione. */
  function opzioniDi(d) { return d.tipo === "vf" ? ["Vero", "Falso"] : (d.opzioni || []); }
  function conteggiDi(d) {
    const risposte = H.risposte[d.n] || {}, opzioni = opzioniDi(d);
    const conteggi = opzioni.map(function () { return 0; });
    let totale = 0;
    Object.keys(risposte).forEach(function (id) {
      const v = String(risposte[id]);
      const k = d.tipo === "vf" ? (v === "Vero" ? 0 : v === "Falso" ? 1 : -1) : "ABCD".indexOf(v);
      if (k >= 0 && k < conteggi.length) { conteggi[k]++; totale++; }
    });
    return { opzioni: opzioni, conteggi: conteggi, totale: totale };
  }
  function distribuzioneHtml(d) {
    const c = conteggiDi(d), massimo = Math.max.apply(null, c.conteggi.concat([1]));
    const persone = Object.keys(H.partecipanti).length;
    return '<p class="a-dist-titolo">Risposte ricevute: <b>' + c.totale + "</b> su " + persone +
      (persone === 1 ? " partecipante" : " partecipanti") +
      ' <span class="a-dist-nota">Nessuna soluzione: sono solo i conteggi, per discuterne in classe.</span></p>' +
      '<ul class="a-dist-lista">' + c.opzioni.map(function (o, i) {
        const lettera = d.tipo === "vf" ? o.charAt(0) : "ABCD"[i];
        const n = c.conteggi[i], pct = c.totale ? Math.round(n / c.totale * 100) : 0;
        return '<li class="a-dist-riga"><span class="a-lettera">' + lettera + "</span>" +
          '<span class="a-dist-testo">' + esc(o) + "</span>" +
          '<span class="a-dist-barra"><i style="width:' + Math.round(n / massimo * 100) + '%"></i></span>' +
          '<span class="a-dist-conta"><b>' + n + "</b> <small>" + pct + "%</small></span></li>";
      }).join("") + "</ul>" +
      (c.totale ? "" : '<p class="a-dist-vuoto">Nessuna risposta per questa domanda.</p>');
  }

  function vistaAula() {
    const d = H.domande[H.i];
    const link = C.link(H.stanza, H.segreto);
    const risposte = d ? Object.keys(H.risposte[d.n] || {}).length : 0;
    const ok = H.canale && H.canale.aperto();
    app.innerHTML =
      '<header class="a-intesta">' +
      '<div><span class="a-occhiello">Modalità aula · ' + esc(QUIZ[H.quiz].titolo) + "</span>" +
      '<h1>Aula <b class="a-codice">' + C.etichetta(H.stanza) + "</b></h1></div>" +
      '<div class="a-strumenti">' +
      '<span class="a-stato' + (ok ? " a-ok" : " a-ko") + '" id="a-canale">' +
      GQ.icona("telefono") + (ok ? "Collegato" : "Canale interrotto") + "</span>" +
      '<button class="a-bt a-bt-riaggancia" id="a-riaggancia" type="button"' + (ok ? " hidden" : "") + ">Riprova</button>" +
      '<button class="a-bt" id="a-pieno" type="button">Schermo intero</button>' +
      '<button class="a-bt a-bt-chiaro" id="a-esci" type="button">Chiudi l\'aula</button>' +
      "</div></header>" +
      '<div class="a-griglia">' +
      '<aside class="a-lato">' + qrHtml(link) +
      '<p class="a-istr">Inquadrate il QR con la fotocamera: si apre la pagina per rispondere. Oppure aprite questo indirizzo:</p>' +
      '<p class="a-link"><code>' + esc(link) + '</code><button class="a-bt a-bt-piccolo" id="a-copia" type="button">Copia</button></p>' +
      '<p class="a-conta" id="a-conta"></p><ul class="a-nomi" id="a-nomi"></ul>' +
      "</aside>" +
      '<section class="a-domanda">' +
      '<div class="a-dom-testa"><span class="a-n">Domanda ' + (H.i + 1) + " di " + H.domande.length + "</span>" +
      '<span class="a-risp" id="a-risp"></span></div>' +
      '<h2 class="a-testo">' + esc(d.testo) + "</h2>" +
      (H.distribuzione ? '<div class="a-distrib" id="a-distrib">' + distribuzioneHtml(d) + "</div>" : opzioniHtml(d)) +
      '<div class="a-mani" id="a-mani"></div>' +
      "</section></div>" +
      '<nav class="a-comandi">' +
      '<button class="a-bt a-bt-grande" id="a-indietro" type="button"' + (H.i === 0 ? " disabled" : "") + ">" + GQ.icona("indietro") +
      "Indietro</button>" +
      '<button class="a-bt" id="a-conteggi" type="button" aria-pressed="' + (H.distribuzione ? "true" : "false") + '">' +
      (H.distribuzione ? "Nascondi i conteggi" : "Mostra i conteggi") + "</button>" +
      '<button class="a-bt a-bt-primario a-bt-grande" id="a-avanti" type="button">' +
      (H.i < H.domande.length - 1 ? "Prossima domanda" : "Termina il quiz") + GQ.icona("avanti") + "</button>" +
      "</nav>";

    /* i conteggi sono un'opzione a parte: si aprono e si chiudono con lo stesso pulsante,
       e chi ha fretta passa alla domanda dopo con un clic solo */
    $("#a-indietro").onclick = function () {
      if (H.i > 0) { H.i--; H.distribuzione = false; trasmetti(); disegna(); }
    };
    $("#a-conteggi").onclick = function () { H.distribuzione = !H.distribuzione; disegna(); };
    $("#a-avanti").onclick = function () {
      H.distribuzione = false;
      if (H.i < H.domande.length - 1) { H.i++; trasmetti(); disegna(); }
      else { H.fase = "fine"; trasmetti(); disegna(); }
    };
    $("#a-riaggancia").onclick = riaggancia;
    $("#a-esci").onclick = function () { if (confirm("Chiudere l'aula? I telefoni si scollegano.")) chiudiAula(); };
    $("#a-pieno").onclick = function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    };
    $("#a-copia").onclick = function () {
      const t = link;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { GQ.avviso("Indirizzo copiato.", "ok"); },
        function () { GQ.avviso("Indirizzo: " + t); });
    };
    aggiornaVivo();
  }

  function aggiornaCanale() {
    const s = $("#a-canale");
    if (!s) return;
    const ok = H.canale && H.canale.aperto();
    s.className = "a-stato " + (ok ? "a-ok" : "a-ko");
    s.innerHTML = GQ.icona("telefono") + (ok ? "Collegato" : H.riaggancio ? "Riprovo…" : "Canale interrotto");
    const b = $("#a-riaggancia");
    if (b) { b.hidden = !!ok; b.disabled = H.riaggancio; b.textContent = H.riaggancio ? "Riprovo…" : "Riprova"; }
  }

  function aggiornaVivo() {
    const conta = $("#a-conta"), nomi = $("#a-nomi"), risp = $("#a-risp"), mani = $("#a-mani");
    if (!conta) return;
    const d = H.domande[H.i];
    const nRisp = d ? Object.keys(H.risposte[d.n] || {}).length : 0;
    const nPers = Object.keys(H.partecipanti).length;
    conta.innerHTML = "<b>" + nPers + "</b> " + (nPers === 1 ? "partecipante" : "partecipanti") + " · <b>" + nRisp + "</b> " +
      (nRisp === 1 ? "risposta" : "risposte") + " a questa domanda";
    if (risp) risp.textContent = nRisp + (nRisp === 1 ? " risposta" : " risposte");
    const dist = $("#a-distrib");
    if (dist) dist.innerHTML = distribuzioneHtml(d);      // chi risponde in ritardo aggiorna i conteggi
    if (nomi) nomi.innerHTML = elencoNomi();
    if (mani) {
      const adesso = Date.now();
      const alzate = Object.keys(H.mani).filter(function (id) { return adesso - H.mani[id] < 60000; })
        .map(function (id) { return H.partecipanti[id] ? H.partecipanti[id].nome : ""; }).filter(Boolean);
      mani.innerHTML = alzate.length ? "<b>&#9995; Hanno alzato la mano:</b> " + alzate.map(esc).join(" · ") : "";
    }
    aggiornaCanale();
  }

  function risposteDi(id) {
    const out = {};
    H.domande.forEach(function (d) {
      const r = (H.risposte[d.n] || {})[id];
      if (r) out[String(d.n)] = r;
    });
    return out;
  }

  function esporta(id) {
    const p = H.partecipanti[id];
    if (!p) return null;
    const quiz = H.quiz, q = QUIZ[quiz];
    /* Come nel quiz normale: "ambito" è una parola ("tutte": le domande vengono da tutto il quiz)
       e "indietro" dice che si poteva tornare alle domande precedenti. "quante" dice quante ne
       sono state fatte davvero. Timer, scheda e scadenza qui non esistono: non si esportano. */
    const dati = {
      tipo: quiz === "grande" ? "feniceos_grande_quiz_risposte" : "feniceos_manuale_quiz_risposte",
      versione: 2, quiz: quiz, titolo: q.titolo, totaleDomande: q.totale,
      opera: "Il Grande Quiz dell'Informatica — opera di Danilo D'Auria, CC BY-NC-SA 4.0",
      app: "grande-quiz " + GQ.VERSIONE + " · modalità aula", esportatoIl: new Date().toISOString(),
      info: { nome: p.nome || "Partecipante", data: GQ.oggi(), centro: "", gruppo: "Modalità aula", livello: "", note: "" },
      impostazioni: { modalita: "aula", indietro: true,
        ordine: H.mescola ? "casuale" : "originale", ambito: "tutte", quante: H.domande.length },
      domande: H.domande.map(function (d) { return d.n; }), answers: risposteDi(id), tempi: {}, scadute: [],
      iniziato: H.avvio, finito: new Date().toISOString(),
      durataSecondi: H.avvio ? Math.round((Date.now() - new Date(H.avvio)) / 1000) : 0
    };
    const nome = "Aula_" + (quiz === "grande" ? "GrandeQuiz" : "QuizManuale") + "_Risposte_" +
      (GQ.slug(p.nome) || "partecipante") + "_" + GQ.oggi() + ".json";
    GQ.scaricaFile(nome, JSON.stringify(dati, null, 2), "application/json");
  }

  function vistaFine() {
    const ids = Object.keys(H.partecipanti).sort(function (a, b) {
      return (H.partecipanti[a].nome || "").localeCompare(H.partecipanti[b].nome || "");
    });
    const righe = ids.length ? ids.map(function (id, i) {
      const n = Object.keys(risposteDi(id)).length;
      return '<tr><td>' + (i + 1) + "</td><td><b>" + esc(H.partecipanti[id].nome || "Senza nome") + "</b></td><td>" + n + " / " + H.domande.length +
        '</td><td><button class="a-bt a-bt-piccolo" data-scarica="' + esc(id) + '" type="button">Scarica .json</button></td></tr>';
    }).join("") : '<tr><td colspan="4">Nessuna risposta raccolta.</td></tr>';
    app.innerHTML =
      '<header class="a-testa"><span class="a-occhiello">Modalità aula · fine</span><h1>Quiz concluso</h1>' +
      "<p>Le risposte sono raccolte. Scaricate un file <code>.json</code> per partecipante e caricateli nell'area riservata: " +
      "il correttore calcola punteggi, errori e spiegazioni. Su questo schermo non è passata nessuna soluzione.</p></header>" +
      '<section class="a-scheda"><div class="a-tabella"><table><thead><tr><th>#</th><th>Partecipante</th><th>Risposte</th><th></th></tr></thead><tbody>' +
      righe + "</tbody></table></div>" +
      '<div class="a-comandi">' +
      '<button class="a-bt a-bt-primario" id="a-tutte" type="button"' + (ids.length ? "" : " disabled") + ">Scarica tutte le risposte</button>" +
      '<button class="a-bt a-bt-chiaro" id="a-nuova" type="button">Nuova aula</button></div></section>';

    app.querySelectorAll("[data-scarica]").forEach(function (b) {
      b.onclick = function () { esporta(b.getAttribute("data-scarica")); };
    });
    $("#a-tutte").onclick = function () {
      ids.forEach(function (id, i) { setTimeout(function () { esporta(id); }, i * 400); });
    };
    $("#a-nuova").onclick = function () { chiudiAula(); };
  }

  function disegna() {
    if (H.fase === "fine") vistaFine();
    else if (H.fase === "aula") vistaAula();
    else vistaPronta();
    salva();
    window.scrollTo(0, 0);
  }

  /* chiudere o ricaricare non cancella la sessione: si riprende al ritorno */
  window.addEventListener("beforeunload", function () { salva(); try { if (H.canale) H.canale.chiudi(); } catch (e) { /* nulla */ } });
  const ripreso = riprendi();
  disegna();
  if (ripreso && H.fase === "aula") riaggancia();
})();
