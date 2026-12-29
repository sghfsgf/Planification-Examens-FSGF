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
            return null;
        }

        calendriers.sort((a, b) => {
            const dateA = a.modifieLe?.toMillis ? a.modifieLe.toMillis() : 0;
            const dateB = b.modifieLe?.toMillis ? b.modifieLe.toMillis() : 0;
            return dateB - dateA;
        });

        return calendriers[0];
    } catch (erreur) {
        console.error("❌ Erreur lecture Firestore :", erreur);
        throw erreur;
    }
}

function initialiserCalendriersPublics() {
    const tableau = document.getElementById("tableauCalendrier");
    const niveauCalendrier = document.getElementById("niveauCalendrier");
    const selectSemestre = document.getElementById("selectSemestre");
    const selectRegime = document.getElementById("selectRegime");
    const selectSession = document.getElementById("selectSession");
    const selectAnnee = document.getElementById("anneeUniversitaire");
    const selectNiveau = document.getElementById("selectNiveau");
    if (!tableau || !selectSemestre || !selectRegime || !selectSession) return;

    let sessionsFirestore = [];
    let sessionsPretes = false;
    let erreurSessions = false;
    let numeroRendu = 0;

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

       function formaterDateSession(valeur) {
        if (!valeur) return "";

        // 1. Cas d'un Timestamp Firestore
        if (typeof valeur.toDate === "function") {
            return valeur.toDate().toLocaleDateString("fr-FR");
        }

        // 2. Cas d'un numéro de série Excel (ex: 46391 -> 04/01/2027)
        const numeroExcel = Number(valeur);
        if (!Number.isNaN(numeroExcel) && numeroExcel > 20000) {
            const dateUTC = new Date(Math.round((numeroExcel - 25569) * 86400 * 1000));
            const jour = String(dateUTC.getUTCDate()).padStart(2, "0");
            const mois = String(dateUTC.getUTCMonth() + 1).padStart(2, "0");
            const annee = dateUTC.getUTCFullYear();
            return `${jour}/${mois}/${annee}`;
        }

        // 3. Cas d'une chaîne ISO (ex: "2027-01-04")
        if (typeof valeur === "string" && /^\d{4}-\d{2}-\d{2}/.test(valeur)) {
            const [annee, mois, jour] = valeur.substring(0, 10).split("-");
            return `${jour}/${mois}/${annee}`;
        }

        return String(valeur);
    }
    function afficherSessionsAccueilFirestore(listeSessions) {
        const corpsTableau = document.getElementById("corpsTableauSessions");
        if (!corpsTableau) return;

        corpsTableau.innerHTML = "";

        if (!Array.isArray(listeSessions) || listeSessions.length === 0) {
            corpsTableau.innerHTML = `
                <tr>
                    <td colspan="7">Aucune session programmée pour le moment.</td>
                </tr>
            `;
            return;
        }

        const sessionsTriees = [...listeSessions].sort((a, b) => {
            return (b.anneeUniversitaire || "").localeCompare(a.anneeUniversitaire || "") ||
                   (a.semestreCode || "").localeCompare(b.semestreCode || "") ||
                   (a.regimeCode || "").localeCompare(b.regimeCode || "");
        });

        sessionsTriees.forEach(session => {
            const ligne = document.createElement("tr");
            const dateDebut = session.dateDebutAffichage || formaterDateSession(session.dateDebut);
            const dateFin = session.dateFinAffichage || formaterDateSession(session.dateFin);

            ligne.innerHTML = `
                <td>${session.anneeUniversitaire || ""}</td>
                <td>${session.semestreCode || ""}</td>
                <td>${session.regimeCode || ""}</td>
                <td>${session.sessionCode || ""}</td>
                <td>${session.sessionLibelle || ""}</td>
                <td>${dateDebut}</td>
                <td>${dateFin}</td>
            `;
            corpsTableau.appendChild(ligne);
        });
    }

    selectSession.disabled = true;
    afficherMessage("Chargement des sessions depuis Firestore…");

    onSnapshot(collection(db, "sessions"), snapshot => {
        sessionsFirestore = snapshot.docs.map(doc => doc.data()).filter(session =>
            ["anneeUniversitaire", "semestreCode", "regimeCode", "sessionCode"]
                .every(champ => typeof session[champ] === "string" && session[champ].trim() !== ""));
        sessionsPretes = true;
        erreurSessions = false;

        afficherSessionsAccueilFirestore(sessionsFirestore);
        mettreAJourRegimes();
    }, erreur => {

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
        ++numeroRendu;
        selectRegime.disabled = true;
        selectSession.disabled = true;
        selectRegime.innerHTML = '<option value="">Erreur de chargement</option>';
        selectSession.innerHTML = '<option value="">Erreur de chargement</option>';
        afficherMessage("Impossible de lire les sessions Firestore. Vérifiez la connexion et les autorisations.");
    });

    function getNiveauCode() {
        if (!niveauCalendrier) return "";
        if (selectNiveau) return selectNiveau.value;
        return niveauCalendrier.textContent.trim().split("—")[0].trim();
    }

    async function construireCalendrier() {
        if (!tableau) return;

        const rendu = ++numeroRendu;
        if (!sessionsPretes) {
            afficherMessage(erreurSessions
                ? "Impossible de lire les sessions Firestore. Vérifiez la connexion et les autorisations."
                : "Chargement des sessions depuis Firestore…");
            return;
        }

        const thead = document.createElement("thead");
        const tbody = document.createElement("tbody");

        const niveau = getNiveauCode();
        const semestre = selectSemestre ? selectSemestre.value : "";
        const regime = selectRegime ? selectRegime.value : "";
        const sessionSelectionnee = sessionsDuFiltre().find(
            session => cleSession(session) === selectSession.value);
        const sessionCode = sessionSelectionnee?.sessionCode || "";
        const intituleSession = sessionSelectionnee ? sessionSelectionnee.sessionLibelle || "" : "";
        const anneeUniversitaire = sessionSelectionnee ? sessionSelectionnee.anneeUniversitaire || "" : "";

        if (niveauCalendrier) {
            niveauCalendrier.textContent =
                niveau +
                (intituleSession ? " — " + intituleSession : "") +
                (anneeUniversitaire ? " — " + anneeUniversitaire : "");
        }

        // ✅ Mise à jour dynamique de l'en-tête officiel (Impression / PDF)
        const titreEnteteOfficiel = document.getElementById("titreEnteteOfficiel");
        if (titreEnteteOfficiel) {
            titreEnteteOfficiel.textContent = (
                "CALENDRIER " + niveau +
                (intituleSession ? " — " + intituleSession : "") +
                (anneeUniversitaire ? " — " + anneeUniversitaire : "")
            ).toUpperCase();
        }
        if (!niveau || !semestre || !regime || !sessionCode || !anneeUniversitaire) {
            afficherMessage("Aucune session disponible pour ces filtres, ou sélection incomplète.");
            return;
        }

        afficherMessage("Chargement du calendrier publié…");

        let calendrierFirestore;
        try {
            calendrierFirestore = await chargerCalendrierFirestore(
                anneeUniversitaire, niveau, semestre, regime, sessionCode);
            window._dernierCalendrierFirestore = calendrierFirestore;
        } catch (erreur) {
            if (rendu !== numeroRendu) return;
            afficherMessage("Impossible de lire le calendrier Firestore. Vérifiez la connexion, les autorisations et les index.");
            return;
        }
        if (rendu !== numeroRendu) return;
        tableau.innerHTML = "";
        tableau.appendChild(thead);
        tableau.appendChild(tbody);

        if (!calendrierFirestore) {
            const ligne = document.createElement("tr");
            const cellule = document.createElement("td");
            cellule.colSpan = 2;
            cellule.textContent = "Aucun calendrier publié pour cette sélection.";
            ligne.appendChild(cellule);
            tbody.appendChild(ligne);
            return;
        }

        const planning = calendrierFirestore.planning;
        if (!planning || !Array.isArray(planning.filieres)) {
            afficherMessage("Le calendrier publié contient un planning inexploitable.");
            return;
        }

          function cleDateISO(valeur, fallbackAffichage) {
            const d = normaliserDatePublic(fallbackAffichage || valeur);
            if (!d) return String(fallbackAffichage || "");
            return (
                d.getFullYear() + "-" +
                String(d.getMonth() + 1).padStart(2, "0") + "-" +
                String(d.getDate()).padStart(2, "0")
            );
        }

        const colonnesMap = new Map();

        planning.filieres.forEach(function (filiere) {
            const cellules = Array.isArray(filiere.cellules) ? filiere.cellules : [];
            cellules.forEach(function (cellule) {
                const creneauOrdre = Number(cellule.creneauOrdre);
                const dateCle = cleDateISO(cellule.date, cellule.dateAffichage);
                const cle = dateCle + "_" + creneauOrdre;

                if (!colonnesMap.has(cle)) {
                    colonnesMap.set(cle, {
                        cle: cle,
                        dateCle: dateCle,
                        date: cellule.date,
                        dateAffichage: cellule.dateAffichage || dateCle,
                        creneauOrdre: creneauOrdre,
                        heureDebutAffichage: cellule.heureDebutAffichage || "",
                        heureFinAffichage: cellule.heureFinAffichage || ""
                    });
                }
            });
        });

        const colonnes = Array.from(colonnesMap.values());

        colonnes.sort(function (a, b) {
            const dateA = normaliserDatePublic(a.dateAffichage || a.date);
            const dateB = normaliserDatePublic(b.dateAffichage || b.date);
            if (dateA && dateB) {
                const differenceDate = dateA.getTime() - dateB.getTime();
                if (differenceDate !== 0) return differenceDate;
            }
            return a.creneauOrdre - b.creneauOrdre;
        });

        const ligneDates = document.createElement("tr");
        const thFiliere = document.createElement("th");
        thFiliere.textContent = "FILIÈRE";
        thFiliere.rowSpan = 2;
        ligneDates.appendChild(thFiliere);

        const thAmphis = document.createElement("th");
        thAmphis.textContent = "AMPHIS";
        thAmphis.rowSpan = 2;
        ligneDates.appendChild(thAmphis);

        let indexColonne = 0;
        while (indexColonne < colonnes.length) {
            const colonne = colonnes[indexColonne];
            const dateCle = colonne.dateCle;
            let nombreCreneaux = 1;
            let j = indexColonne + 1;
            while (j < colonnes.length && colonnes[j].dateCle === dateCle) {
                nombreCreneaux++;
                j++;
            }
            const thDate = document.createElement("th");
            thDate.textContent = formaterDateDepuisObjet(colonne.dateAffichage || colonne.date || dateCle);
            thDate.colSpan = nombreCreneaux;
            ligneDates.appendChild(thDate);
            indexColonne = j;
        }
        thead.appendChild(ligneDates);

        const ligneCreneaux = document.createElement("tr");
        colonnes.forEach(function (colonne) {
            const th = document.createElement("th");
            const heureDebut = colonne.heureDebutAffichage;
            const heureFin = colonne.heureFinAffichage;
            th.textContent = (heureDebut || heureFin)
                ? heureDebut + "–" + heureFin
                : "Créneau " + colonne.creneauOrdre;
            ligneCreneaux.appendChild(th);
        });
        thead.appendChild(ligneCreneaux);

        planning.filieres.forEach(function (filiere) {
            const ligne = document.createElement("tr");
            const celluleFiliere = document.createElement("td");
            celluleFiliere.textContent = filiere.filiereCode || "";
            ligne.appendChild(celluleFiliere);

            const celluleAmphis = document.createElement("td");
            celluleAmphis.textContent = Array.isArray(filiere.amphis)
                ? filiere.amphis.join(", ")
                : (filiere.amphis || "");
            ligne.appendChild(celluleAmphis);

            const cellules = Array.isArray(filiere.cellules) ? filiere.cellules : [];
            colonnes.forEach(function (colonne) {
                const celluleHTML = document.createElement("td");
                const celluleFirestore = cellules.find(function (cellule) {
                    return (
                        Number(cellule.creneauOrdre) === colonne.creneauOrdre &&
                        cleDateISO(cellule.date, cellule.dateAffichage) === colonne.dateCle
                    );
                });

                if (celluleFirestore && celluleFirestore.matiereLibelle) {
                    celluleHTML.textContent = celluleFirestore.matiereLibelle;
                    celluleHTML.className = "cellule-examen";
                } else {
                    celluleHTML.textContent = "";
                }
                ligne.appendChild(celluleHTML);
            });
            tbody.appendChild(ligne);
        });

        console.log("✅ Calendrier publié affiché depuis Firestore.");
    }

function normaliserDatePublic(valeur) {
    if (!valeur) return null;
    if (valeur instanceof Date) return isNaN(valeur.getTime()) ? null : valeur;
    if (typeof valeur === "object" && typeof valeur.toDate === "function") {
        const d = valeur.toDate();
        return isNaN(d.getTime()) ? null : d;
    }
    if (typeof valeur === "object" && Number.isInteger(valeur.seconds)) {
        const d = new Date(valeur.seconds * 1000);
        return isNaN(d.getTime()) ? null : d;
    }
    if (typeof valeur === "string") {
        const str = valeur.trim();
        const matchFR = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (matchFR) {
            return new Date(Number(matchFR[3]), Number(matchFR[2]) - 1, Number(matchFR[1]));
        }
        const matchISO = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (matchISO) {
            return new Date(Number(matchISO[1]), Number(matchISO[2]) - 1, Number(matchISO[3]));
        }
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    }
    return null;
}

function formaterDateDepuisObjet(valeur) {
    const date = normaliserDatePublic(valeur);
    if (!date) return String(valeur || "");

    const texte = date.toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });
    return texte.charAt(0).toUpperCase() + texte.slice(1);
}
    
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
if (selectSemestre) selectSemestre.addEventListener("change", mettreAJourSessions);
if (selectRegime) selectRegime.addEventListener("change", mettreAJourSessions);
if (selectSession) selectSession.addEventListener("change", construireCalendrier);
if (selectAnnee) selectAnnee.addEventListener("change", mettreAJourRegimes);
if (selectNiveau) selectNiveau.addEventListener("change", construireCalendrier);
// =====================================================
// EXPORT EXCEL OFFICIEL DU CALENDRIER (SSE-ENR-01)
// Utilise xlsx-js-style déjà présent dans index.html
// =====================================================
const btnExportExcel = document.getElementById("btnExportExcel");
if (btnExportExcel) {
btnExportExcel.addEventListener("click", function () {
const tableauExcel = document.getElementById("tableauCalendrier");
if (!tableauExcel || !tableauExcel.tHead || !tableauExcel.tBodies.length) {
alert("Veuillez d'abord afficher un calendrier avant d'exporter.");
return;
}
if (typeof XLSX === "undefined") {
alert("Erreur : bibliothèque XLSX introuvable.");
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
// 2. Extraction des dates et créneaux depuis le tableau affiché
const thDates = Array.from(tableauExcel.querySelectorAll("thead tr:first-child th")).slice(2);
const thHeures = Array.from(tableauExcel.querySelectorAll("thead tr:nth-child(2) th"));
let indexHeure = 0;
const datesGroupes = thDates.map(th => {
const span = Number(th.getAttribute("colspan")) || 1;
const creneaux = thHeures.slice(indexHeure, indexHeure + span).map(h => h.textContent.trim());
indexHeure += span;
return { libelle: th.textContent.trim(), creneaux };
});
// 3. Extraction des lignes des filières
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
const nbCreneauxTotal = datesGroupes.reduce((acc, g) => acc + g.creneaux.length, 0);
const totalColonnes = 2 + nbCreneauxTotal;
const colCartoucheDebut = Math.max(2, totalColonnes - 5); // Colonne J (index 9) sur 14 colonnes
            // 4. Construction de la matrice complète (lignes 0 à 14 + filières)
            const totalLignes = 14 + lignesFilieres.length;
            const matrice = Array.from({ length: totalLignes }, () => Array(totalColonnes).fill(""));

            // Cartouche officiel droite uniquement (SSE-ENR-01), gauche libre pour logo/en-tête
            matrice[0][colCartoucheDebut] = "Code: SSE-ENR-01";
            matrice[2][colCartoucheDebut] = "Version : A";
            matrice[4][colCartoucheDebut] = "Date : 01/09/2024";

            // Titre officiel sans répétition du régime (Ligne 10 Excel)
            matrice[9][0] = ("CALENDRIER " + niveau + " — " + sessionLibelle + " — " + anneeUniv).toUpperCase();

            // En-têtes tableau (Lignes 13 et 14 Excel)
            matrice[12][0] = "FILIÈRE";
            matrice[12][1] = "AMPHIS";

            const fusions = [
                // Fusions cartouche droite
                { s: { r: 0, c: colCartoucheDebut }, e: { r: 0, c: totalColonnes - 1 } },
                { s: { r: 2, c: colCartoucheDebut }, e: { r: 2, c: totalColonnes - 1 } },
                { s: { r: 4, c: colCartoucheDebut }, e: { r: 4, c: totalColonnes - 1 } },
                // Fusion titre calendrier
                { s: { r: 9, c: 0 }, e: { r: 9, c: totalColonnes - 1 } },
                // Fusions verticales FILIÈRE et AMPHIS
                { s: { r: 12, c: 0 }, e: { r: 13, c: 0 } },
                { s: { r: 12, c: 1 }, e: { r: 13, c: 1 } }
            ];

            let cIdx = 2;
            datesGroupes.forEach(groupe => {
                const nb = groupe.creneaux.length;
                matrice[12][cIdx] = groupe.libelle;
                if (nb > 1) {
                    fusions.push({ s: { r: 12, c: cIdx }, e: { r: 12, c: cIdx + nb - 1 } });
                }
                groupe.creneaux.forEach((horaire, idx) => {
                    matrice[13][cIdx + idx] = horaire;
                });
                cIdx += nb;
            });

            // Données des filières en MAJUSCULES (à partir de la ligne 15 Excel)
            lignesFilieres.forEach((ligne, idx) => {
                const r = 14 + idx;
                matrice[r][0] = ligne.filiere.toUpperCase();
                matrice[r][1] = ligne.amphis.toUpperCase();
                for (let i = 0; i < nbCreneauxTotal; i++) {
                    matrice[r][2 + i] = (ligne.cellules[i] || "").toUpperCase();
                }
            });

            const feuille = XLSX.utils.aoa_to_sheet(matrice);
            feuille["!merges"] = fusions;

            // 5. Application des styles personnalisés (Polices, Couleurs RGB, Bordures grasses)
            const traitFin = { style: "thin", color: { rgb: "000000" } };
            const traitGras = { style: "medium", color: { rgb: "000000" } };

            // Repérer les colonnes qui marquent la fin d'une journée (pour la bordure grasse entre dates)
            const colsFinJournee = new Set([1]);
            let curseurCol = 1;
            datesGroupes.forEach(groupe => {
                curseurCol += groupe.creneaux.length;
                colsFinJournee.add(curseurCol);
            });

            // Zone en-tête officiel SSE-ENR-01 (r = 0..5)
            for (let r = 0; r <= 5; r++) {
                for (let c = 0; c < totalColonnes; c++) {
                    const ref = XLSX.utils.encode_cell({ r, c });
                    if (!feuille[ref]) feuille[ref] = { t: "s", v: "" };
                    feuille[ref].s = {
                        font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "000000" } },
                        alignment: {
                            horizontal: c >= colCartoucheDebut ? "left" : "center",
                            vertical: "middle",
                            wrapText: true
                        },
                        border: {
                            top: r === 0 ? traitFin : undefined,
                            bottom: r === 5 ? traitFin : undefined,
                            left: (c === 0 || c === colCartoucheDebut) ? traitFin : undefined,
                            right: c === totalColonnes - 1 ? traitFin : undefined
                        }
                    };
                }
            }

            // Style du Titre principal (r = 9) : Times New Roman 16 + Gras
            for (let c = 0; c < totalColonnes; c++) {
                const ref = XLSX.utils.encode_cell({ r: 9, c });
                if (!feuille[ref]) feuille[ref] = { t: "s", v: "" };
                feuille[ref].s = {
                    font: { name: "Times New Roman", sz: 16, bold: true, color: { rgb: "000000" } },
                    alignment: { horizontal: "center", vertical: "middle" }
                };
            }

            // Style du tableau principal (r = 12 jusqu'à la fin)
            for (let r = 12; r < totalLignes; r++) {
                for (let c = 0; c < totalColonnes; c++) {
                    const ref = XLSX.utils.encode_cell({ r, c });
                    if (!feuille[ref]) feuille[ref] = { t: "s", v: "" };

                    const valeur = String(feuille[ref].v || "").trim();
                    const estEntete = r <= 13;
                    const estColFiliereOuAmphi = c <= 1;
                    const estEnteteDateOuCreneau = estEntete && c >= 2;
                    const estMatierePleine = !estEntete && c >= 2 && valeur !== "";

                    let police = { name: "Calibri Light", sz: 12, bold: true, color: { rgb: "000000" } };
                    if (estColFiliereOuAmphi) {
                        police = { name: "Algerian", sz: 12, bold: true, color: { rgb: "000000" } };
                    } else if (estEnteteDateOuCreneau) {
                        police = { name: "Arial", sz: 9, bold: true, color: { rgb: "000000" } };
                    }

                    let couleurFond = "FFFFFF";
                    if (estColFiliereOuAmphi || estEnteteDateOuCreneau) {
                        couleurFond = "FCE4D6"; // RGB(252, 228, 214)
                    } else if (estMatierePleine) {
                        couleurFond = "99CCFF"; // RGB(153, 204, 255)
                    }

                    const bordures = {
                        top: (r === 12 || r === 14) ? traitGras : traitFin,
                        bottom: r === totalLignes - 1 ? traitGras : traitFin,
                        left: c === 0 ? traitGras : (colsFinJournee.has(c - 1) ? traitGras : traitFin),
                        right: (c === totalColonnes - 1 || colsFinJournee.has(c)) ? traitGras : traitFin
                    };

                    feuille[ref].s = {
                        font: police,
                        alignment: {
                            horizontal: (!estEntete && c === 0) ? "left" : "center",
                            vertical: "middle",
                            wrapText: !estMatierePleine,
                            textRotation: estMatierePleine ? 90 : 0
                        },
                        fill: {
                            patternType: "solid",
                            fgColor: { rgb: couleurFond }
                        },
                        border: bordures
                    };
                }
            }

            // Largeurs de colonnes et hauteurs de lignes
           // Largeurs de colonnes (créneaux plus étroits pour le texte vertical à 90°)
            feuille["!cols"] = [
                { wch: 18 },
                { wch: 22 },
                ...Array.from({ length: nbCreneauxTotal }, () => ({ wch: 8 }))
            ];

             // Hauteurs de lignes (plus hautes pour accueillir les libellés verticaux)
            feuille["!rows"] = [];
            feuille["!rows"][9] = { hpt: 32 };
            feuille["!rows"][12] = { hpt: 26 };
            feuille["!rows"][13] = { hpt: 24 };
            for (let r = 14; r < totalLignes; r++) {
                feuille["!rows"][r] = { hpt: 110 };
            }

            feuille["!pageSetup"] = {
                paperSize: 9,
                orientation: "landscape",
                fitToWidth: 1,
                fitToHeight: 1
            };
            feuille["!fitToPage"] = true;

            const workbook = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(workbook, feuille, "CALENDRIER " + niveau);

            const nomFichier = ("Calendrier_" + niveau + "_" + semestre + "_" + regime + "_" + sessionCode + "_" + anneeUniv + ".xlsx")
                .replace(/[^a-zA-Z0-9._-]+/g, "_");

            XLSX.writeFile(workbook, nomFichier);
            console.log("✓ Calendrier officiel exporté en Excel :", nomFichier);
        });
    }

// =====================================================
// IMPRESSION / PDF DU CALENDRIER
// =====================================================
function preparerImpressionCalendrier() {
const section = document.getElementById("calendriers");
const tableauImpression = document.getElementById("tableauCalendrier");
if (!section || !tableauImpression) return false;
section.classList.add("active");
section.style.display = "block";
const nbColonnes = tableauImpression.querySelectorAll("thead tr:last-child th").length + 2;
let taille = "9pt";
if (nbColonnes > 28) taille = "7.5pt";
else if (nbColonnes > 22) taille = "8pt";
else if (nbColonnes > 16) taille = "8.5pt";
document.documentElement.style.setProperty("--taille-impression-calendrier", taille);
return true;
}
function lancerImpressionCalendrier() {
if (!preparerImpressionCalendrier()) return;
requestAnimationFrame(function () {
window.print();
});
}
const btnImprimerCalendrier = document.getElementById("btnImprimerCalendrier");
if (btnImprimerCalendrier) {
btnImprimerCalendrier.addEventListener("click", lancerImpressionCalendrier);
}
const btnExporterPDFCalendrier = document.getElementById("btnExporterPDFCalendrier");
if (btnExporterPDFCalendrier) {
btnExporterPDFCalendrier.addEventListener("click", lancerImpressionCalendrier);
}
window.construireCalendrier = construireCalendrier;

// =====================================================
// BASCULE INSTANTANÉE "FORMAT TABLE" (CARTES PAR FILIÈRE)
// =====================================================
function formaterLocauxInstantane(filiereObj, amphisTexteFallback) {
    let locaux = [];

    // 1. Priorité aux effectifs déjà présents dans le calendrier publié (repartitionLocaux)
    if (filiereObj && Array.isArray(filiereObj.repartitionLocaux) && filiereObj.repartitionLocaux.length > 0) {
        locaux = filiereObj.repartitionLocaux.map(r => ({
            nom: String(r.codeLocal || "").trim(),
            effectif: r.effectif ?? ""
        }));
    } 
    // 2. Sinon liste simple des amphis du calendrier publié
    else if (filiereObj && Array.isArray(filiereObj.amphis) && filiereObj.amphis.length > 0) {
        locaux = filiereObj.amphis.map(a => ({
            nom: typeof a === "object" ? String(a.code || a.nom || "").trim() : String(a).trim(),
            effectif: typeof a === "object" ? (a.effectif ?? "") : ""
        }));
    } 
    // 3. Secours depuis le texte déjà affiché dans le tableau HTML
    else if (amphisTexteFallback) {
        locaux = amphisTexteFallback.split(",").map(c => ({ nom: c.trim(), effectif: "" })).filter(x => x.nom);
    }

    if (locaux.length === 0) return "";

    const amphis = locaux.filter(l => l.nom.toUpperCase().startsWith("A"));
    const salles = locaux.filter(l => !l.nom.toUpperCase().startsWith("A"));
    const parties = [];

    if (amphis.length > 0) {
        const labelA = amphis.length > 1 ? "Amphis :" : "Amphi :";
        const badgesA = amphis.map(a => {
            const effTxt = (a.effectif !== "" && a.effectif != null) ? ` (${a.effectif})` : "";
            return `<span style="background:#ffffff;border:1px solid #cbd5e1;padding:2px 9px;border-radius:12px;font-size:0.86em;font-weight:600;">${a.nom}${effTxt}</span>`;
        }).join(" ");
        parties.push(`<strong>${labelA}</strong> ${badgesA}`);
    }

    if (salles.length > 0) {
        const labelS = salles.length > 1 ? "Salles :" : "Salle :";
        const badgesS = salles.map(s => {
            const effTxt = (s.effectif !== "" && s.effectif != null) ? ` (${s.effectif})` : "";
            return `<span style="background:#ffffff;border:1px solid #cbd5e1;padding:2px 9px;border-radius:12px;font-size:0.86em;font-weight:600;">${s.nom}${effTxt}</span>`;
        }).join(" ");
        parties.push(`<strong>${labelS}</strong> ${badgesS}`);
    }

    return parties.join(" &nbsp;|&nbsp; ");
}

function construireVueCartesInstantane() {
    const tableau = document.getElementById("tableauCalendrier");
    let conteneurCartes = document.getElementById("vueCartesCalendrier");
    const conteneurTableau = document.querySelector(".tableau-conteneur");

    if (!tableau || !conteneurTableau) return;

    if (!conteneurCartes) {
        conteneurCartes = document.createElement("div");
        conteneurCartes.id = "vueCartesCalendrier";
        conteneurCartes.style.display = "none";
        conteneurTableau.parentNode.insertBefore(conteneurCartes, conteneurTableau.nextSibling);
    }

    const thDates = Array.from(tableau.querySelectorAll("thead tr:first-child th")).slice(2);
    const thHeures = Array.from(tableau.querySelectorAll("thead tr:nth-child(2) th"));
    const colonnesMeta = [];
    let idxH = 0;

    thDates.forEach(th => {
        const span = Number(th.getAttribute("colspan")) || 1;
        for (let i = 0; i < span; i++) {
            colonnesMeta.push({
                date: th.textContent.trim(),
                creneau: thHeures[idxH + i]?.textContent.trim() || ""
            });
        }
        idxH += span;
    });

    const filieresFirestore = window._dernierCalendrierFirestore?.planning?.filieres || [];
    const lignesTableau = Array.from(tableau.querySelectorAll("tbody tr"));
    conteneurCartes.innerHTML = "";

    lignesTableau.forEach((tr, indexLigne) => {
        const tds = Array.from(tr.querySelectorAll("td"));
        if (tds.length < 2) return;

        const filiereCode = tds[0].textContent.trim();
        const amphisTexte = tds[1].textContent.trim();
        const cellules = tds.slice(2);

        const filiereObj = filieresFirestore.find(f => (f.filiereCode || "").trim() === filiereCode) || filieresFirestore[indexLigne];
        const locauxHtml = formaterLocauxInstantane(filiereObj, amphisTexte);

        const epreuves = [];
        cellules.forEach((td, idx) => {
            const matiere = td.textContent.trim();
            if (matiere !== "" && colonnesMeta[idx]) {
                epreuves.push({
                    date: colonnesMeta[idx].date,
                    creneau: colonnesMeta[idx].creneau,
                    matiere
                });
            }
        });

        const carte = document.createElement("div");
        carte.style.cssText = "border:1px solid #cbd5e1;border-radius:8px;margin-bottom:16px;overflow:hidden;background:#ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.05);";

        const lignesHtml = epreuves.length > 0
            ? epreuves.map(ep => `
                <tr>
                    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;">${ep.date}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;white-space:nowrap;font-weight:600;color:#1e3a8a;">${ep.creneau}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;">${ep.matiere}</td>
                    <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;width:18%;"></td>
                </tr>
            `).join("")
            : `<tr><td colspan="4" style="padding:8px 12px;color:#64748b;">Aucune épreuve programmée</td></tr>`;

        carte.innerHTML = `
            <div style="background:#fce4d6;padding:10px 14px;border-bottom:1px solid #cbd5e1;display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
                <span style="background:#1e3a8a;color:#ffffff;font-weight:700;padding:4px 11px;border-radius:6px;">${filiereCode}</span>
                ${locauxHtml ? `<span style="color:#64748b;">|</span> <div>${locauxHtml}</div>` : ""}
            </div>
            <table style="width:100%;border-collapse:collapse;text-align:left;">
                <thead>
                    <tr style="background:#f8fafc;border-bottom:1px solid #cbd5e1;">
                        <th style="padding:8px 12px;">Date</th>
                        <th style="padding:8px 12px;">Créneau</th>
                        <th style="padding:8px 12px;">Matière</th>
                        <th style="padding:8px 12px;">Observation</th>
                    </tr>
                </thead>
                <tbody>${lignesHtml}</tbody>
            </table>
        `;
        conteneurCartes.appendChild(carte);
    });
}

document.addEventListener("click", function (e) {
    const btn = e.target.closest("#btnFormatTable");
    if (!btn) return;

    const conteneurTableau = document.querySelector(".tableau-conteneur");
    if (!conteneurTableau) return;

    let conteneurCartes = document.getElementById("vueCartesCalendrier");
    if (!conteneurCartes) {
        conteneurCartes = document.createElement("div");
        conteneurCartes.id = "vueCartesCalendrier";
        conteneurCartes.style.display = "none";
        conteneurTableau.parentNode.insertBefore(conteneurCartes, conteneurTableau.nextSibling);
    }

    const estModeCartes = conteneurCartes.style.display === "block";

    if (estModeCartes) {
        conteneurCartes.style.display = "none";
        conteneurTableau.style.display = "block";
        btn.textContent = "Format Table";
    } else {
        construireVueCartesInstantane();
        conteneurTableau.style.display = "none";
        conteneurCartes.style.display = "block";
        btn.textContent = "Format Grille";
    }
});

}

if (document.readyState === "loading") {
document.addEventListener("DOMContentLoaded", initialiserCalendriersPublics, { once: true });
} else {
initialiserCalendriersPublics();
}

