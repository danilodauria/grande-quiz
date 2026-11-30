/* ==========================================================================
   IL GRANDE QUIZ DELL'INFORMATICA — Modalità aula · telefono
   Chi partecipa apre questa pagina dal QR mostrato sullo schermo, scrive il
   proprio nome e risponde alle domande che compaiono sul monitor o sulla TV.
   Le risposte partono cifrate e si raccolgono sullo schermo di chi conduce.
   Codice: © 2026 Danilo D'Auria · licenza MIT
   ========================================================================== */

(function () {
  "use strict";
  const C = window.GQ.canale;
  const app = document.getElementById("app");
  const NOME = "gq.aula.nome";
  /* identificativo e risposte si ricordano per questa stanza: chi ricarica la pagina
     rientra con lo stesso id (un solo nome sullo schermo) e ritrova le risposte date */
  const ID = "gq.aula.id.";
  const SCELTE = "gq.aula.scelte.";

  const T = { stanza: "", segreto: "", nome: "", id: "", canale: null, stato: null,
    scelte: Object.create(null), errore: "", collegamento: false, richiesta: null };

  const $ = function (s) { return app.querySelector(s); };
  const esc = function (s) { return GQ.esc(String(s == null ? "" : s)); };

  function nomeSalvato() { try { return localStorage.getItem(NOME) || ""; } catch (e) { return ""; } }
  function salvaNome(n) { try { localStorage.setItem(NOME, n); } catch (e) { /* nulla */ } }
  function idSalvato() { try { return localStorage.getItem(ID + T.stanza) || ""; } catch (e) { return ""; } }
  function salvaId(id) { try { localStorage.setItem(ID + T.stanza, id); } catch (e) { /* nulla */ } }
  function scelteSalvate() {
    try { return JSON.parse(localStorage.getItem(SCELTE + T.stanza) || "{}") || {}; } catch (e) { return {}; }
  }
  function salvaScelte() { try { localStorage.setItem(SCELTE + T.stanza, JSON.stringify(T.scelte)); } catch (e) { /* nulla */ } }
  /* un id per questa stanza, sempre lo stesso finché si resta sulla stessa aula */
  function assicuraId() { if (!T.id) { T.id = idSalvato() || ("p" + C.nuovaStanza()); salvaId(T.id); } return T.id; }

  /* ------------------------------------------------------------ collegamento */
  function invia(obj) { if (T.canale) return T.canale.invia(obj).catch(function () { return false; }); return Promise.resolve(false); }
  function entra() { invia({ t: "entra", id: T.id, nome: T.nome }); }

  async function collega() {
    if (T.collegamento) return;
    T.collegamento = true; T.errore = ""; disegna();
    try {
      T.canale = await C.collega({
        stanza: T.stanza, segreto: T.segreto,
        suMessaggio: function (m) {
          if (!m || m.t !== "stato") return;
          T.stato = m;
          if (T.attesa) { clearTimeout(T.attesa); T.attesa = null; }
          disegna();
        },
        suStato: function (s) { if (s === "chiuso") { T.errore = "Collegamento interrotto. Controllate la connessione e riprovate."; disegna(); } }
      });
      T.collegamento = false;
      assicuraId();
      entra();
      /* finché il monitor non risponde, il telefono si riannuncia; dopo tre tentativi lo dice */
      if (T.richiesta) clearInterval(T.richiesta);
      let tentativi = 0;
      T.richiesta = setInterval(function () {
        if (T.stato) { clearInterval(T.richiesta); T.richiesta = null; return; }
        if (++tentativi >= 3) {
          clearInterval(T.richiesta); T.richiesta = null;
          T.errore = "Il monitor non risponde: controllate che l'aula sia aperta e che il QR sia quello giusto.";
          disegna(); return;
        }
        entra();
      }, 5000);
      disegna();
    } catch (e) {
      T.collegamento = false; T.canale = null; T.errore = e.message; disegna();
    }
  }

  /* ------------------------------------------------------------ viste */
  function vistaIngresso() {
    app.innerHTML =
      '<header class="a-testa"><span class="a-occhiello">Modalità aula · telefono</span>' +
      "<h1>Rispondi dal telefono</h1>" +
      "<p>Aprite questa pagina dal QR che compare sullo schermo dell'aula. Le domande restano sul monitor: qui scegliete solo la risposta.</p></header>" +
      '<section class="a-scheda">' +
      '<p class="a-errore" role="alert">Non c\'è nessuna aula collegata a questa pagina. Inquadrate il QR mostrato sullo schermo oppure chiedete l\'indirizzo a chi conduce.</p>' +
      '<p class="a-nota">Il sito completo resta senza rete: solo in questa modalità i messaggi passano cifrati da un broker pubblico.</p>' +
      "</section>";
  }

  function vistaNome() {
    app.innerHTML =
      '<header class="a-testa"><span class="a-occhiello">Modalità aula · telefono</span>' +
      '<h1>Aula <b class="a-codice">' + C.etichetta(T.stanza) + "</b></h1>" +
      "<p>Scrivete il nome: chi conduce vede chi è collegato e chi ha risposto. Nessun altro dato lascia il telefono.</p></header>" +
      '<form class="a-scheda" id="a-entra">' +
      '<label class="a-campo">Il tuo nome<input id="a-nome" type="text" maxlength="40" autocomplete="given-name" value="' + esc(T.nome) + '" required></label>' +
      (T.errore ? '<p class="a-errore" role="alert">' + esc(T.errore) + "</p>" : "") +
      '<button class="a-bt a-bt-primario a-bt-grande" type="submit"' + (T.collegamento ? " disabled" : "") + ">" +
      (T.collegamento ? "Mi collego…" : "Entra nell'aula") + "</button>" +
      '<p class="a-nota">Le risposte viaggiano cifrate e si vedono solo sullo schermo di chi conduce.</p>' +
      "</form>";
    const campo = $("#a-nome");
    if (T.nome) { campo.focus(); campo.setSelectionRange(T.nome.length, T.nome.length); }
    $("#a-entra").onsubmit = function (e) {
      e.preventDefault();
      const n = campo.value.trim();
      if (!n) { campo.focus(); return; }
      T.nome = n; salvaNome(n); assicuraId();
      collega();
    };
  }

  function opzioni(d) {
    if (d.tipo === "vf") {
      return '<div class="a-risposte a-risposte-vf">' + ["Vero", "Falso"].map(function (v) {
        return '<button class="a-risp-bt' + (T.scelte[d.n] === v ? " a-scelta-fatta" : "") + '" type="button" data-v="' + v + '">' +
          '<span class="a-lettera">' + v.charAt(0) + "</span>" + v + "</button>";
      }).join("") + "</div>";
    }
    return '<div class="a-risposte">' + (d.opzioni || []).map(function (o, i) {
      const l = "ABCD"[i];
      return '<button class="a-risp-bt' + (T.scelte[d.n] === l ? " a-scelta-fatta" : "") + '" type="button" data-v="' + l + '">' +
        '<span class="a-lettera">' + l + "</span>" + esc(o) + "</button>";
    }).join("") + "</div>";
  }

  function vistaDomanda() {
    const s = T.stato, d = s.domanda;
    const scelta = T.scelte[d.n];
    app.innerHTML =
      '<header class="a-testa a-testa-tel"><span class="a-occhiello">Aula ' + C.etichetta(T.stanza) + " · domanda " + s.n + " di " + s.totale + "</span>" +
      '<h1 class="a-testo-tel">' + esc(d.testo) + "</h1></header>" +
      opzioni(d) +
      '<div class="a-inviata" id="a-inviata" role="status">' +
      (scelta ? GQ.icona("ok") + " Risposta inviata: <b>" + esc(scelta) + "</b> <small>Potete cambiarla finché lo schermo non passa avanti.</small>"
        : "Scegliete una risposta. Se cambiate idea, toccatene un'altra.") + "</div>" +
      '<div class="a-piede-tel">' +
      '<button class="a-bt a-bt-mano" id="a-mano" type="button">&#9995; Alza la mano</button>' +
      '<span class="a-stato' + (T.canale && T.canale.aperto() ? " a-ok" : " a-ko") + '">' + (T.canale && T.canale.aperto() ? "Collegato" : "Senza canale") + "</span>" +
      "</div>";

    app.querySelectorAll(".a-risp-bt").forEach(function (b) {
      b.onclick = function () {
        const v = b.getAttribute("data-v");
        T.scelte[d.n] = v;
        salvaScelte();
        invia({ t: "risposta", id: T.id, nome: T.nome, n: d.n, scelta: v });
        disegna();
        GQ.avviso("Risposta " + v + " inviata.", "ok");
      };
    });
    $("#a-mano").onclick = function () {
      invia({ t: "mano", id: T.id, nome: T.nome });
      GQ.avviso("Mano alzata: chi conduce vede il tuo nome.", "ok");
      this.classList.add("a-mano-alzata");
    };
  }

  function vistaAttesa() {
    app.innerHTML =
      '<header class="a-testa a-testa-tel"><span class="a-occhiello">Aula ' + C.etichetta(T.stanza) + "</span>" +
      "<h1>Ci sei, " + esc(T.nome) + "</h1>" +
      "<p>Guardate lo schermo grande: la prima domanda arriva tra poco. Qui compariranno le risposte da toccare.</p></header>" +
      '<section class="a-scheda"><p class="a-attesa"><span class="a-punto"></span>Aspetto la domanda…</p>' +
      (T.errore ? '<p class="a-errore" role="alert">' + esc(T.errore) + "</p>" : "") +
      '<button class="a-bt a-bt-mano" id="a-mano" type="button">&#9995; Alza la mano</button></section>';
    const b = $("#a-mano");
    if (b) b.onclick = function () { invia({ t: "mano", id: T.id, nome: T.nome }); GQ.avviso("Mano alzata.", "ok"); };
  }

  function vistaFine() {
    const risposte = Object.keys(T.scelte).length;
    app.innerHTML =
      '<header class="a-testa a-testa-tel"><span class="a-occhiello">Aula ' + C.etichetta(T.stanza) + "</span>" +
      "<h1>Quiz finito</h1><p>Grazie, " + esc(T.nome) + "! Avete risposto a " + risposte + " " +
      (risposte === 1 ? "domanda" : "domande") + ". Chi conduce corregge le risposte dalla sua area riservata.</p></header>" +
      '<section class="a-scheda"><a class="a-bt a-bt-chiaro" href="../index.html">Torna al Grande Quiz</a></section>';
  }

  function vistaErrore() {
    app.innerHTML =
      '<header class="a-testa a-testa-tel"><span class="a-occhiello">Modalità aula · telefono</span><h1>Non riesco a collegarmi</h1>' +
      '<p class="a-errore" role="alert">' + esc(T.errore) + "</p></header>" +
      '<section class="a-scheda">' +
      '<p>Controllate di avere Internet e che lo schermo dell\'aula sia ancora aperto, poi riprovate.</p>' +
      '<button class="a-bt a-bt-primario a-bt-grande" id="a-riprova" type="button">Riprova</button>' +
      '<a class="a-bt a-bt-chiaro" href="telefono.html">Inquadra un altro QR</a></section>';
    $("#a-riprova").onclick = function () { T.stato = null; T.errore = ""; collega(); };
  }

  function disegna() {
    if (!T.stanza || !T.segreto) vistaIngresso();
    else if (T.errore && !T.canale) vistaErrore();
    else if (T.stato && T.stato.domanda) vistaDomanda();
    else if (T.stato && T.stato.fase === "fine") vistaFine();
    else if (T.nome) vistaAttesa();
    else vistaNome();
  }

  /* ------------------------------------------------------------ avvio */
  const letto = C.leggiHash(location.hash || location.href);
  if (letto) {
    T.stanza = letto.stanza; T.segreto = letto.segreto; T.nome = nomeSalvato();
    T.id = idSalvato();              // stesso partecipante di prima, non uno nuovo
    T.scelte = scelteSalvate();      // le risposte già date tornano visibili
  }
  window.addEventListener("hashchange", function () { location.reload(); });
  window.addEventListener("beforeunload", function () {
    if (T.richiesta) clearInterval(T.richiesta);
    try { if (T.canale) T.canale.chiudi(); } catch (e) { /* nulla */ }
  });
  disegna();
  /* pagina ricaricata dentro la stessa aula: ci si ricollega da soli, con lo stesso id */
  if (T.stanza && T.segreto && T.nome) collega();
})();
