// =====================================================
// CALENDRIERS.JS
// Construction et affichage des calendriers
// =====================================================
import {
    getFirestore,
    collection,
    onSnapshot,
    getDocs,
    query,
    where
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";
import { app } from
    "../firebase-config.js";

const db = getFirestore(app);

// =====================================================
// LECTURE DU DERNIER CALENDRIER PUBLIÉ DANS FIRESTORE
// =====================================================
async function chargerCalendrierFirestore(
    anneeUniversitaire,
    niveauCode,
    semestreCode,
    regimeCode,
    sessionCode
) {
    try {
        const snapshot = await getDocs(
            query(collection(db, "calendriers"),
                where("statut", "==", "publie"),
                where("anneeUniversitaire", "==", anneeUniversitaire),
                where("niveauCode", "==", niveauCode),
                where("semestreCode", "==", semestreCode),
                where("regimeCode", "==", regimeCode),
                where("sessionCode", "==", sessionCode))
        );

        const calendriers = [];

        snapshot.forEach((doc) => {
            const data = doc.data();
            if (
                data.anneeUniversitaire === anneeUniversitaire &&
                data.niveauCode === niveauCode &&
                data.semestreCode === semestreCode &&
                data.regimeCode === regimeCode &&
                data.sessionCode === sessionCode &&
                data.statut === "publie"
            ) {
                calendriers.push({
                    id: doc.id,
                    ...data
                });
            }
        });

        if (calendriers.length === 0) {
            console.log(
                "ℹ️ Aucun calendrier publié trouvé dans Firestore."
            );
            return null;
        }

        // Dernière version selon modifieLe
        calendriers.sort((a, b) => {
            const dateA = a.modifieLe?.toMillis
                ? a.modifieLe.toMillis()
                : 0;
            const dateB = b.modifieLe?.toMillis
                ? b.modifieLe.toMillis()
                : 0;
            return dateB - dateA;
        });

        const calendrier = calendriers[0];

        console.log(
            "✓ Calendrier publié trouvé dans Firestore :",
            calendrier.id
        );
        console.log(
            "📅 Planning Firestore :",
            calendrier.planning
        );

        return calendrier;
    } catch (erreur) {
        console.error(
            "❌ Erreur lecture Firestore :",
            erreur
        );
        throw erreur; // Une lecture refusée n'est pas un résultat vide.
    }
}

function initialiserCalendriersPublics() {
    const tableau =
        document.getElementById("tableauCalendrier");
    const niveauCalendrier =
        document.getElementById("niveauCalendrier");
    const selectSemestre =
        document.getElementById("selectSemestre");
    const selectRegime =
        document.getElementById("selectRegime");
    const selectSession =
        document.getElementById("selectSession");
    const selectAnnee = document.getElementById("anneeUniversitaire");
    const selectNiveau = document.getElementById("selectNiveau");
    if (!tableau || !selectSemestre || !selectRegime || !selectSession) return;

    let sessionsFirestore = [];
    let sessionsPretes = false;
    let erreurSessions = false;
    let numeroRendu = 0;

    // Clé composite : un même code peut exister sur plusieurs années.
    function cleSession(session) {
        return JSON.stringify([session.anneeUniversitaire, session.semestreCode,
            session.regimeCode, session.sessionCode]);
    }
    function sessionsDuFiltre() {
        return sessionsFirestore.filter(session =>
            session.semestreCode === selectSemestre.value &&
            session.regimeCode === selectRegime.value &&
            (!selectAnnee || session.anneeUniversitaire === selectAnnee.value));
    }
    function afficherMessage(message) {
        tableau.innerHTML = "";
        const tbody = document.createElement("tbody");
        const ligne = document.createElement("tr");
        const cellule = document.createElement("td");
        cellule.colSpan = 2;
        cellule.textContent = message;
        ligne.appendChild(cellule);
        tbody.appendChild(ligne);
        tableau.appendChild(tbody);
    }
    function mettreAJourRegimes() {
        const ancienneValeur = selectRegime.value;
        const regimes = [...new Set(sessionsFirestore
            .filter(s => !selectAnnee || s.anneeUniversitaire === selectAnnee.value)
            .map(s => s.regimeCode))].sort();
        selectRegime.innerHTML = "";
        regimes.forEach(code => {
            const option = document.createElement("option");
            option.value = code;
            option.textContent = code;
            selectRegime.appendChild(option);
        });
        selectRegime.disabled = regimes.length === 0;
        if (regimes.includes(ancienneValeur)) selectRegime.value = ancienneValeur;
        mettreAJourSessions();
    }

    selectSession.disabled = true;
    afficherMessage("Chargement des sessions depuis Firestore…");
    onSnapshot(collection(db, "sessions"), snapshot => {
        // Refuser les métadonnées incomplètes, sans inventer ni normaliser des codes.
        sessionsFirestore = snapshot.docs.map(doc => doc.data()).filter(session =>
            ["anneeUniversitaire", "semestreCode", "regimeCode", "sessionCode"]
                .every(champ => typeof session[champ] === "string" && session[champ].trim() !== ""));
        sessionsPretes = true;
        erreurSessions = false;
        mettreAJourRegimes();
    }, erreur => {
        console.error("Erreur de lecture des sessions Firestore :", erreur);
        sessionsPretes = false;
        erreurSessions = true;
        sessionsFirestore = [];
        ++numeroRendu; // invalider toute lecture de calendrier en cours
        selectRegime.disabled = true;
        selectSession.disabled = true;
        selectRegime.innerHTML = '<option value="">Erreur de chargement</option>';
        selectSession.innerHTML = '<option value="">Erreur de chargement</option>';
        afficherMessage("Impossible de lire les sessions Firestore. Vérifiez la connexion et les autorisations.");
    });

    // =================================================
    // Récupère le code niveau pur (L1, L2, L3, MP, MR)
    // même si le titre a déjà été enrichi avec session/année
    // =================================================
    function getNiveauCode() {
        if (!niveauCalendrier) return "";
        if (selectNiveau) return selectNiveau.value;
        // On prend uniquement la partie avant le premier " — "
        return niveauCalendrier.textContent
            .trim()
            .split("—")[0]
            .trim();
    }

    // =================================================
    // CONSTRUIRE LE CALENDRIER
    // =================================================
    async function construireCalendrier() {
        console.log("====================================");
        console.log("AFFICHAGE DU CALENDRIER FIRESTORE");
        console.log("====================================");

        // -------------------------------------------------
        // Vérification du tableau
        // -------------------------------------------------
        if (!tableau) {
            console.error(
                "Calendrier : tableauCalendrier introuvable."
            );
            return;
        }

        const rendu = ++numeroRendu;
        if (!sessionsPretes) {
            afficherMessage(erreurSessions
                ? "Impossible de lire les sessions Firestore. Vérifiez la connexion et les autorisations."
                : "Chargement des sessions depuis Firestore…");
            return;
        }
        // Préparer hors DOM ; seule la dernière requête peut publier son rendu.
        const thead = document.createElement("thead");
        const tbody = document.createElement("tbody");

        // -------------------------------------------------
        // Récupération des paramètres sélectionnés
        // -------------------------------------------------
        const niveau = getNiveauCode();   // L1, L2, L3, MP, MR...
        const semestre =
            selectSemestre
                ? selectSemestre.value
                : "";
        const regime =
            selectRegime
                ? selectRegime.value
                : "";
        const sessionSelectionnee = sessionsDuFiltre().find(
            session => cleSession(session) === selectSession.value);
        const sessionCode = sessionSelectionnee?.sessionCode || "";

        const intituleSession =
            sessionSelectionnee
                ? sessionSelectionnee.sessionLibelle || ""
                : "";

        const anneeUniversitaire =
            sessionSelectionnee
                ? sessionSelectionnee.anneeUniversitaire || ""
                : "";

        // -------------------------------------------------
        // Mise à jour du titre du calendrier
        // -------------------------------------------------
        if (niveauCalendrier) {
            niveauCalendrier.textContent =
                niveau +
                (intituleSession
                    ? " — " + intituleSession
                    : "") +
                (anneeUniversitaire
                    ? " — " + anneeUniversitaire
                    : "");
        }

        console.log("Niveau :", niveau);
        console.log("Semestre :", semestre);
        console.log("Régime :", regime);
        console.log("Session :", sessionCode);
        console.log("Intitulé :", intituleSession);
        console.log("Année universitaire :", anneeUniversitaire);

        // -------------------------------------------------
        // Vérification des filtres
        // -------------------------------------------------
        if (
            !niveau ||
            !semestre ||
            !regime ||
            !sessionCode ||
            !anneeUniversitaire
        ) {
            console.warn(
                "⚠️ Tous les filtres ne sont pas sélectionnés."
            );
            afficherMessage("Aucune session disponible pour ces filtres, ou sélection incomplète.");
            return;
        }

        afficherMessage("Chargement du calendrier publié…");
        // -------------------------------------------------
        // LECTURE DU CALENDRIER PUBLIÉ DANS FIRESTORE
        // -------------------------------------------------
        let calendrierFirestore;
        try {
            calendrierFirestore = await chargerCalendrierFirestore(
                anneeUniversitaire, niveau, semestre, regime, sessionCode);
        } catch (erreur) {
            if (rendu !== numeroRendu) return;
            afficherMessage("Impossible de lire le calendrier Firestore. Vérifiez la connexion, les autorisations et les index.");
            return;
        }
        if (rendu !== numeroRendu) return;
        tableau.innerHTML = "";
        tableau.appendChild(thead);
        tableau.appendChild(tbody);

        console.log(
            "📦 Calendrier Firestore :",
            calendrierFirestore
        );

        // -------------------------------------------------
        // Aucun calendrier publié
        // -------------------------------------------------
        if (!calendrierFirestore) {
            const ligne =
                document.createElement("tr");
            const cellule =
                document.createElement("td");
            cellule.colSpan = 2;
            cellule.textContent =
                "Aucun calendrier publié pour cette sélection.";
            ligne.appendChild(cellule);
            tbody.appendChild(ligne);
            return;
        }

        // -------------------------------------------------
        // Récupération du planning déjà préparé
        // par l'Admin
        // -------------------------------------------------
        const planning =
            calendrierFirestore.planning;

       console.log(
    "🔎 STRUCTURE RÉELLE DES CELLULES :",
    JSON.stringify(
        planning.filieres.slice(0, 2).map(f => ({
            filiereCode: f.filiereCode,
            cellules: f.cellules?.slice(0, 5)
        })),
        null,
        2
    )
);

        if (
            !planning ||
            !Array.isArray(planning.filieres)
        ) {
            console.error("Le calendrier publié contient un planning inexploitable.");
            afficherMessage("Le calendrier publié contient un planning inexploitable.");
            return;
        }

        console.log(
            "✓ Planning récupéré depuis Firestore."
        );
        console.log(
            "📊 Filières du planning :",
            planning.filieres
        );

        // =================================================
        // CONSTRUCTION DES COLONNES À PARTIR DES CELLULES
        // FIRESTORE
        // =================================================
        const colonnesMap =
            new Map();

        planning.filieres.forEach(
            function (filiere) {
                const cellules =
                    Array.isArray(filiere.cellules)
                        ? filiere.cellules
                        : [];

                cellules.forEach(
                    function (cellule) {
                        const creneauOrdre =
                            Number(
                                cellule.creneauOrdre
                            );

                        let dateCle = "";

                        if (
                            cellule.date &&
                            typeof cellule.date.toDate === "function"
                        ) {
                            const date =
                                cellule.date.toDate();
                            dateCle =
                                date.toISOString()
                                    .substring(0, 10);
                        }
                        else if (
                            cellule.dateAffichage
                        ) {
                            dateCle =
                                cellule.dateAffichage;
                        }

                        const cle =
                            dateCle +
                            "_" +
                            creneauOrdre;

                        if (!colonnesMap.has(cle)) {
                            colonnesMap.set(
                                cle,
                                {
                                    cle: cle,
                                    date: cellule.date,
                                    dateAffichage:
                                        cellule.dateAffichage || dateCle,
                                    creneauOrdre:
                                        creneauOrdre,
                                    heureDebutAffichage:
                                        cellule.heureDebutAffichage || "",
                                    heureFinAffichage:
                                        cellule.heureFinAffichage || ""
                                }
                            );
                        }
                    }
                );
            }
        );

        // -------------------------------------------------
        // Tri des colonnes
        // -------------------------------------------------
        const colonnes =
            Array.from(
                colonnesMap.values()
            );

        
colonnes.sort(
    function (a, b) {

        // Récupérer la date de la première colonne
        const dateA = a.date
            ? (
                typeof a.date.toDate === "function"
                    ? a.date.toDate()
                    : new Date(a.date)
            )
            : null;

        // Récupérer la date de la deuxième colonne
        const dateB = b.date
            ? (
                typeof b.date.toDate === "function"
                    ? b.date.toDate()
                    : new Date(b.date)
            )
            : null;

        // Comparer les dates
        if (dateA && dateB) {
            const differenceDate =
                dateA.getTime() - dateB.getTime();

            if (differenceDate !== 0) {
                return differenceDate;
            }
        }

        // Pour une même date, comparer les créneaux
        return (
            a.creneauOrdre - b.creneauOrdre
        );
    }
);


        console.log(
            "📅 Colonnes du calendrier Firestore :",
            colonnes
        );

        // =================================================
        // EN-TÊTE : FILIÈRE + AMPHIS + DATES
        // =================================================
        const ligneDates =
            document.createElement("tr");

        const thFiliere =
            document.createElement("th");
        thFiliere.textContent =
            "FILIÈRE";
        thFiliere.rowSpan = 2;
        ligneDates.appendChild(
            thFiliere
        );

        const thAmphis =
            document.createElement("th");
        thAmphis.textContent =
            "AMPHIS";
        thAmphis.rowSpan = 2;
        ligneDates.appendChild(
            thAmphis
        );

        // -------------------------------------------------
        // Regroupement des colonnes par date
        // -------------------------------------------------
        let indexColonne = 0;

        while (
            indexColonne < colonnes.length
        ) {
            const colonne =
                colonnes[indexColonne];

            const dateCle =
                colonne.date &&
                typeof colonne.date.toDate === "function"
                    ? colonne.date.toDate()
                        .toISOString()
                        .substring(0, 10)
                    : colonne.dateAffichage;

            let nombreCreneaux = 1;
            let j =
                indexColonne + 1;

            while (
                j < colonnes.length
            ) {
                const autre =
                    colonnes[j];

                const autreDateCle =
                    autre.date &&
                    typeof autre.date.toDate === "function"
                        ? autre.date.toDate()
                            .toISOString()
                            .substring(0, 10)
                        : autre.dateAffichage;

                if (
                    autreDateCle !==
                    dateCle
                ) {
                    break;
                }

                nombreCreneaux++;
                j++;
            }

            const thDate =
                document.createElement("th");

            if (
                colonne.date &&
                typeof colonne.date.toDate === "function"
            ) {
                thDate.textContent =
                    formaterDateDepuisObjet(
                        colonne.date.toDate()
                    );
            }
            else {
                thDate.textContent =
                    colonne.dateAffichage ||
                    dateCle;
            }

            thDate.colSpan =
                nombreCreneaux;

            ligneDates.appendChild(
                thDate
            );

            indexColonne = j;
        }

        thead.appendChild(
            ligneDates
        );

        // =================================================
        // LIGNE DES HORAIRES
        // =================================================
        const ligneCreneaux =
            document.createElement("tr");

        colonnes.forEach(
            function (colonne) {
                const th =
                    document.createElement("th");

                const heureDebut =
                    colonne.heureDebutAffichage;
                const heureFin =
                    colonne.heureFinAffichage;

                if (
                    heureDebut ||
                    heureFin
                ) {
                    th.textContent =
                        heureDebut +
                        "–" +
                        heureFin;
                }
                else {
                    th.textContent =
                        "Créneau " +
                        colonne.creneauOrdre;
                }

                ligneCreneaux.appendChild(
                    th
                );
            }
        );

        thead.appendChild(
            ligneCreneaux
        );

        // =================================================
        // LIGNES DES FILIÈRES
        // =================================================
        planning.filieres.forEach(
            function (filiere) {
                const ligne =
                    document.createElement("tr");

                // -------------------------------------------------
                // FILIÈRE
                // -------------------------------------------------
                const celluleFiliere =
                    document.createElement("td");
                celluleFiliere.textContent =
                    filiere.filiereCode || "";
                ligne.appendChild(
                    celluleFiliere
                );

                // -------------------------------------------------
                // AMPHIS
                // -------------------------------------------------
                const celluleAmphis =
                    document.createElement("td");

                if (
                    Array.isArray(filiere.amphis)
                ) {
                    celluleAmphis.textContent =
                        filiere.amphis.join(", ");
                }
                else {
                    celluleAmphis.textContent =
                        filiere.amphis || "";
                }

                ligne.appendChild(
                    celluleAmphis
                );

                // -------------------------------------------------
                // CELLULES DU PLANNING
                // -------------------------------------------------
                const cellules =
                    Array.isArray(filiere.cellules)
                        ? filiere.cellules
                        : [];

                colonnes.forEach(
                    function (colonne) {
                        const celluleHTML =
                            document.createElement("td");

               const celluleFirestore = cellules.find(function (cellule) {

    const dateCellule = cellule.date
        ? (
            typeof cellule.date.toDate === "function"
                ? cellule.date.toDate().toISOString().substring(0, 10)
                : new Date(cellule.date).toISOString().substring(0, 10)
        )
        : null;

    const dateColonne = colonne.date
        ? (
            typeof colonne.date.toDate === "function"
                ? colonne.date.toDate().toISOString().substring(0, 10)
                : new Date(colonne.date).toISOString().substring(0, 10)
        )
        : null;

    return (
        Number(cellule.creneauOrdre) === colonne.creneauOrdre &&
        (
            dateCellule === dateColonne ||
            (
                !dateCellule &&
                cellule.dateAffichage === colonne.dateAffichage
            )
        )
    );

});

                        // -------------------------------------------------
                        // Affichage de la matière déjà enregistrée
                        // -------------------------------------------------
                        if (
                            celluleFirestore &&
                            celluleFirestore.matiereLibelle
                        ) {
                            celluleHTML.textContent =
                                celluleFirestore.matiereLibelle;
                            celluleHTML.className =
                                "cellule-examen";
                        }
                        else {
                            celluleHTML.textContent =
                                "";
                        }

                        ligne.appendChild(
                            celluleHTML
                        );
                    }
                );

                tbody.appendChild(
                    ligne
                );
            }
        );

        console.log(
            "✅ Calendrier publié affiché depuis Firestore."
        );
    }

    // =====================================================
    // FORMATAGE D'UNE DATE JAVASCRIPT
    // =====================================================
    function formaterDateDepuisObjet(date) {
        const texte =
            date.toLocaleDateString(
                "fr-FR",
                {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric"
                }
            );
        return (
            texte.charAt(0).toUpperCase() +
            texte.slice(1)
        );
    }

    // =====================================================
    // MISE À JOUR DES SESSIONS
    // =====================================================
    function mettreAJourSessions() {
        if (!sessionsPretes) return;
        const ancienneValeur = selectSession.value;
        const sessionsDisponibles = sessionsDuFiltre();
        const uniques = [...new Map(sessionsDisponibles.map(s => [cleSession(s), s])).values()];
        selectSession.innerHTML = "";
        uniques.forEach(session => {
            const option = document.createElement("option");
            option.value = cleSession(session);
            option.textContent = (session.sessionLibelle || session.sessionCode) +
                " — " + session.anneeUniversitaire;
            selectSession.appendChild(option);
        });
        selectSession.disabled = uniques.length === 0;
        if (uniques.some(s => cleSession(s) === ancienneValeur)) {
            selectSession.value = ancienneValeur;
        }
        construireCalendrier();
    }

    // =====================================================
    // ÉVÉNEMENTS DES FILTRES
    // =====================================================
    if (selectSemestre) {
        selectSemestre.addEventListener(
            "change",
            function () {
                mettreAJourSessions();
            }
        );
    }

    if (selectRegime) {
        selectRegime.addEventListener(
            "change",
            function () {
                mettreAJourSessions();
            }
        );
    }

    if (selectSession) {
        selectSession.addEventListener(
            "change",
            function () {
                construireCalendrier();
            }
        );
    }

    if (selectAnnee) selectAnnee.addEventListener("change", mettreAJourRegimes);
    if (selectNiveau) selectNiveau.addEventListener("change", construireCalendrier);
    // Aucun prérequis Excel pour consulter un planning déjà publié.

    // =====================================================
    // EXPORT EXCEL OFFICIEL DU CALENDRIER (SSE-ENR-01)
    // =====================================================
    const btnExportExcel = document.getElementById("btnExportExcel");

    if (btnExportExcel) {
        btnExportExcel.addEventListener("click", async function () {
            const tableauExcel = document.getElementById("tableauCalendrier");

            if (!tableauExcel || !tableauExcel.tHead || !tableauExcel.tBodies.length) {
                alert("Veuillez d'abord afficher un calendrier avant d'exporter.");
                return;
            }

            if (typeof ExcelJS === "undefined") {
                alert("Erreur : ExcelJS n'est pas chargé dans index.html.");
                return;
            }

            // 1. Récupération des métadonnées sélectionnées
            const niveau = getNiveauCode() || "L1";
            const semestre = selectSemestre ? selectSemestre.value : "";
            const regime = selectRegime ? selectRegime.value : "";
            const sessionSelectionneeExport = sessionsDuFiltre().find(
                s => cleSession(s) === selectSession.value
            );
            const sessionLibelle = sessionSelectionneeExport
                ? (sessionSelectionneeExport.sessionLibelle || sessionSelectionneeExport.sessionCode)
                : "";
            const sessionCode = sessionSelectionneeExport
                ? sessionSelectionneeExport.sessionCode
                : "Session";
            const anneeUniv = sessionSelectionneeExport
                ? sessionSelectionneeExport.anneeUniversitaire
                : (document.getElementById("anneeAffichee")?.textContent?.trim() || "");

            // 2. Extraction des dates (ligne 1 du thead) et créneaux (ligne 2 du thead)
            const thDates = Array.from(tableauExcel.querySelectorAll("thead tr:first-child th")).slice(2);
            const thHeures = Array.from(tableauExcel.querySelectorAll("thead tr:nth-child(2) th"));

            let indexHeure = 0;
            const datesGroupes = thDates.map(th => {
                const span = Number(th.getAttribute("colspan")) || 1;
                const creneaux = thHeures.slice(indexHeure, indexHeure + span).map(h => h.textContent.trim());
                indexHeure += span;
                return { libelle: th.textContent.trim(), creneaux };
            });

            // 3. Extraction des lignes du tbody
            const lignesFilieres = Array.from(tableauExcel.querySelectorAll("tbody tr")).map(tr => {
                const tds = Array.from(tr.querySelectorAll("td, th"));
                return {
                    filiere: tds[0]?.textContent.trim() || "",
                    amphis: tds[1]?.textContent.trim() || "",
                    cellules: tds.slice(2).map(td => td.textContent.trim())
                };
            });

            if (lignesFilieres.length === 0 || datesGroupes.length === 0) {
                alert("Aucune donnée à exporter pour cette sélection.");
                return;
            }

            // 4. Création du classeur ExcelJS (Format officiel SSE-ENR-01)
            const workbook = new ExcelJS.Workbook();
            const sheet = workbook.addWorksheet("CALENDRIER " + niveau);

            const nbCreneauxTotal = datesGroupes.reduce((acc, g) => acc + g.creneaux.length, 0);
            const totalColonnes = 2 + nbCreneauxTotal;
            const colCartoucheDebut = Math.max(3, totalColonnes - 4); // Colonne J (10) sur 14 colonnes

            const bordureFine = {
                top: { style: "thin", color: { argb: "FF000000" } },
                left: { style: "thin", color: { argb: "FF000000" } },
                bottom: { style: "thin", color: { argb: "FF000000" } },
                right: { style: "thin", color: { argb: "FF000000" } }
            };

            // En-tête institutionnel à gauche (A1:I6)
            sheet.mergeCells(1, 1, 2, colCartoucheDebut - 1);
            const cellRep = sheet.getRow(1).getCell(1);
            cellRep.value = "RÉPUBLIQUE TUNISIENNE\nMinistère de l'Enseignement Supérieur et de la Recherche Scientifique";
            cellRep.font = { name: "Calibri", size: 10, bold: true };
            cellRep.alignment = { vertical: "middle", horizontal: "center", wrapText: true };

            sheet.mergeCells(3, 1, 4, colCartoucheDebut - 1);
            const cellUniv = sheet.getRow(3).getCell(1);
            cellUniv.value = "Université de Gafsa — Faculté des Sciences de Gafsa";
            cellUniv.font = { name: "Calibri", size: 11, bold: true };
            cellUniv.alignment = { vertical: "middle", horizontal: "center", wrapText: true };

            sheet.mergeCells(5, 1, 6, colCartoucheDebut - 1);
            const cellDoc = sheet.getRow(5).getCell(1);
            cellDoc.value = "ENREGISTREMENT — CALENDRIER DES EXAMENS";
            cellDoc.font = { name: "Calibri", size: 10, bold: true };
            cellDoc.alignment = { vertical: "middle", horizontal: "center", wrapText: true };

            // Cartouche officiel à droite (Lignes 1, 3, 5)
            [
                { ligne: 1, texte: "Code: SSE-ENR-01" },
                { ligne: 3, texte: "Version : A" },
                { ligne: 5, texte: "Date : 01/09/2024" }
            ].forEach(item => {
                const row = sheet.getRow(item.ligne);
                sheet.mergeCells(item.ligne, colCartoucheDebut, item.ligne, totalColonnes);
                const cell = row.getCell(colCartoucheDebut);
                cell.value = item.texte;
                cell.font = { name: "Calibri", size: 11, bold: true };
                cell.alignment = { vertical: "middle", horizontal: "left" };
            });

            // Encadrement de toute la zone d'en-tête officiel (Lignes 1 à 6)
            for (let r = 1; r <= 6; r++) {
                sheet.getRow(r).height = 20;
                for (let c = 1; c <= totalColonnes; c++) {
                    const cell = sheet.getRow(r).getCell(c);
                    cell.border = {
                        top: r === 1 ? { style: "thin", color: { argb: "FF000000" } } : undefined,
                        bottom: r === 6 ? { style: "thin", color: { argb: "FF000000" } } : undefined,
                        left: (c === 1 || c === colCartoucheDebut) ? { style: "thin", color: { argb: "FF000000" } } : undefined,
                        right: c === totalColonnes ? { style: "thin", color: { argb: "FF000000" } } : undefined
                    };
                }
            }

            // Titre officiel du calendrier (Ligne 10)
            const titreOfficiel = ("CALENDRIER " + niveau + " — " + sessionLibelle + " " + regime + " — " + anneeUniv).toUpperCase();
            sheet.mergeCells(10, 1, 10, totalColonnes);
            const cellTitre = sheet.getRow(10).getCell(1);
            cellTitre.value = titreOfficiel;
            cellTitre.font = { name: "Calibri", size: 14, bold: true };
            cellTitre.alignment = { vertical: "middle", horizontal: "center" };
            sheet.getRow(10).height = 28;

            // En-têtes du planning (Lignes 13 et 14)
            const rowDates = sheet.getRow(13);
            const rowHeures = sheet.getRow(14);
            rowDates.height = 24;
            rowHeures.height = 22;

            sheet.mergeCells(13, 1, 14, 1);
            rowDates.getCell(1).value = "FILIÈRE";

            sheet.mergeCells(13, 2, 14, 2);
            rowDates.getCell(2).value = "AMPHIS";

            let colIndex = 3;
            datesGroupes.forEach(groupe => {
                const nb = groupe.creneaux.length;
                if (nb > 1) {
                    sheet.mergeCells(13, colIndex, 13, colIndex + nb - 1);
                }
                rowDates.getCell(colIndex).value = groupe.libelle;

                groupe.creneaux.forEach((horaire, idx) => {
                    rowHeures.getCell(colIndex + idx).value = horaire;
                });

                colIndex += nb;
            });

            for (let r = 13; r <= 14; r++) {
                for (let c = 1; c <= totalColonnes; c++) {
                    const cell = sheet.getRow(r).getCell(c);
                    cell.font = { name: "Calibri", size: 10, bold: true };
                    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
                    cell.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: "FFF2F2F2" }
                    };
                    cell.border = bordureFine;
                }
            }

            // Lignes des filières (à partir de la ligne 15)
            lignesFilieres.forEach((ligne, idx) => {
                const row = sheet.getRow(15 + idx);
                row.height = 34;

                const cFiliere = row.getCell(1);
                cFiliere.value = ligne.filiere;
                cFiliere.font = { name: "Calibri", size: 10, bold: true };
                cFiliere.alignment = { vertical: "middle", horizontal: "left" };
                cFiliere.border = bordureFine;

                const cAmphis = row.getCell(2);
                cAmphis.value = ligne.amphis;
                cAmphis.font = { name: "Calibri", size: 10, bold: true };
                cAmphis.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
                cAmphis.border = bordureFine;

                for (let i = 0; i < nbCreneauxTotal; i++) {
                    const cell = row.getCell(3 + i);
                    cell.value = ligne.cellules[i] || "";
                    cell.font = { name: "Calibri", size: 9, bold: false };
                    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
                    cell.border = bordureFine;
                }
            });

            // Largeurs de colonnes et mise en page impression A4 Paysage
sheet.getColumn(1).width = 16;
sheet.getColumn(2).width = 18;
for (let c = 3; c <= totalColonnes; c++) {
sheet.getColumn(c).width = 18;
}
sheet.pageSetup = {
orientation: "landscape",
paperSize: 9,
fitToPage: true,
fitToWidth: 1,
fitToHeight: 1
};
// Téléchargement du fichier .xlsx
const buffer = await workbook.xlsx.writeBuffer();
const blob = new Blob([buffer], {
type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
});
const url = URL.createObjectURL(blob);
const lien = document.createElement("a");
lien.href = url;
lien.download = ("Calendrier_" + niveau + "" + semestre + "" + regime + "" + sessionCode + "" + anneeUniv + ".xlsx")
.replace(/[^a-zA-Z0-9.-]+/g, "");
document.body.appendChild(lien);
lien.click();
document.body.removeChild(lien);
URL.revokeObjectURL(url);
console.log("✓ Calendrier officiel exporté en Excel :", lien.download);
});
}

// =====================================================
// IMPRESSION / PDF DU CALENDRIER
// =====================================================
function preparerImpressionCalendrier() {
    const section = document.getElementById("calendriers");
    const tableauImpression = document.getElementById("tableauCalendrier");

    if (!section || !tableauImpression) {
        console.error("❌ Section ou tableau du calendrier introuvable.");
        return false;
    }

    // S'assurer que la section est visible pour le moteur d'impression
    section.classList.add("active");
    section.style.display = "block";

    // Ajuster la taille du texte selon le nombre de colonnes (meilleur rendu A3)
    const nbColonnes = tableauImpression.querySelectorAll("thead tr:last-child th").length
        + 2; // + FILIÈRE + AMPHIS si la 2e ligne n'inclut pas les rowSpan
    let taille = "9pt";
    if (nbColonnes > 28) taille = "7.5pt";
    else if (nbColonnes > 22) taille = "8pt";
    else if (nbColonnes > 16) taille = "8.5pt";

    document.documentElement.style.setProperty(
        "--taille-impression-calendrier",
        taille
    );

    console.log("🖨️ Impression/PDF — colonnes ≈", nbColonnes, "| police matières:", taille);
    return true;
}

function lancerImpressionCalendrier() {
    if (!preparerImpressionCalendrier()) return;

    // Laisser le navigateur appliquer les styles print
    requestAnimationFrame(function () {
        window.print();
    });
}

const btnImprimerCalendrier = document.getElementById("btnImprimerCalendrier");
if (btnImprimerCalendrier) {
    btnImprimerCalendrier.addEventListener("click", function () {
        console.log("🖨️ Impression du calendrier...");
        lancerImpressionCalendrier();
    });
}

const btnExporterPDFCalendrier = document.getElementById("btnExporterPDFCalendrier");
if (btnExporterPDFCalendrier) {
    btnExporterPDFCalendrier.addEventListener("click", function () {
        console.log("📄 Export PDF du calendrier (via impression navigateur)...");
        lancerImpressionCalendrier();
    });
}

   
    // =====================================================
    // EXPOSITION POUR LES AUTRES FICHIERS
    // =====================================================
    window.construireCalendrier =
        construireCalendrier;
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiserCalendriersPublics, { once: true });
} else {
    initialiserCalendriersPublics();
}
