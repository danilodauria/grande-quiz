#!/usr/bin/env python3
"""Il Grande Quiz dell'Informatica — controlli della modalità aula senza browser.

Uso:  python3 tests/test_aula_senza_browser.py

Non serve Playwright né Chromium: si leggono i file di docs/aula e si controlla che
1) i sette file della modalità aula ci siano e non siano vuoti;
2) il link che finisce nel QR resti sotto i 106 byte;
3) nel sito pubblico non ci sia nessuna soluzione in chiaro.
Autore: Danilo D'Auria — MIT
"""
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AULA = os.path.join(REPO, "docs", "aula")
ESITO = {"ok": 0, "ko": 0}

# le stesse spie di strumenti/costruisci.py: se compaiono nel sito pubblico, una soluzione è scoperta
SPIE = ["Tim Berners-Lee —", '"correct":', '"giusta":', '"correct": ', '"giusta": ',
        'class="answer"', "1-b, 2-c, 3-d, 4-a"]

FILE_AULA = ["index.html", "schermo.html", "telefono.html", "canale.js", "schermo.js", "telefono.js", "aula.css"]
LIMITE_QR = 106                     # entraInQr() in canale.js
INDIRIZZO = "https://danilodauria.github.io/grande-quiz/aula/"


def check(nome, cond):
    ESITO["ok" if cond else "ko"] += 1
    print(("  OK   " if cond else "  FAIL ") + nome)
    return cond


def leggi(percorso):
    with open(percorso, encoding="utf-8") as f:
        return f.read()


def prove_file():
    print("== 1. La modalità aula è completa")
    for nome in FILE_AULA:
        p = os.path.join(AULA, nome)
        check("docs/aula/%s esiste e non è vuoto" % nome, os.path.isfile(p) and os.path.getsize(p) > 0)
    for nome in ("canale.js", "schermo.js", "telefono.js"):
        p = os.path.join(AULA, nome)
        if os.path.isfile(p):
            testo = leggi(p)
            check("docs/aula/%s non è un file di soli commenti" % nome, len(re.sub(r"/\*.*?\*/", "", testo, flags=re.S).strip()) > 200)
    # i sorgenti dell'aula e la copia pubblicata devono restare identici
    sorgenti = os.path.join(REPO, "sorgenti", "extra", "aula")
    if os.path.isdir(sorgenti):
        for nome in FILE_AULA:
            a, b = os.path.join(sorgenti, nome), os.path.join(AULA, nome)
            check("docs/aula/%s è la copia di sorgenti/extra/aula/%s" % (nome, nome),
                  os.path.isfile(a) and os.path.isfile(b) and leggi(a) == leggi(b))


def prove_qr():
    print("== 2. Il link del QR resta sotto i %d byte" % LIMITE_QR)
    canale = leggi(os.path.join(AULA, "canale.js"))

    m = re.search(r"function entraInQr\(testo\)\s*\{\s*return enc\.encode\(String\(testo\)\)\.length <= (\d+)", canale)
    check("canale.js controlla il limite di %d byte" % LIMITE_QR, m is not None and int(m.group(1)) == LIMITE_QR)

    # la stanza è «b<indice>-» + 12 caratteri, la chiave 16 byte in base64url = 22 caratteri
    m = re.search(r"function nuovaStanza\(indice\)[\s\S]{0,300}?new Uint8Array\((\d+)\)", canale)
    byte_stanza = int(m.group(1)) if m else 0
    check("la stanza è di 12 caratteri", byte_stanza == 12)

    m = re.search(r"function nuovaChiave\(\)\s*\{\s*return b64u\(crypto\.getRandomValues\(new Uint8Array\((\d+)\)\)\)", canale)
    byte_chiave = int(m.group(1)) if m else 0
    check("la chiave è di 16 byte casuali", byte_chiave == 16)
    caratteri_chiave = (byte_chiave * 8 + 5) // 6          # base64url senza «=»
    check("la chiave sta in 22 caratteri", caratteri_chiave == 22)

    alfabeto = re.search(r'const ALFABETO = "([^"]+)"', canale)
    check("l'alfabeto della stanza ha almeno 30 segni", alfabeto is not None and len(alfabeto.group(1)) >= 30)

    # il limite dell'analisi del link deve accettare proprio queste lunghezze
    m = re.search(r"\(\s*(b\[0-3\]-\[a-z0-9\]\{(\d+),(\d+)\})\s*\)\s*\\\.\s*\(\s*(\[A-Za-z0-9_-\]\{(\d+),(\d+)\})", canale)
    check("leggiHash() accetta stanza e chiave di questa lunghezza",
          m is not None and int(m.group(2)) <= byte_stanza <= int(m.group(3))
          and int(m.group(5)) <= caratteri_chiave <= int(m.group(6)))

    link = INDIRIZZO + "telefono.html#b0-" + "a" * byte_stanza + "." + "A" * caratteri_chiave
    byte_link = len(link.encode("utf-8"))
    check("il link del QR pubblicato sta in %d byte (ne usa %d)" % (LIMITE_QR, byte_link), byte_link <= LIMITE_QR)
    check("l'etichetta dell'aula resta di quattro caratteri",
          re.fullmatch(r"[A-Z0-9]{4}", re.sub(r"^b[0-9]-", "", "b0-" + "a" * byte_stanza)[-4:].upper()) is not None)


def prove_nessuna_soluzione():
    print("== 3. Nessuna soluzione in chiaro")
    trovate = []
    for radice, _, files in os.walk(os.path.join(REPO, "docs")):
        for f in files:
            if not f.endswith((".html", ".js", ".json", ".css", ".md", ".txt")):
                continue
            p = os.path.join(radice, f)
            testo = leggi(p)
            for spia in SPIE:
                if spia in testo:
                    trovate.append("%s: %s" % (os.path.relpath(p, REPO), spia))
    check("nessuna spia di soluzione nei file del sito" + (" — " + "; ".join(trovate) if trovate else ""), not trovate)

    # «spiegazioni» o «la risposta giusta» sono frasi normali: qui si cercano i campi veri
    campi = re.compile(r"[\"']?(giusta|spiega|correct|answer)\"?'?\s*:")
    for nome in FILE_AULA:
        p = os.path.join(AULA, nome)
        if not os.path.isfile(p):
            continue
        trovati = campi.findall(leggi(p))
        check("docs/aula/%s non ha campi con le soluzioni" % nome + (" (trovati: %s)" % " ".join(sorted(set(trovati))) if trovati else ""),
              not trovati)


def chiavi_export(percorso, ancora=r"impostazioni:\s*\{([\s\S]*?)\}"):
    """Nomi dei campi dentro `impostazioni` del file esportato, presi dal codice del sito."""
    testo = leggi(percorso)
    m = re.search(ancora, testo)
    if not m:
        return set()
    return set(re.findall(r"([A-Za-z][A-Za-z0-9]*)\s*:", m.group(1)))


def prove_lingua_comune():
    print("== 4. I due export parlano la stessa lingua")
    aula = chiavi_export(os.path.join(AULA, "schermo.js"))
    quiz = chiavi_export(os.path.join(REPO, "docs", "quiz", "quiz.js"))
    print("  campi aula:", ", ".join(sorted(aula)))
    print("  campi quiz:", ", ".join(sorted(quiz)))
    check("l'aula esporta `quante`", "quante" in aula)
    check("il quiz normale esporta `quante`", "quante" in quiz)
    check("l'aula non inventa campi che il quiz normale non ha", aula and aula <= quiz)
    check("entrambi usano la parola `ambito`", "ambito" in aula and "ambito" in quiz)
    check("entrambi usano `modalita`", "modalita" in aula and "modalita" in quiz)
    check("il quiz normale dichiara quante domande ha fatto (ses.elenco.length)",
          re.search(r"quante:\s*ses\.elenco\.length", leggi(os.path.join(REPO, "docs", "quiz", "quiz.js"))) is not None)
    check("l'aula dichiara quante domande ha fatto (H.domande.length)",
          re.search(r"quante:\s*H\.domande\.length", leggi(os.path.join(AULA, "schermo.js"))) is not None)


def prove_ripiego_443():
    print("== 5. Il ripiego sulle reti che aprono solo la 443")
    canale = leggi(os.path.join(AULA, "canale.js"))

    m = re.search(r"const BROKER = \[([\s\S]*?)\];", canale)
    coda = m.group(1) if m else ""
    voci = re.findall(r"url: \"([^\"]+)\"", coda)
    check("i broker in coda sono quattro", len(voci) == 4)
    check("il quarto è raggiungibile dalla 443 (shiftr.io)",
          len(voci) == 4 and re.search(r"wss://public\.cloud\.shiftr\.io:443$", voci[3]) is not None)
    check("il quarto broker porta le credenziali nel CONNECT",
          re.search(r"utente: \"public\", parola: \"public\"", coda) is not None)

    m = re.search(r"wss://public\.cloud\.shiftr\.io:443\",[^\n}]*timeout: (\d+)", coda)
    attesa_443 = int(m.group(1)) if m else 0
    check("il quarto broker ha un timeout più breve degli altri (7 s)", 0 < attesa_443 < 7000)

    m = re.search(r"function connect\(idCliente, keepAlive, cred\)\s*\{([\s\S]*?)\n  \}", canale)
    corpo_connect = m.group(1) if m else ""
    check("connect() mette username e password quando il broker li chiede (flag 0xc0)",
          re.search(r"flag \|= 0xc0", corpo_connect) is not None
          and re.search(r"str\(cred\.utente\)\.concat\(str\(cred\.parola \|\| \"\"\)\)", corpo_connect) is not None)
    check("senza credenziali il CONNECT resta a sessione pulita (flag 2)", "let flag = 2" in corpo_connect)
    check("le credenziali non finiscono nel canale cifrato (nessun invio di parola)",
          re.search(r"invia[\s\S]{0,400}?parola", canale) is None)

    m = re.search(r"\(\s*(b\[0-3\]-\[a-z0-9\]\{[^)]+)\)", canale)
    check("il link del QR accetta la stanza del quarto broker (b3-)", m is not None)

    m = re.search(r"function ordineBroker\(stanza\)\s*\{([\s\S]*?)\n  \}", canale)
    corpo_ordine = m.group(1) if m else ""
    check("senza stanza si parte dal broker che ha funzionato l'ultima volta",
          "indiceRicordato()" in corpo_ordine)
    check("il broker funzionante si ricorda in locale",
          re.search(r"localStorage\.setItem\(CHIAVE_BROKER", canale) is not None
          and re.search(r"localStorage\.getItem\(CHIAVE_BROKER", canale) is not None)
    schermo = leggi(os.path.join(AULA, "schermo.js"))
    check("l'errore dello schermo nomina le porte 8884, 8084 e 8081",
          "Se la rete blocca le porte 8884, 8084 e 8081" in schermo and 'role="alert"' in schermo)

    check("chi si collega si segna il broker riuscito",
          re.search(r"provaBroker\(BROKER\[i\], io\); (usato = BROKER\[i\]\.url; )?ricorda\(i\)", canale) is not None
          or re.search(r"ricorda\(i\); break;", canale) is not None)


def prove_rientro():
    print("== 6. Il telefono che ricarica rientra come lo stesso partecipante")
    tel = leggi(os.path.join(AULA, "telefono.js"))
    check("il telefono salva un identificativo per ogni stanza",
          'const ID = "gq.aula.id."' in tel and "salvaId(" in tel)
    check("il telefono ricorda le risposte date nella stanza",
          'const SCELTE = "gq.aula.scelte."' in tel and "salvaScelte()" in tel)
    check("l'identificativo salvato viene ritrovato all'avvio",
          re.search(r"T\.id = idSalvato\(\)", tel) is not None and re.search(r"T\.scelte = scelteSalvate\(\)", tel) is not None)
    check("con nome e stanza già noti il telefono si ricollega da solo",
          re.search(r"if \(T\.stanza && T\.segreto && T\.nome\) collega\(\)", tel) is not None)


def main():
    print("Il Grande Quiz dell'Informatica — modalità aula (senza browser)")
    prove_file()
    prove_qr()
    prove_nessuna_soluzione()
    prove_lingua_comune()
    prove_ripiego_443()
    prove_rientro()
    print()
    print("prove superate: %d, fallite: %d" % (ESITO["ok"], ESITO["ko"]))
    if ESITO["ko"]:
        print("PROVE FALLITE")
        return 1
    print("TUTTE LE PROVE DELL'AULA (SENZA BROWSER) SUPERATE")
    return 0


if __name__ == "__main__":
    sys.exit(main())
