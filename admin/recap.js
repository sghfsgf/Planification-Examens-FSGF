// =====================================================
// RÉCAPITULATIF
// - Lecture des calendriers publiés (Firestore, collection "calendriers")
// - Lecture des matières (Firestore, collection "matieres")
// - Filtres : Année universitaire | Semestre | Régime | Session
// - Statistiques : nombre de matières par niveau et filière
// - Bilan d'utilisation par local (Palmarès & Équilibrage), Excel, PDF, Impression
// =====================================================

import { app } from "../firebase-config.js";

import {
    getFirestore,
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";

const db = getFirestore(app);

const calendriersRef = collection(db, "calendriers");
const matieresRef = collection(db, "matieres");
const sallesRef = collection(db, "salles_amphis");
const sessionsRef = collection(db, "sessions");
const effectifsRef = collection(db, "effectifs");

async function chargerEffectifsRecap() {
    try {
        const resultat = await getDocs(effectifsRef);
        return resultat.docs.map(d => d.data());
    } catch (erreur) {
        console.error("❌ Erreur chargement effectifs :", erreur);
        return [];
    }
}

// =====================================================
// OUTILS COMMUNS
// =====================================================

const echapperHTML = valeur =>
    String(valeur ?? "").replace(/[&<>"']/g, caractere => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caractere]);

function normaliser(valeur) {
    return String(valeur ?? "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

function horodatageDate(valeur) {
    if (!valeur) return 0;
    if (typeof valeur.seconds === "number") return valeur.seconds;
    if (typeof valeur.toDate === "function") return valeur.toDate().getTime() / 1000;
    if (valeur instanceof Date) return valeur.getTime() / 1000;
    if (typeof valeur === "string") {
        const m = valeur.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])).getTime() / 1000;
    }
    const t = Date.parse(valeur);
    return Number.isFinite(t) ? t / 1000 : 0;
}

// =====================================================
// ÉTAPE 1 — LECTURE DES COLLECTIONS FIRESTORE
// =====================================================

async function chargerCalendriersRecap() {
    try {
        const resultat = await getDocs(calendriersRef);
        return resultat.docs
            .map(document => ({
                id: document.id,
                ...document.data()
            }))
            .filter(calendrier => calendrier.statut === "publie");
    } catch (erreur) {
        console.error("❌ Erreur lors du chargement des calendriers du récapitulatif :", erreur);
        return [];
    }
}

async function chargerMatieresRecap() {
    try {
        const resultat = await getDocs(matieresRef);
        return resultat.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));
    } catch (erreur) {
        console.error("❌ Erreur lors du chargement de la collection « matieres » :", erreur);
        return null;
    }
}

async function chargerSallesRecap() {
    try {
        const resultat = await getDocs(sallesRef);
        return resultat.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(s => s && (s.code || s.id) && normaliser(s.disponible ?? "oui") === "oui")
            .map(s => {
                const code = String(s.code ?? s.id).trim();
                const typeNorm = normaliser(s.type ?? s.typeLocal ?? s.libelle ?? "");
                const estAmphi = typeNorm.includes("amphi") || /^a\s*\d|^amphi/i.test(code);
                return {
                    code,
                    capacite: Number(s.capacite) || 0,
                    categorie: estAmphi ? "amphi" : "salle"
                };
            })
            .sort((a, b) => a.code.replace(/\s+/g, "").localeCompare(b.code.replace(/\s+/g, ""), "fr", { numeric: true }));
    } catch (erreur) {
        console.error("❌ Erreur chargement salles_amphis :", erreur);
        return [];
    }
}

const CHAMPS_SESSIONS = {
    anneeUniversitaire: ["anneeUniversitaire", "annee"],
    semestreCode: ["semestreCode", "semestre"],
    regimeCode: ["regimeCode", "regime"],
    sessionCode: ["sessionCode", "session", "code"]
};

async function chargerSessionsRecap() {
    try {
        const resultat = await getDocs(sessionsRef);
        const sessions = resultat.docs
            .map(document => {
                const donnees = document.data();
                const session = { id: document.id };
                for (const [cible, noms] of Object.entries(CHAMPS_SESSIONS)) {
                    const valeur = lireChamp(donnees, noms);
                    session[cible] = valeur === null ? null : String(valeur).trim();
                }
                return session;
            })
            .filter(session =>
                session.anneeUniversitaire &&
                session.semestreCode &&
                session.regimeCode &&
                session.sessionCode
            );

        return sessions.length > 0 ? sessions : null;
    } catch (erreur) {
        console.error("❌ Erreur lors du chargement de la collection « sessions » :", erreur);
        return null;
    }
}

// =====================================================
// ÉTAPE 2 À 5 — FILTRES EN CASCADE
// =====================================================

const selectAnneeRecap = document.getElementById("anneeRecap");
const selectSemestreRecap = document.getElementById("semestreRecap");
const selectRegimeRecap = document.getElementById("regimeRecap");
const selectSessionRecap = document.getElementById("sessionRecap");

function initialiserFiltreAnneeRecap(calendriers) {
    if (!selectAnneeRecap) return;
    selectAnneeRecap.innerHTML = '<option value="">Choisir une année universitaire</option>';
    const annees = [...new Set(calendriers.map(c => c.anneeUniversitaire).filter(Boolean))].sort();
    annees.forEach(annee => {
        const option = document.createElement("option");
        option.value = annee;
        option.textContent = annee;
        selectAnneeRecap.appendChild(option);
    });
}

function initialiserFiltreSemestreRecap(calendriers, anneeSelectionnee) {
    if (!selectSemestreRecap) return;
    selectSemestreRecap.innerHTML = '<option value="">Choisir un semestre</option>';
    selectSemestreRecap.disabled = true;
    if (!anneeSelectionnee) return;

    const semestres = [...new Set(
        calendriers
            .filter(c => c.anneeUniversitaire === anneeSelectionnee)
            .map(c => c.semestreCode)
            .filter(Boolean)
    )].sort();

    semestres.forEach(semestre => {
        const option = document.createElement("option");
        option.value = semestre;
        option.textContent = semestre;
        selectSemestreRecap.appendChild(option);
    });
    selectSemestreRecap.disabled = semestres.length === 0;
}

function initialiserFiltreRegimeRecap(calendriers, anneeSelectionnee, semestreSelectionne) {
    if (!selectRegimeRecap) return;
    selectRegimeRecap.innerHTML = '<option value="">Choisir un régime</option>';
    selectRegimeRecap.disabled = true;
    if (!anneeSelectionnee || !semestreSelectionne) return;

    const regimes = [...new Set(
        calendriers
            .filter(c => c.anneeUniversitaire === anneeSelectionnee && c.semestreCode === semestreSelectionne)
            .map(c => c.regimeCode)
            .filter(Boolean)
    )].sort();

    regimes.forEach(regime => {
        const option = document.createElement("option");
        option.value = regime;
        option.textContent = regime;
        selectRegimeRecap.appendChild(option);
    });
    selectRegimeRecap.disabled = regimes.length === 0;
}

function initialiserFiltreSessionRecap(calendriers, anneeSelectionnee, semestreSelectionne, regimeSelectionne) {
    if (!selectSessionRecap) return;
    selectSessionRecap.innerHTML = '<option value="">Choisir une session</option>';
    selectSessionRecap.disabled = true;
    if (!anneeSelectionnee || !semestreSelectionne || !regimeSelectionne) return;

    const sessions = [...new Set(
        calendriers
            .filter(c =>
                c.anneeUniversitaire === anneeSelectionnee &&
                c.semestreCode === semestreSelectionne &&
                c.regimeCode === regimeSelectionne
            )
            .map(c => c.sessionCode)
            .filter(Boolean)
    )].sort();

    sessions.forEach(session => {
        const option = document.createElement("option");
        option.value = session;
        option.textContent = session;
        selectSessionRecap.appendChild(option);
    });
    selectSessionRecap.disabled = sessions.length === 0;
}

function actualiserBoutonsRecap(actifs) {
    const btnExcel = document.getElementById("btnExporterRecapExcel");
    const btnPDF = document.getElementById("btnExporterRecapPDF");
    const btnPrint = document.getElementById("btnImprimerRecap");
    if (btnExcel) btnExcel.disabled = !actifs;
    if (btnPDF) btnPDF.disabled = !actifs;
    if (btnPrint) btnPrint.disabled = !actifs;
}

// =====================================================
// STATISTIQUES — NOMBRE DE MATIÈRES PAR NIVEAU ET FILIÈRE
// =====================================================

const CHAMPS_MATIERES = {
    annee: ["anneeUniversitaire", "annee"],
    semestre: ["semestreCode", "semestre"],
    regime: ["regimeCode", "regime", "regimes", "regimesCodes"],
    session: ["sessionCode", "session", "sessions", "sessionsCodes"],
    niveau: ["niveauCode", "niveau"],
    filiere: ["filiereCode", "filiere", "filieres", "filieresCodes"],
    code: ["matiereCode", "code"],
    libelle: ["matiereLibelle", "libelle", "intitule", "nom"]
};

const ORDRE_NIVEAUX = ["L1", "L2", "L3", "MP", "MR"];

function lireChamp(objet, noms) {
    for (const nom of noms) {
        const valeur = objet?.[nom];
        if (valeur !== undefined && valeur !== null && String(valeur).trim() !== "") {
       return valeur;
}
}
return null;
}
function valeursTexte(valeur) {
if (valeur === null || valeur === undefined) return [];
return (Array.isArray(valeur) ? valeur : [valeur])
.map(element => String(element).trim())
.filter(Boolean);
}
function correspondCritere(matiere, noms, valeurChoisie) {
const valeurs = valeursTexte(lireChamp(matiere, noms));
if (valeurs.length === 0) return true;
return valeurs.includes(valeurChoisie);
}
function calculerStatistiquesMatieres(matieres, criteres) {
const retenues = matieres.filter(matiere =>
correspondCritere(matiere, CHAMPS_MATIERES.annee, criteres.annee) &&
correspondCritere(matiere, CHAMPS_MATIERES.semestre, criteres.semestre) &&
correspondCritere(matiere, CHAMPS_MATIERES.regime, criteres.regime) &&
correspondCritere(matiere, CHAMPS_MATIERES.session, criteres.session)
);
const groupes = new Map();
for (const matiere of retenues) {
const niveau = String(lireChamp(matiere, CHAMPS_MATIERES.niveau) ?? "Non renseigné").trim();
const filieres = valeursTexte(lireChamp(matiere, CHAMPS_MATIERES.filiere));
const listeFilieres = filieres.length > 0 ? filieres : ["Non renseignée"];
const code = normaliser(lireChamp(matiere, CHAMPS_MATIERES.code));
const libelle = normaliser(lireChamp(matiere, CHAMPS_MATIERES.libelle));
const cle = code || libelle || matiere.id;
for (const filiere of listeFilieres) {
const cleGroupe = niveau + "||" + filiere;
if (!groupes.has(cleGroupe)) {
groupes.set(cleGroupe, { niveau, filiere, cles: new Set() });
}
groupes.get(cleGroupe).cles.add(cle);
}
}
const rangNiveau = niveau => {
const i = ORDRE_NIVEAUX.indexOf(niveau);
return i === -1 ? ORDRE_NIVEAUX.length : i;
};
const lignes = [...groupes.values()]
.map(groupe => ({
niveau: groupe.niveau,
filiere: groupe.filiere,
matieres: groupe.cles.size
}))
.sort((a, b) =>
rangNiveau(a.niveau) - rangNiveau(b.niveau) ||
a.niveau.localeCompare(b.niveau, "fr") ||
a.filiere.localeCompare(b.filiere, "fr", { numeric: true })
);
const total = lignes.reduce((somme, ligne) => somme + ligne.matieres, 0);
const criteresAppliques = [
["Année", CHAMPS_MATIERES.annee],
["Semestre", CHAMPS_MATIERES.semestre],
["Régime", CHAMPS_MATIERES.regime],
["Session", CHAMPS_MATIERES.session]
].map(([nom, champs]) => ({
nom,
applique: matieres.some(matiere => lireChamp(matiere, champs) !== null)
}));
return { lignes, total, criteresAppliques };
}
function obtenirZoneStatistiquesRecap() {
let zone = document.getElementById("statistiquesRecap");
if (!zone) {
zone = document.createElement("div");
zone.id = "statistiquesRecap";
zone.className = "statistiques-recap";
const conteneur = document.getElementById("tableauRecapLocaux");
if (conteneur && conteneur.parentNode) {
conteneur.parentNode.insertBefore(zone, conteneur);
} else {
document.body.appendChild(zone);
}
}
return zone;
}
let dernieresStatistiques = null;
function construireTableauStatistiquesHTML(stats) {
const lignesHTML = stats.lignes.map(ligne =>
"" +
"" + echapperHTML(ligne.niveau) + "" +
"" + echapperHTML(ligne.filiere) + "" +
"" + ligne.matieres + "" +
""
).join("");
return (
"" +
"" +
"" +
"" +
"Niveau" +
"Filière" +
"Effectif des matières" +
"" +
"" +
"" +
lignesHTML +
"" +
"Total" +
"" + stats.total + "" +
"" +
"" +
"" +
""
);
}
function afficherStatistiquesRecap(matieres) {
    const zone = obtenirZoneStatistiquesRecap();

    const annee = selectAnneeRecap.value;
    const semestre = selectSemestreRecap.value;
    const regime = selectRegimeRecap.value;
    const session = selectSessionRecap.value;

    dernieresStatistiques = null;

    if (!annee || !semestre || !regime || !session) {
        zone.innerHTML = "";
        return;
    }

    if (matieres === null) {
        zone.innerHTML =
            "<p>Impossible de charger la collection « matieres » (voir la console).</p>";
        return;
    }

    const stats = calculerStatistiquesMatieres(
        matieres,
        { annee, semestre, regime, session }
    );

    const notes = stats.criteresAppliques
        .map(critere =>
            `${echapperHTML(critere.nom)} : ${critere.applique ? "filtré" : "champ absent, ignoré"}`
        )
        .join(" · ");

    if (stats.lignes.length === 0) {
        zone.innerHTML = `
            <h4>📊 Matières de la session</h4>
            <p>Aucune matière trouvée dans la collection « matieres » pour ces critères.</p>
            <p><small>Critères appliqués — ${notes}</small></p>
        `;
        return;
    }

    dernieresStatistiques = stats;

    zone.innerHTML = `
        <h4>📊 Matières de la session</h4>
        ${construireTableauStatistiquesHTML(stats)}
        <p><small>
            Source : collection « matieres » (matières distinctes par niveau et filière).<br>
            Critères appliqués — ${notes}
        </small></p>
    `;

    console.log("📊 Matières de la session :", stats);
}
// =====================================================
// BILAN D'UTILISATION PAR LOCAL (5 COLONNES : PALMARÈS)
// Compte tous les créneaux de la session (y compris vides)
// =====================================================

function afficherRecapitulatifLocaux(calendriers, sallesDisponibles) {
    const listeSalles = Array.isArray(sallesDisponibles) ? sallesDisponibles : new Array();
    const conteneur = document.getElementById("tableauRecapLocaux");
    if (!conteneur) return;

    // Style ergonomique dédié (écran + impression)
    if (!document.getElementById("styleBilanLocauxErgonomie")) {
        const style = document.createElement("style");
        style.id = "styleBilanLocauxErgonomie";
        style.textContent =
            "#tableBilanLocaux { width: 100%; border-collapse: collapse; background: #ffffff; font-size: 14px; }" +
            "#tableBilanLocaux thead th { background: #f4b084; color: #0f172a; font-weight: 700; padding: 11px 14px; border: 1px solid #64748b; text-align: center; position: sticky; top: 0; z-index: 1; }" +
            "#tableBilanLocaux tbody tr:nth-child(even) { background-color: #f8fafc; }" +
            "#tableBilanLocaux tbody tr:hover { background-color: #eff6ff !important; transition: background-color 0.15s ease; }" +
            "#tableBilanLocaux td { padding: 9px 14px; border: 1px solid #cbd5e1; text-align: center; vertical-align: middle; }" +
            "@media print { .no-print, .barre-taux-print-hide { display: none !important; } #tableBilanLocaux th, #tableBilanLocaux td { padding: 6px 10px !important; font-size: 11pt !important; border: 1px solid #64748b !important; } }";
        document.head.appendChild(style);
    }

    const annee = selectAnneeRecap.value;
    const semestre = selectSemestreRecap.value;
    const regime = selectRegimeRecap.value;
    const session = selectSessionRecap.value;

    conteneur.innerHTML = "";

    if (!annee || !semestre || !regime || !session) {
        const p = document.createElement("p");
        p.textContent = "Veuillez sélectionner l'année, le semestre, le régime et la session.";
        conteneur.appendChild(p);
        actualiserBoutonsRecap(false);
        return;
    }

    const calendriersFiltres = calendriers.filter(function (c) {
        return c.anneeUniversitaire === annee &&
            c.semestreCode === semestre &&
            c.regimeCode === regime &&
            c.sessionCode === session &&
            c.statut === "publie";
    });

    // 1. Recenser tous les locaux (salles_amphis + calendriers)
    const mapInfosSalles = new Map();
    listeSalles.forEach(function (s) {
        mapInfosSalles.set(s.code.replace(/\s+/g, ""), s);
    });

    const occupations = new Array();
    const creneauxSession = new Set();

    for (const calendrier of calendriersFiltres) {
        const filieres = Array.isArray(calendrier.planning?.filieres)
            ? calendrier.planning.filieres
            : new Array();

        for (const filiere of filieres) {
            const amphisBruts = Array.isArray(filiere.amphis)
                ? filiere.amphis
                : new Array();
            const locaux = amphisBruts
                .map(function (l) { return String(l).trim(); })
                .filter(Boolean);

            locaux.forEach(function (local) {
                const cleNorm = local.replace(/\s+/g, "");
                if (!mapInfosSalles.has(cleNorm)) {
                    const estAmphi = /^a\s*\d|^amphi/i.test(local);
                    mapInfosSalles.set(cleNorm, {
                        code: local,
                        capacite: 0,
                        categorie: estAmphi ? "amphi" : "salle"
                    });
                }
            });

            const cellules = Array.isArray(filiere.cellules)
                ? filiere.cellules
                : new Array();

            for (const cellule of cellules) {
                const dateTxt = cellule.dateAffichage || "";
                const creneauTxt = (cellule.heureDebutAffichage || "") + "–" + (cellule.heureFinAffichage || "");

                // Enregistrer TOUS les créneaux existants de la grille (même vides)
                if (dateTxt) {
                    creneauxSession.add(dateTxt + "||" + creneauTxt);
                }

                if (cellule.estOccupee !== true) continue;
                occupations.push({
                    date: dateTxt,
                    creneau: creneauTxt,
                    locaux: locaux
                });
            }
        }
    }

    if (occupations.length === 0) {
        const p = document.createElement("p");
        p.textContent = "Aucun examen occupé trouvé pour ces critères.";
        conteneur.appendChild(p);
        actualiserBoutonsRecap(false);
        return;
    }

    // 2. Calculer le total réel des créneaux (ex: 4 jours x 3 créneaux = 12)
    const totalCreneaux = creneauxSession.size;

    const creneauxParLocal = new Map();
    for (const occupation of occupations) {
        const cleCreneau = occupation.date + "||" + occupation.creneau;
        for (const local of occupation.locaux) {
            const cleNorm = local.replace(/\s+/g, "");
            if (!creneauxParLocal.has(cleNorm)) {
                creneauxParLocal.set(cleNorm, new Set());
            }
            creneauxParLocal.get(cleNorm).add(cleCreneau);
        }
    }

    // 3. Préparer les données triées par ordre naturel des locaux
    const bilanLocaux = Array.from(mapInfosSalles.values())
        .map(function (local) {
            const cleNorm = local.code.replace(/\s+/g, "");
            const nbOccupes = creneauxParLocal.get(cleNorm)?.size || 0;
            const nbLibres = Math.max(0, totalCreneaux - nbOccupes);
            const taux = totalCreneaux > 0 ? Math.round((nbOccupes / totalCreneaux) * 100) : 0;

            let etatLibelle = "Utilisation normale";
            let bgEtat = "#dbeafe";
            let colorEtat = "#1e40af";
            let couleurBarre = "#3b82f6";

            if (nbOccupes === 0) {
                etatLibelle = "Non utilisé";
                bgEtat = "#f1f5f9";
                colorEtat = "#475569";
                couleurBarre = "#94a3b8";
            } else if (taux >= 75) {
                etatLibelle = "Forte sollicitation";
                bgEtat = "#fef08a";
                colorEtat = "#854d0e";
                couleurBarre = "#eab308";
            } else if (taux < 30) {
                etatLibelle = "Sous-utilisé";
                bgEtat = "#dcfce7";
                colorEtat = "#166534";
                couleurBarre = "#22c55e";
            }

            return {
                code: local.code,
                capacite: local.capacite,
                categorie: local.categorie,
                nbOccupes: nbOccupes,
                nbLibres: nbLibres,
                taux: taux,
                etatLibelle: etatLibelle,
                bgEtat: bgEtat,
                colorEtat: colorEtat,
                couleurBarre: couleurBarre
            };
        })
        .sort(function (a, b) {
            return a.code.replace(/\s+/g, "").localeCompare(
                b.code.replace(/\s+/g, ""),
                "fr",
                { numeric: true }
            );
        });

       // 4. En-tête de section avec résumé des salles et amphis exploités
    const nbSallesExploitees = bilanLocaux.filter(function (l) {
        return l.categorie === "salle" && l.nbOccupes > 0;
    }).length;

    const nbAmphisExploites = bilanLocaux.filter(function (l) {
        return l.categorie === "amphi" && l.nbOccupes > 0;
    }).length;

    const barreTitre = document.createElement("div");
    barreTitre.style.cssText = "display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin:20px 0 10px 0;";

    const blocGaucheTitre = document.createElement("div");
    blocGaucheTitre.style.cssText = "display:flex; flex-wrap:wrap; align-items:center; gap:10px;";

    const badgeResume = document.createElement("span");
    badgeResume.style.cssText = "background:#e0f2fe; color:#0369a1; border:1px solid #bae6fd; padding:5px 12px; border-radius:6px; font-weight:700; font-size:13.5px;";
    badgeResume.textContent =
        "Résumé : Salle(s) exploitée(s) : " + nbSallesExploitees +
        " | Amphi(s) exploité(s) : " + nbAmphisExploites;

    const titre = document.createElement("h4");
    titre.textContent = "🏢 Bilan d'utilisation par local — " + session + " (" + annee + ")";
    titre.style.cssText = "margin:0; color:#163A5F;";

    blocGaucheTitre.appendChild(titre);
    blocGaucheTitre.appendChild(badgeResume);
    barreTitre.appendChild(blocGaucheTitre);

    const infoTri = document.createElement("span");
    infoTri.className = "no-print";
    infoTri.style.cssText = "font-size:13px; color:#64748b; font-weight:600;";
    infoTri.textContent = bilanLocaux.length + " local/aux · " + totalCreneaux + " créneaux (cliquer sur un en-tête pour trier)";
    barreTitre.appendChild(infoTri);

    conteneur.appendChild(barreTitre);

    // 5. Barre de filtre rapide + compteur (masquée à l'impression)
    const barreFiltre = document.createElement("div");
    barreFiltre.className = "no-print";
    barreFiltre.style.cssText = "display:flex; flex-wrap:wrap; gap:14px; align-items:center; margin-bottom:12px; padding:10px 14px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; font-size:14px;";

    const labelType = document.createElement("label");
    labelType.style.fontWeight = "600";
    labelType.textContent = "Filtrer par type : ";

    const selectType = document.createElement("select");
    selectType.style.cssText = "margin-left:6px; padding:6px 10px; border:1px solid #cbd5e1; border-radius:6px; background:#fff; cursor:pointer;";
    [
        { val: "tous", txt: "Tous (" + bilanLocaux.length + ")" },
        { val: "amphi", txt: "Amphis (" + bilanLocaux.filter(function (l) { return l.categorie === "amphi"; }).length + ")" },
        { val: "salle", txt: "Salles (" + bilanLocaux.filter(function (l) { return l.categorie === "salle"; }).length + ")" }
    ].forEach(function (opt) {
        const o = document.createElement("option");
        o.value = opt.val;
        o.textContent = opt.txt;
        selectType.appendChild(o);
    });
    labelType.appendChild(selectType);
    barreFiltre.appendChild(labelType);

    const compteurBadge = document.createElement("span");
    compteurBadge.style.cssText = "margin-left:auto; font-weight:600; color:#163A5F;";
    compteurBadge.textContent = bilanLocaux.length + " local/aux · " + totalCreneaux + " créneaux au total";
    barreFiltre.appendChild(compteurBadge);

    conteneur.appendChild(barreFiltre);

    // 6. Conteneur carte arrondie + Tableau à 5 colonnes
    const wrapper = document.createElement("div");
    wrapper.style.cssText = "overflow-x:auto; border-radius:8px; border:1px solid #94a3b8; box-shadow:0 2px 6px rgba(15,23,42,0.05);";

    const table = document.createElement("table");
    table.id = "tableBilanLocaux";

    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    [
        "Local",
        "Créneaux occupés",
        "Créneaux libres",
        "Taux d'occupation",
        "État"
    ].forEach(function (texte) {
        const th = document.createElement("th");
        th.textContent = texte;
        trHead.appendChild(th);
    });
    thead.appendChild(trHead);
table.appendChild(thead);
const tbody = document.createElement("tbody");
bilanLocaux.forEach(function (local) {
const tr = document.createElement("tr");
tr.dataset.categorie = local.categorie;
// Colonne 1 : Local (+ capacité discrète si renseignée)
const tdLocal = document.createElement("td");
tdLocal.style.fontWeight = "700";
tdLocal.textContent = local.code;
if (local.capacite > 0) {
const spanCap = document.createElement("span");
spanCap.style.cssText = "display:block; font-size:11.5px; font-weight:400; color:#64748b;";
spanCap.textContent = local.capacite + " places";
tdLocal.appendChild(spanCap);
}
tr.appendChild(tdLocal);
// Colonne 2 : Créneaux occupés ("10 parmi 12")
const tdOccupes = document.createElement("td");
tdOccupes.textContent = local.nbOccupes + " parmi " + totalCreneaux;
tr.appendChild(tdOccupes);
// Colonne 3 : Créneaux libres
const tdLibres = document.createElement("td");
tdLibres.textContent = String(local.nbLibres);
tr.appendChild(tdLibres);
// Colonne 4 : Taux d'occupation + mini barre visuelle
const tdTaux = document.createElement("td");
tdTaux.style.fontWeight = "700";
tdTaux.textContent = local.taux + "%";
const barreFond = document.createElement("div");
barreFond.className = "barre-taux-print-hide";
barreFond.style.cssText = "width:100%; max-width:85px; height:6px; background:#e2e8f0; border-radius:4px; margin:5px auto 0; overflow:hidden;";
const barreVal = document.createElement("div");
barreVal.style.cssText = "width:" + local.taux + "%; height:100%; background:" + local.couleurBarre + ";";
barreFond.appendChild(barreVal);
tdTaux.appendChild(barreFond);
tr.appendChild(tdTaux);
// Colonne 5 : État (badge coloré)
const tdEtat = document.createElement("td");
tdEtat.style.cssText = "font-weight:700; background-color:" + local.bgEtat + "; color:" + local.colorEtat + ";";
tdEtat.textContent = local.etatLibelle;
tr.appendChild(tdEtat);
tbody.appendChild(tr);
});
table.appendChild(tbody);
wrapper.appendChild(table);
conteneur.appendChild(wrapper);
// 7. Action du filtre par type
selectType.addEventListener("change", function () {
const val = selectType.value;
let visibles = 0;
tbody.querySelectorAll("tr").forEach(function (tr) {
const visible = (val === "tous" || tr.dataset.categorie === val);
tr.style.display = visible ? "" : "none";
if (visible) visibles++;
});
compteurBadge.textContent = visibles + " local/aux affiché(s) · " + totalCreneaux + " créneaux au total";
});
actualiserBoutonsRecap(true);
}


// =====================================================
// RÉSUMÉ DES LOCAUX PAR FILIÈRE (EN BAS DU RÉCAPITULATIF)
// Ordre des niveaux : L1 -> L2 -> L3 -> MP -> MR
// Ordre des locaux  : Amphis -> Salles Bloc I -> Bloc J -> Bloc K
// =====================================================

function trierLocauxParBloc(listeLocaux, mapInfosSalles) {
    function rangBloc(code) {
        const clean = String(code ?? "").trim().toUpperCase();
        const info = mapInfosSalles.get(clean.replace(/\s+/g, ""));
        const estAmphi = info ? info.categorie === "amphi" : /^A\s*\d|^AMPHI/i.test(clean);

        if (estAmphi) return 0;               // 1. Amphis en premier
        if (/^I\b|^I[\s\-_0-9]/i.test(clean)) return 1; // 2. Bloc I
        if (/^J\b|^J[\s\-_0-9]/i.test(clean)) return 2; // 3. Bloc J
        if (/^K\b|^K[\s\-_0-9]/i.test(clean)) return 3; // 4. Bloc K
        return 4;                               // 5. Autres salles éventuelles
    }

    return [...listeLocaux].sort(function (a, b) {
        const rA = rangBloc(a);
        const rB = rangBloc(b);
        if (rA !== rB) return rA - rB;
        return String(a).replace(/\s+/g, "").localeCompare(
            String(b).replace(/\s+/g, ""),
            "fr",
            { numeric: true }
        );
    });
}

function afficherResumeLocauxParFiliere(calendriers, sallesDisponibles, listeEffectifs = []) {
    const conteneurPrincipal = document.getElementById("tableauRecapLocaux");
    if (!conteneurPrincipal) return;

    let zoneFiliere = document.getElementById("tableauResumeLocauxParFiliere");
    if (!zoneFiliere) {
        zoneFiliere = document.createElement("div");
        zoneFiliere.id = "tableauResumeLocauxParFiliere";
        zoneFiliere.style.marginTop = "28px";
        conteneurPrincipal.parentNode.insertBefore(zoneFiliere, conteneurPrincipal.nextSibling);
    }

    const annee = selectAnneeRecap?.value;
    const semestre = selectSemestreRecap?.value;
    const regime = selectRegimeRecap?.value;
    const session = selectSessionRecap?.value;

    zoneFiliere.innerHTML = "";

    if (!annee || !semestre || !regime || !session) return;

    const mapInfosSalles = new Map();
    (Array.isArray(sallesDisponibles) ? sallesDisponibles : []).forEach(s => {
        mapInfosSalles.set(s.code.replace(/\s+/g, ""), s);
    });

    // Index des effectifs depuis la collection "effectifs"
    const mapEffectifs = new Map();
    (Array.isArray(listeEffectifs) ? listeEffectifs : []).forEach(e => {
        if (String(e.anneeUniversitaire ?? "").trim() === annee) {
            const cle = normaliser(e.niveauCode) + "|" + normaliser(e.filiereCode);
            mapEffectifs.set(cle, Number(e.effectif) || 0);
        }
    });

    const calendriersFiltres = calendriers.filter(c =>
        c.anneeUniversitaire === annee &&
        c.semestreCode === semestre &&
        c.regimeCode === regime &&
        c.sessionCode === session &&
        c.statut === "publie"
    );

    const lignesFilieres = [];

    calendriersFiltres.forEach(cal => {
        const niveau = String(cal.planning?.niveauCode ?? cal.niveauCode ?? "").trim();
        const filieres = Array.isArray(cal.planning?.filieres) ? cal.planning.filieres : [];

        filieres.forEach(filiere => {
            const filiereCode = String(filiere.filiereCode ?? "").trim();
            if (!filiereCode) return;

            const amphisBruts = Array.isArray(filiere.amphis) ? filiere.amphis : [];
            const locauxUniques = [...new Set(amphisBruts.map(l => String(l).trim()).filter(Boolean))];
            const locauxTries = trierLocauxParBloc(locauxUniques, mapInfosSalles);

            const rep = Array.isArray(filiere.repartitionLocaux) ? filiere.repartitionLocaux : [];
            const repMap = new Map(rep.map(r => [String(r.codeLocal ?? "").trim().replace(/\s+/g, ""), r.effectif]));

            // Récupérer l'effectif (priorité collection "effectifs", secours somme de repartitionLocaux)
            const cleEff = normaliser(niveau) + "|" + normaliser(filiereCode);
            let effectifFiliere = mapEffectifs.get(cleEff);
            if (effectifFiliere === undefined && rep.length > 0) {
                effectifFiliere = rep.reduce((somme, r) => somme + (Number(r.effectif) || 0), 0);
            }

            lignesFilieres.push({
                niveau,
                filiereCode,
                effectif: effectifFiliere ?? "—",
                locaux: locauxTries,
                repMap
            });
        });
    });

    if (lignesFilieres.length === 0) return;

    const rangNiveau = niv => {
        const idx = ORDRE_NIVEAUX.indexOf(niv.toUpperCase());
        return idx === -1 ? ORDRE_NIVEAUX.length : idx;
    };

    lignesFilieres.sort((a, b) =>
        rangNiveau(a.niveau) - rangNiveau(b.niveau) ||
        a.niveau.localeCompare(b.niveau, "fr") ||
        a.filiereCode.localeCompare(b.filiereCode, "fr", { numeric: true })
    );

    const titre = document.createElement("h4");
    titre.textContent = "📋 Résumé des locaux par filière — " + session + " (" + annee + ")";
    titre.style.cssText = "margin: 0 0 12px 0; color: #163A5F;";
    zoneFiliere.appendChild(titre);

    const wrapper = document.createElement("div");
    wrapper.style.cssText = "overflow-x:auto; border-radius:8px; border:1px solid #94a3b8; box-shadow:0 2px 6px rgba(15,23,42,0.05);";

    const table = document.createElement("table");
    table.id = "tableResumeLocauxFilieres";
    table.style.cssText = "width:100%; border-collapse:collapse; background:#ffffff; font-size:14px;";

    const thead = document.createElement("thead");
    thead.innerHTML = `
        <tr>
            <th style="background:#163A5F; color:#ffffff; padding:11px 14px; border:1px solid #64748b; text-align:center; width:100px;">Niveau</th>
            <th style="background:#163A5F; color:#ffffff; padding:11px 14px; border:1px solid #64748b; text-align:left; width:210px;">Filière</th>
            <th style="background:#163A5F; color:#ffffff; padding:11px 14px; border:1px solid #64748b; text-align:center; width:110px;">Effectif</th>
            <th style="background:#163A5F; color:#ffffff; padding:11px 14px; border:1px solid #64748b; text-align:left;">Locaux affectés (Amphis → Bloc I → Bloc J → Bloc K)</th>
        </tr>
    `;
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    lignesFilieres.forEach((item, index) => {
        const tr = document.createElement("tr");
        tr.style.backgroundColor = index % 2 === 1 ? "#f8fafc" : "#ffffff";

        const tdNiv = document.createElement("td");
        tdNiv.style.cssText = "padding:9px 14px; border:1px solid #cbd5e1; text-align:center; font-weight:700; color:#163A5F;";
        tdNiv.textContent = item.niveau;

        const tdFil = document.createElement("td");
        tdFil.style.cssText = "padding:9px 14px; border:1px solid #cbd5e1; text-align:left; font-weight:700;";
        tdFil.textContent = item.filiereCode;

        const tdEff = document.createElement("td");
        tdEff.style.cssText = "padding:9px 14px; border:1px solid #cbd5e1; text-align:center; font-weight:700; color:#0f172a;";
        tdEff.textContent = String(item.effectif);

        const tdLoc = document.createElement("td");
        tdLoc.style.cssText = "padding:9px 14px; border:1px solid #cbd5e1; text-align:left;";

        if (item.locaux.length === 0) {
            tdLoc.innerHTML = `<span style="color:#94a3b8; font-style:italic;">Aucun local affecté</span>`;
        } else {
            tdLoc.innerHTML = item.locaux.map(code => {
                const cleNorm = code.replace(/\s+/g, "");
                const info = mapInfosSalles.get(cleNorm);
                const estAmphi = info ? info.categorie === "amphi" : /^A\s*\d|^AMPHI/i.test(code);
                const eff = item.repMap.get(cleNorm);
                const label = eff ? `${echapperHTML(code)} (${eff})` : echapperHTML(code);
                const bg = estAmphi ? "#dbeafe" : "#f1f5f9";
                const border = estAmphi ? "#93c5fd" : "#cbd5e1";
                const color = estAmphi ? "#1e40af" : "#0f172a";

                return `<span style="display:inline-block; margin:2px 6px 2px 0; padding:3px 10px; border-radius:12px; background:${bg}; border:1px solid ${border}; color:${color}; font-weight:600; font-size:13px;">${label}</span>`;
            }).join(" ");
        }

        tr.appendChild(tdNiv);
        tr.appendChild(tdFil);
        tr.appendChild(tdEff);
        tr.appendChild(tdLoc);
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrapper.appendChild(table);
    zoneFiliere.appendChild(wrapper);
}



// =====================================================
// EXPORT EXCEL / PDF / IMPRESSION
// =====================================================
function obtenirTableauRecapPourExport() {
const tableau = document.getElementById("tableBilanLocaux") ||
document.getElementById("tableauRecapLocaux")?.querySelector("table");
if (!tableau || !tableau.querySelector("tbody tr")) {
alert("Aucun récapitulatif à exporter. Vérifiez les filtres sélectionnés.");
return null;
}
return tableau;
}
async function exporterRecapExcel() {
const tableauHTML = obtenirTableauRecapPourExport();
if (!tableauHTML) return;
const classeur = new ExcelJS.Workbook();
const feuille = classeur.addWorksheet("Bilan Locaux");
const lignesHTML = [...tableauHTML.querySelectorAll("tr")].filter(tr => tr.style.display !== "none");
lignesHTML.forEach((ligneHTML, indexLigne) => {
const cellulesHTML = [...ligneHTML.querySelectorAll("th, td")];
const ligneExcel = feuille.getRow(indexLigne + 1);
cellulesHTML.forEach((celluleHTML, indexColonne) => {
const celluleExcel = ligneExcel.getCell(indexColonne + 1);
const style = getComputedStyle(celluleHTML);
celluleExcel.value = celluleHTML.innerText.replace(/\s+/g, " ").trim();
const rgbTexte = style.color.match(/\d+/g);
celluleExcel.font = {
name: "Arial",
size: 10,
bold: style.fontWeight === "bold" || Number(style.fontWeight) >= 600,
color: rgbTexte && rgbTexte.length >= 3
? { argb: "FF" + rgbTexte.slice(0, 3).map(v => Number(v).toString(16).padStart(2, "0")).join("").toUpperCase() }
: { argb: "FF0F172A" }
};
celluleExcel.alignment = {
horizontal: style.textAlign === "start" ? "left" : style.textAlign,
vertical: "middle",
wrapText: true
};
celluleExcel.border = {
top: { style: "thin", color: { argb: "FFCBD5E1" } },
left: { style: "thin", color: { argb: "FFCBD5E1" } },
bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
right: { style: "thin", color: { argb: "FFCBD5E1" } }
};
if (style.backgroundColor && style.backgroundColor !== "rgba(0, 0, 0, 0)") {
const couleurs = style.backgroundColor.match(/\d+/g);
if (couleurs && couleurs.length >= 3) {
const couleurHex = couleurs.slice(0, 3)
.map(v => Number(v).toString(16).padStart(2, "0"))
.join("")
.toUpperCase();
celluleExcel.fill = {
type: "pattern",
pattern: "solid",
fgColor: { argb: "FF" + couleurHex }
};
}
}
});
ligneExcel.commit();
});
feuille.columns.forEach(colonne => {
let largeurMax = 14;
colonne.eachCell({ includeEmpty: true }, cellule => {
largeurMax = Math.max(largeurMax, String(cellule.value ?? "").length + 4);
});
colonne.width = Math.min(largeurMax, 34);
});
feuille.eachRow(ligne => {
ligne.height = 24;
});
feuille.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
feuille.autoFilter = {
from: { row: 1, column: 1 },
to: { row: 1, column: feuille.columnCount }
};
if (dernieresStatistiques && dernieresStatistiques.lignes.length > 0) {
const feuilleStats = classeur.addWorksheet("Matières");
const bordure = { style: "thin", color: { rgb: "FFCBD5E1" } };
const bordures = { top: bordure, left: bordure, bottom: bordure, right: bordure };
const lignesStats = [
["Niveau", "Filière", "Effectif des matières"],
...dernieresStatistiques.lignes.map(ligne => [ligne.niveau, ligne.filiere, ligne.matieres]),
["Total", "", dernieresStatistiques.total]
];
lignesStats.forEach((valeurs, indexLigne) => {
const ligneExcel = feuilleStats.getRow(indexLigne + 1);
const entete = indexLigne === 0 || indexLigne === lignesStats.length - 1;
valeurs.forEach((valeur, indexColonne) => {
const celluleExcel = ligneExcel.getCell(indexColonne + 1);
celluleExcel.value = valeur;
celluleExcel.font = { name: "Arial", size: 10, bold: entete };
celluleExcel.alignment = {
horizontal: indexColonne === 2 ? "center" : "left",
vertical: "middle"
};
celluleExcel.border = bordures;
});
ligneExcel.commit();
});
feuilleStats.columns.forEach(colonne => {
colonne.width = 24;
});
}
const tableFilieres = document.getElementById("tableResumeLocauxFilieres");
if (tableFilieres && tableFilieres.querySelector("tbody tr")) {
    const feuilleFilieres = classeur.addWorksheet("Locaux par filière");
    [...tableFilieres.querySelectorAll("tr")].forEach((tr, rIdx) => {
        const row = feuilleFilieres.getRow(rIdx + 1);
        [...tr.querySelectorAll("th, td")].forEach((cell, cIdx) => {
            const c = row.getCell(cIdx + 1);
            c.value = cell.innerText.replace(/\s+/g, " ").trim();
            c.font = { name: "Arial", size: 10, bold: rIdx === 0 || cIdx <= 1 };
            c.alignment = { horizontal: cIdx === 0 ? "center" : "left", vertical: "middle", wrapText: true };
            c.border = {
                top: { style: "thin", color: { argb: "FFCBD5E1" } },
                left: { style: "thin", color: { argb: "FFCBD5E1" } },
                bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
                right: { style: "thin", color: { argb: "FFCBD5E1" } }
            };
        });
        row.commit();
    });
    feuilleFilieres.columns = [{ width: 12 }, { width: 26 }, { width: 55 }];
}

    const tableFilieres = document.getElementById("tableResumeLocauxFilieres");
    if (tableFilieres && tableFilieres.querySelector("tbody tr")) {
        const feuilleFilieres = classeur.addWorksheet("Locaux par filière");
        [...tableFilieres.querySelectorAll("tr")].forEach((tr, rIdx) => {
            const row = feuilleFilieres.getRow(rIdx + 1);
            [...tr.querySelectorAll("th, td")].forEach((cell, cIdx) => {
                const c = row.getCell(cIdx + 1);
                c.value = cell.innerText.replace(/\s+/g, " ").trim();
                c.font = { name: "Arial", size: 10, bold: rIdx === 0 || cIdx <= 2 };
                c.alignment = {
                    horizontal: (cIdx === 0 || cIdx === 2) ? "center" : "left",
                    vertical: "middle",
                    wrapText: true
                };
                c.border = {
                    top: { style: "thin", color: { argb: "FFCBD5E1" } },
                    left: { style: "thin", color: { argb: "FFCBD5E1" } },
                    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
                    right: { style: "thin", color: { argb: "FFCBD5E1" } }
                };
                if (rIdx === 0) {
                    c.fill = {
                        type: "pattern",
                        pattern: "solid",
                        fgColor: { argb: "FF163A5F" }
                    };
                    c.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
                }
            });
            row.height = 22;
            row.commit();
        });
        feuilleFilieres.columns = [
            { width: 12 }, // Niveau
            { width: 26 }, // Filière
            { width: 14 }, // Effectif
            { width: 55 }  // Locaux affectés
        ];
    }
    
const nomFichier =
"Bilan_Locaux_" + selectAnneeRecap.value + "" + selectSemestreRecap.value + "" +
selectRegimeRecap.value + "_" + selectSessionRecap.value + ".xlsx";
const contenu = await classeur.xlsx.writeBuffer();
const fichier = new Blob([contenu], {
type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
});
const url = URL.createObjectURL(fichier);
const lien = document.createElement("a");
lien.href = url;
lien.download = nomFichier;
lien.click();
URL.revokeObjectURL(url);
}
function ajouterDateEditionRecap() {
let dateEdition = document.getElementById("dateEditionRecap");
if (!dateEdition) {
dateEdition = document.createElement("p");
dateEdition.id = "dateEditionRecap";
dateEdition.className = "date-edition-recap";
const conteneur = document.getElementById("tableauRecapLocaux");
conteneur?.prepend(dateEdition);
}
const maintenant = new Date();
dateEdition.textContent =
"Date d'édition : " +
maintenant.toLocaleDateString("fr-FR") +
" à " +
maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
function imprimerRecap() {
const tableau = obtenirTableauRecapPourExport();
if (!tableau) return;
ajouterDateEditionRecap();
window.print();
}
function exporterRecapPDF() {
imprimerRecap();
}
// =====================================================
// STYLE — ÉCRAN & IMPRESSION ERGONOMIQUE
// =====================================================
function appliquerStyleRecap() {
if (document.getElementById("styleRecapAgrandi")) return;
const style = document.createElement("style");
style.id = "styleRecapAgrandi";
style.textContent =
".recap-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; margin: 16px 0 20px; }" +
".recap-kpi-card { border-radius: 10px; padding: 14px 16px; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.04); border: 1px solid #cbd5e1; background: #ffffff; }" +
".recap-kpi-titre { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 6px; }" +
".recap-kpi-valeur { font-size: 24px; font-weight: 800; line-height: 1.2; }" +
".recap-kpi-detail { font-size: 12.5px; margin-top: 4px; }" +
".recap-barre-filtres { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; margin-bottom: 14px; padding: 12px 16px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; }" +
".recap-table-card { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; overflow-x: auto; box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05); }" +
".recap-table-bilan { width: 100%; border-collapse: collapse; }" +
".recap-table-bilan thead th { background: #163A5F; color: #ffffff; font-weight: 600; padding: 12px 14px; text-align: center; }" +
".recap-table-bilan tbody tr { border-bottom: 1px solid #e2e8f0; }" +
".recap-table-bilan tbody tr:nth-child(even) { background: #f8fafc; }" +
".recap-table-bilan tbody tr:hover { background: #eff6ff; }" +
".recap-table-bilan td { padding: 10px 14px; vertical-align: middle; }" +
"@media screen { #anneeRecap, #semestreRecap, #regimeRecap, #sessionRecap { font-size: 1.05rem !important; padding: 9px 12px !important; } #statistiquesRecap h4, #tableauRecapLocaux h4 { font-size: 1.35rem; } .recap-table-bilan { font-size: 1.05rem !important; } }" +
"@media print { .recap-barre-filtres, #btnExporterRecapExcel, #btnExporterRecapPDF, #btnImprimerRecap { display: none !important; } .recap-kpi-grid { grid-template-columns: repeat(4, 1fr) !important; gap: 8px !important; } .recap-kpi-card { padding: 8px 10px !important; box-shadow: none !important; } .recap-kpi-valeur { font-size: 16px !important; } .recap-table-card { box-shadow: none !important; } .recap-table-bilan thead th { background: #e2e8f0 !important; color: #0f172a !important; padding: 6px 8px !important; } .recap-table-bilan td { padding: 6px 8px !important; } .recap-barre-progression { display: none !important; } }";
document.head.appendChild(style);
}
// =====================================================
// EXÉCUTION DU CHARGEMENT
// =====================================================
appliquerStyleRecap();
Promise.all([
    chargerCalendriersRecap(),
    chargerMatieresRecap(),
    chargerSessionsRecap(),
    chargerSallesRecap(),
    chargerEffectifsRecap()
]).then(([calendriers, matieres, sessionsFirestore, sallesDisponibles, listeEffectifs]) => {
    const sourceFiltres = sessionsFirestore ?? calendriers;
    initialiserFiltreAnneeRecap(sourceFiltres);

    function actualiserRecapitulatif() {
        afficherRecapitulatifLocaux(calendriers, sallesDisponibles);
        afficherResumeLocauxParFiliere(calendriers, sallesDisponibles, listeEffectifs);
    }

selectAnneeRecap?.addEventListener("change", () => {
initialiserFiltreSemestreRecap(sourceFiltres, selectAnneeRecap.value);
initialiserFiltreRegimeRecap(sourceFiltres, selectAnneeRecap.value, selectSemestreRecap.value);
initialiserFiltreSessionRecap(sourceFiltres, selectAnneeRecap.value, selectSemestreRecap.value, selectRegimeRecap.value);
actualiserRecapitulatif();
});
selectSemestreRecap?.addEventListener("change", () => {
initialiserFiltreRegimeRecap(sourceFiltres, selectAnneeRecap.value, selectSemestreRecap.value);
initialiserFiltreSessionRecap(sourceFiltres, selectAnneeRecap.value, selectSemestreRecap.value, selectRegimeRecap.value);
actualiserRecapitulatif();
});
selectRegimeRecap?.addEventListener("change", () => {
initialiserFiltreSessionRecap(sourceFiltres, selectAnneeRecap.value, selectSemestreRecap.value, selectRegimeRecap.value);
actualiserRecapitulatif();
});
selectSessionRecap?.addEventListener("change", actualiserRecapitulatif);
actualiserRecapitulatif();
});
document.getElementById("btnExporterRecapExcel")?.addEventListener("click", exporterRecapExcel);
document.getElementById("btnExporterRecapPDF")?.addEventListener("click", exporterRecapPDF);
document.getElementById("btnImprimerRecap")?.addEventListener("click", imprimerRecap);
/* =====================================================
DÉBLOCAGE UNIVERSEL DE L'ONGLET RÉCAPITULATIF
===================================================== */
document.addEventListener("click", function (evenement) {
const cible = evenement.target.closest("button, a, [data-section], [data-target]");
if (!cible) return;
const texte = (cible.textContent || "").toLowerCase();
const attr = (
(cible.dataset.section || "") + " " +
(cible.dataset.target || "") + " " +
(cible.getAttribute("href") || "")
).toLowerCase();
if (!attr.includes("recap") && !texte.includes("récapitulatif") && !texte.includes("recapitulatif")) {
return;
}
const sectionRecap = document.getElementById("recap");
if (!sectionRecap) return;
document.querySelectorAll(".section-admin").forEach(section => {
const estRecap = section.id === "recap";
section.style.display = estRecap ? "block" : "none";
section.classList.toggle("active", estRecap);
});
if (typeof window.chargerRecapitulatif === "function") {
window.chargerRecapitulatif();
} else if (typeof chargerRecapitulatif === "function") {
chargerRecapitulatif();
}
}, true);
