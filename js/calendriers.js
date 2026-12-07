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

        const colonnesMap = new Map();

        planning.filieres.forEach(function (filiere) {
            const cellules = Array.isArray(filiere.cellules) ? filiere.cellules : [];
            cellules.forEach(function (cellule) {
                const creneauOrdre = Number(cellule.creneauOrdre);
                let dateCle = "";

                if (cellule.date && typeof cellule.date.toDate === "function") {
                    dateCle = cellule.date.toDate().toISOString().substring(0, 10);
                } else if (cellule.dateAffichage) {
                    dateCle = cellule.dateAffichage;
                }

                const cle = dateCle + "_" + creneauOrdre;

                if (!colonnesMap.has(cle)) {
                    colonnesMap.set(cle, {
                        cle: cle,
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
const dateA = a.date
? (typeof a.date.toDate === "function" ? a.date.toDate() : new Date(a.date))
: null;
const dateB = b.date
? (typeof b.date.toDate === "function" ? b.date.toDate() : new Date(b.date))
: null;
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
const dateCle = colonne.date && typeof colonne.date.toDate === "function"
? colonne.date.toDate().toISOString().substring(0, 10)
: colonne.dateAffichage;
let nombreCreneaux = 1;
let j = indexColonne + 1;
while (j < colonnes.length) {
const autre = colonnes[j];
const autreDateCle = autre.date && typeof autre.date.toDate === "function"
? autre.date.toDate().toISOString().substring(0, 10)
: autre.dateAffichage;
if (autreDateCle !== dateCle) break;
nombreCreneaux++;
j++;
}
const thDate = document.createElement("th");
if (colonne.date && typeof colonne.date.toDate === "function") {
thDate.textContent = formaterDateDepuisObjet(colonne.date.toDate());
} else {
thDate.textContent = colonne.dateAffichage || dateCle;
}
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
const dateCellule = cellule.date
? (typeof cellule.date.toDate === "function"
? cellule.date.toDate().toISOString().substring(0, 10)
: new Date(cellule.date).toISOString().substring(0, 10))
: null;
const dateColonne = colonne.date
? (typeof colonne.date.toDate === "function"
? colonne.date.toDate().toISOString().substring(0, 10)
: new Date(colonne.date).toISOString().substring(0, 10))
: null;
return (
Number(cellule.creneauOrdre) === colonne.creneauOrdre &&
(
dateCellule === dateColonne ||
(!dateCellule && cellule.dateAffichage === colonne.dateAffichage)
)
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
function formaterDateDepuisObjet(date) {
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
// BASCULE "FORMAT TABLE" AVEC EFFECTIFS RÉELS (repartitionLocaux)
// =====================================================
let _cacheEffectifsPublic = null;

async function chargerEffectifsSiNecessaire() {
    if (_cacheEffectifsPublic) return _cacheEffectifsPublic;
    try {
        const snap = await getDocs(collection(db, "effectifs"));
        _cacheEffectifsPublic = snap.docs.map(d => d.data());
    } catch (e) {
        console.warn("Lecture collection effectifs impossible :", e);
        _cacheEffectifsPublic = [];
    }
    return _cacheEffectifsPublic;
}

function normaliserCodePublic(val) {
    return String(val ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase();
}

function formaterLocauxAvecEffectifs(filiereObj, calendrierDoc, listeEffectifs) {
    const codesBruts = Array.isArray(filiereObj.amphis)
        ? filiereObj.amphis.map(a => typeof a === "object" ? (a.code || a.nom || "") : String(a))
        : (typeof filiereObj.amphis === "string" ? filiereObj.amphis.split(",") : []);

    const codes = codesBruts.map(c => c.trim()).filter(Boolean);
    if (codes.length === 0) return "";

    const repartition = Array.isArray(filiereObj.repartitionLocaux)
        ? filiereObj.repartitionLocaux
        : [];

    // Effectif global de secours si monolocal sans repartitionLocaux
    let effectifGlobal = null;
    if (repartition.length === 0 && codes.length === 1 && Array.isArray(listeEffectifs)) {
        const annee = String(calendrierDoc?.anneeUniversitaire ?? "").trim();
        const niveau = normaliserCodePublic(calendrierDoc?.planning?.niveauCode || calendrierDoc?.niveauCode);
        const codeFil = normaliserCodePublic(filiereObj.filiereCode);
        const ligneEff = listeEffectifs.find(l =>
            l &&
            String(l.anneeUniversitaire ?? "").trim() === annee &&
            normaliserCodePublic(l.niveauCode) === niveau &&
            normaliserCodePublic(l.filiereCode) === codeFil
        );
        if (ligneEff && ligneEff.effectif != null) {
            effectifGlobal = Number(ligneEff.effectif);
        }
    }

    const locaux = codes.map(code => {
        const trouve = repartition.find(r => normaliserCodePublic(r.codeLocal) === normaliserCodePublic(code));
        const eff = trouve ? trouve.effectif : effectifGlobal;
        return { nom: code, effectif: eff };
    });

    // Séparation Amphis (commence par A) et Salles (autres)
    const amphis = locaux.filter(l => l.nom.toUpperCase().startsWith("A"));
    const salles = locaux.filter(l => !l.nom.toUpperCase().startsWith("A"));
    const parties = [];

    if (amphis.length > 0) {
        const labelA = amphis.length > 1 ? "Amphis :" : "Amphi :";
        const badgesA = amphis.map(a => {
            const effTxt = (a.effectif != null && a.effectif !== "") ? ` (${a.effectif})` : "";
            return `<span style="background:#ffffff;border:1px solid #cbd5e1;padding:2px 9px;border-radius:12px;font-size:0.86em;font-weight:600;">${a.nom}${effTxt}</span>`;
        }).join(" ");
        parties.push(`<strong>${labelA}</strong> ${badgesA}`);
    }

    if (salles.length > 0) {
        const labelS = salles.length > 1 ? "Salles :" : "Salle :";
        const badgesS = salles.map(s => {
            const effTxt = (s.effectif != null && s.effectif !== "") ? ` (${s.effectif})` : "";
            return `<span style="background:#ffffff;border:1px solid #cbd5e1;padding:2px 9px;border-radius:12px;font-size:0.86em;font-weight:600;">${s.nom}${effTxt}</span>`;
        }).join(" ");
        parties.push(`<strong>${labelS}</strong> ${badgesS}`);
    }

    return parties.join(" &nbsp;|&nbsp; ");
}

async function genererVueCartesCalendrier() {
    const tableau = document.getElementById("tableauCalendrier");
    const conteneurCartes = document.getElementById("vueCartesCalendrier");
    const calDoc = window._dernierCalendrierFirestore;
    if (!tableau || !conteneurCartes || !calDoc?.planning?.filieres) return;

    const listeEffectifs = await chargerEffectifsSiNecessaire();

    // Extraire les colonnes (Date + Créneau) depuis l'en-tête déjà construit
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

    const lignesTableau = Array.from(tableau.querySelectorAll("tbody tr"));
    conteneurCartes.innerHTML = "";

    calDoc.planning.filieres.forEach((filiereObj, indexFiliere) => {
        const trCorrespondant = lignesTableau[indexFiliere];
        const tds = trCorrespondant ? Array.from(trCorrespondant.querySelectorAll("td")).slice(2) : [];

        const locauxHtml = formaterLocauxAvecEffectifs(filiereObj, calDoc, listeEffectifs);

        const epreuves = [];
        tds.forEach((td, idx) => {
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
                <span style="background:#1e3a8a;color:#ffffff;font-weight:700;padding:4px 11px;border-radius:6px;">${filiereObj.filiereCode || ""}</span>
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

const btnFormatTable = document.getElementById("btnFormatTable");
if (btnFormatTable) {
    btnFormatTable.addEventListener("click", async function () {
        const conteneurTableau = document.querySelector(".tableau-conteneur");
        let conteneurCartes = document.getElementById("vueCartesCalendrier");
        if (!conteneurTableau) return;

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
            btnFormatTable.textContent = "Format Table";
        } else {
            btnFormatTable.disabled = true;
            await genererVueCartesCalendrier();
            btnFormatTable.disabled = false;
            conteneurTableau.style.display = "none";
            conteneurCartes.style.display = "block";
            btnFormatTable.textContent = "Format Grille";
        }
    });
}

    
}
if (document.readyState === "loading") {
document.addEventListener("DOMContentLoaded", initialiserCalendriersPublics, { once: true });
} else {
initialiserCalendriersPublics();
}

// =====================================================
// BASCULE "FORMAT TABLE" (CARTES PAR FILIÈRE)
// Sans toucher au tableau ni aux exports existants
// =====================================================
let dernierPlanningCharge = null;

// On mémorise automatiquement le planning chargé sans casser construireCalendrier()
const ancienneConstruireCalendrier = construireCalendrier;
construireCalendrier = async function () {
    await ancienneConstruireCalendrier();
    const conteneurCartes = document.getElementById("vueCartesCalendrier");
    const conteneurTableau = document.querySelector(".tableau-conteneur");
    const btnFormat = document.getElementById("btnFormatTable");
    if (conteneurCartes && conteneurTableau && btnFormat) {
        conteneurCartes.style.display = "none";
        conteneurTableau.style.display = "block";
        btnFormat.textContent = "Format Table";
    }
};

function formaterLocauxFiliere(filiereObj) {
    // Récupère les locaux avec effectifs si disponibles, sinon la liste simple
    let locaux = [];
    if (Array.isArray(filiereObj.affectationsSalles) && filiereObj.affectationsSalles.length > 0) {
        locaux = filiereObj.affectationsSalles.map(s => ({
            nom: String(s.salle || s.nom || s.code || "").trim(),
            effectif: s.effectif ?? s.nbEtudiants ?? ""
        }));
    } else if (Array.isArray(filiereObj.amphis)) {
        locaux = filiereObj.amphis.map(a => {
            if (typeof a === "object" && a !== null) {
                return { nom: String(a.nom || a.code || "").trim(), effectif: a.effectif ?? "" };
            }
            return { nom: String(a).trim(), effectif: "" };
        });
    } else if (typeof filiereObj.amphis === "string" && filiereObj.amphis.trim() !== "") {
        locaux = filiereObj.amphis.split(",").map(nom => ({ nom: nom.trim(), effectif: "" }));
    }

    if (locaux.length === 0) return "";

    const amphis = locaux.filter(l => l.nom.toUpperCase().startsWith("A"));
    const salles = locaux.filter(l => !l.nom.toUpperCase().startsWith("A"));
    const blocs = [];

    if (amphis.length > 0) {
        const titreA = amphis.length > 1 ? "Amphis :" : "Amphi :";
        const pillsA = amphis.map(a => {
            const eff = a.effectif !== "" ? ` (${a.effectif})` : "";
            return `<span style="background:#fff;border:1px solid #cbd5e1;padding:2px 8px;border-radius:12px;font-size:0.85em;">${a.nom}${eff}</span>`;
        }).join(" ");
        blocs.push(`<strong>${titreA}</strong> ${pillsA}`);
    }

    if (salles.length > 0) {
        const titreS = salles.length > 1 ? "Salles :" : "Salle :";
        const pillsS = salles.map(s => {
            const eff = s.effectif !== "" ? ` (${s.effectif})` : "";
            return `<span style="background:#fff;border:1px solid #cbd5e1;padding:2px 8px;border-radius:12px;font-size:0.85em;">${s.nom}${eff}</span>`;
        }).join(" ");
        blocs.push(`<strong>${titreS}</strong> ${pillsS}`);
    }

    return blocs.join(" &nbsp;|&nbsp; ");
}

function genererVueCartesDepuisTableau() {
    const tableau = document.getElementById("tableauCalendrier");
    const conteneurCartes = document.getElementById("vueCartesCalendrier");
    if (!tableau || !conteneurCartes || !tableau.tHead) return;

    // Extraction des dates et créneaux depuis l'en-tête déjà construit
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

    const lignes = Array.from(tableau.querySelectorAll("tbody tr"));
    conteneurCartes.innerHTML = "";

    lignes.forEach(tr => {
        const tds = Array.from(tr.querySelectorAll("td"));
        if (tds.length < 3) return;

        const filiereCode = tds[0].textContent.trim();
        const amphisTexte = tds[1].textContent.trim();
        const cellules = tds.slice(2);

        const locauxHtml = formaterLocauxFiliere({ filiereCode, amphis: amphisTexte });

        // Collecte des épreuves de la filière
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
        carte.style.cssText = "border:1px solid #cbd5e1;border-radius:8px;margin-bottom:16px;overflow:hidden;background:#fff;";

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
                <span style="background:#1e3a8a;color:#fff;font-weight:700;padding:3px 10px;border-radius:6px;">${filiereCode}</span>
                ${locauxHtml ? `<span>|</span> <div>${locauxHtml}</div>` : ""}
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

const btnFormatTable = document.getElementById("btnFormatTable");
if (btnFormatTable) {
    btnFormatTable.addEventListener("click", function () {
        const conteneurTableau = document.querySelector(".tableau-conteneur");
        let conteneurCartes = document.getElementById("vueCartesCalendrier");

        if (!conteneurTableau) return;

        // Crée automatiquement le conteneur s'il n'a pas été ajouté dans index.html
        if (!conteneurCartes) {
            conteneurCartes = document.createElement("div");
            conteneurCartes.id = "vueCartesCalendrier";
            conteneurCartes.style.display = "none";
            conteneurTableau.parentNode.insertBefore(conteneurCartes, conteneurTableau.nextSibling);
        }

        const estModeCartes = conteneurCartes.style.display === "block";

        if (estModeCartes) {
            // Retour au tableau matriciel d'origine
            conteneurCartes.style.display = "none";
            conteneurTableau.style.display = "block";
            btnFormatTable.textContent = "Format Table";
        } else {
            // Passage à la vue ergonomique par filière
            genererVueCartesDepuisTableau();
            conteneurTableau.style.display = "none";
            conteneurCartes.style.display = "block";
            btnFormatTable.textContent = "Format Grille";
        }
    });
}
