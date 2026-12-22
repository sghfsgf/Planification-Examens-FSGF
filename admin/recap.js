// =====================================================
// RÉCAPITULATIF
// - Lecture des calendriers publiés (Firestore, collection "calendriers")
// - Lecture des matières (Firestore, collection "matieres")
// - Filtres : Année universitaire | Semestre | Régime | Session
// - Module "Alertes" (Intégrité, Capacité, Qualité, Statistiques μ/σ)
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

function parserDureeMinutes(cellule) {
    if (typeof cellule?.dureeMinutes === "number" && cellule.dureeMinutes > 0) {
        return cellule.dureeMinutes;
    }
    if (typeof cellule?.duree === "number" && cellule.duree > 0) {
        return cellule.duree <= 10 ? cellule.duree * 60 : cellule.duree;
    }
    const hDeb = String(cellule?.heureDebutAffichage ?? cellule?.heureDebut ?? "").trim();
    const hFin = String(cellule?.heureFinAffichage ?? cellule?.heureFin ?? "").trim();
    const m1 = hDeb.match(/^(\d{1,2})[h:](\d{2})$/i);
    const m2 = hFin.match(/^(\d{1,2})[h:](\d{2})$/i);
    if (m1 && m2) {
        const min1 = Number(m1[1]) * 60 + Number(m1[2]);
        const min2 = Number(m2[1]) * 60 + Number(m2[2]);
        if (min2 > min1) return min2 - min1;
    }
    return 0;
}

function formaterDuree(minutes) {
    if (!minutes || minutes <= 0) return "Durée N/C";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h${String(m).padStart(2, "0")}`;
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
// OUTILS DE LECTURE CHAMPS MATIÈRES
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
// =====================================================
// MODULE ALERTES (INTÉGRITÉ, CAPACITÉ, QUALITÉ, STATS μ/σ)
// =====================================================

let dernieresAlertesRecap = [];

function analyserAlertesSession(calendriersFiltres, matieres, sallesDisponibles, listeEffectifs, criteres) {
    const alertes = [];
    const listeSalles = Array.isArray(sallesDisponibles) ? sallesDisponibles : [];

    const mapCapacites = new Map();
    let capaciteTotaleParc = 0;
    let maxCapaciteAmphi = 0;

    listeSalles.forEach(s => {
        const cle = s.code.replace(/\s+/g, "");
        const cap = Number(s.capacite) || 0;
        mapCapacites.set(cle, { ...s, capacite: cap });
        capaciteTotaleParc += cap;
        if (s.categorie === "amphi" && cap > maxCapaciteAmphi) {
            maxCapaciteAmphi = cap;
        }
    });

    const mapEffectifs = new Map();
    (Array.isArray(listeEffectifs) ? listeEffectifs : []).forEach(e => {
        if (String(e.anneeUniversitaire ?? "").trim() === criteres.annee) {
            const cle = normaliser(e.niveauCode) + "|" + normaliser(e.filiereCode);
            mapEffectifs.set(cle, Number(e.effectif) || 0);
        }
    });

    const occupationParSalleCreneau = new Map();
    const sallesParCreneau = new Map();
    const etudiantsParCreneau = new Map();
    const matieresPlanifieesParFiliere = new Map();

    let nbRepetitionsFiliere = 0;
    let nbRepetitionsMatiere = 0;
    let nbOublisMatiere = 0;

    calendriersFiltres.forEach((cal, idxCal) => {
        const nomCal = cal.titre || cal.nom || ("Calendrier #" + (idxCal + 1) + " (" + (cal.planning?.niveauCode ?? cal.niveauCode ?? "Session") + ")");
        const niveauCal = String(cal.planning?.niveauCode ?? cal.niveauCode ?? "").trim();
        const filieres = Array.isArray(cal.planning?.filieres) ? cal.planning.filieres : [];

        const occurrencesFiliereDansCal = new Map();

        filieres.forEach((filiere, idxFil) => {
            const filiereCode = String(filiere.filiereCode ?? "").trim();
            if (!filiereCode) return;

            const cleFilNorm = normaliser(filiereCode);
            const cleNivFilNorm = normaliser(niveauCal) + "|" + cleFilNorm;
            const cellules = Array.isArray(filiere.cellules) ? filiere.cellules : [];
            const examensOccupes = cellules.filter(c => c.estOccupee === true);

            if (!occurrencesFiliereDansCal.has(cleFilNorm)) {
                occurrencesFiliereDansCal.set(cleFilNorm, []);
            }
            occurrencesFiliereDansCal.get(cleFilNorm).push({
                filiereCode,
                nbExamens: examensOccupes.length,
                index: idxFil + 1
            });

            const rep = Array.isArray(filiere.repartitionLocaux) ? filiere.repartitionLocaux : [];
            const repMap = new Map(rep.map(r => [String(r.codeLocal ?? "").trim().replace(/\s+/g, ""), Number(r.effectif) || 0]));
            let effectifFiliere = mapEffectifs.get(cleNivFilNorm);
            if (effectifFiliere === undefined && rep.length > 0) {
                effectifFiliere = rep.reduce((s, r) => s + (Number(r.effectif) || 0), 0);
            }
            effectifFiliere = Number(effectifFiliere) || 0;

            const amphisBruts = Array.isArray(filiere.amphis) ? filiere.amphis : [];
            const locauxFiliere = [...new Set(amphisBruts.map(l => String(l).trim()).filter(Boolean))];

            const petitesSalles = locauxFiliere.filter(code => {
                const info = mapCapacites.get(code.replace(/\s+/g, ""));
                return info ? info.categorie === "salle" : !/^a\s*\d|^amphi/i.test(code);
            });
            if (petitesSalles.length >= 4 && effectifFiliere > 0 && maxCapaciteAmphi >= effectifFiliere) {
                const moyParSalle = Math.round(effectifFiliere / locauxFiliere.length);
                alertes.push({
                    niveau: "BLEU",
                    famille: "Qualité Affectation",
                    type: "Fragmentation élevée",
                    detail: "La filière " + filiereCode + " (" + effectifFiliere + " étudiants) est éclatée sur " + locauxFiliere.length + " locaux dont " + petitesSalles.length + " salles (moy. " + moyParSalle + " étud./salle), alors qu'un amphithéâtre disponible peut l'accueillir."
                });
            }

            const occurrencesMatiere = new Map();
            if (!matieresPlanifieesParFiliere.has(cleNivFilNorm)) {
                matieresPlanifieesParFiliere.set(cleNivFilNorm, new Set());
            }

            examensOccupes.forEach(cellule => {
                const matiereNom = String(
                    cellule.matiereLibelle || cellule.matiere || cellule.matiereCode || cellule.intitule || "Matière non précisée"
                ).trim();
                const matiereNorm = normaliser(matiereNom);
                const matiereCodeNorm = normaliser(cellule.matiereCode || "");

                matieresPlanifieesParFiliere.get(cleNivFilNorm).add(matiereNorm);
                if (matiereCodeNorm) matieresPlanifieesParFiliere.get(cleNivFilNorm).add(matiereCodeNorm);

                const dateTxt = cellule.dateAffichage || "Date N/C";
                const creneauTxt = (cellule.heureDebutAffichage || "") + "–" + (cellule.heureFinAffichage || "");
                const cleCreneau = dateTxt + "||" + creneauTxt;
                const dureeMin = parserDureeMinutes(cellule);

                const locauxCellule = Array.isArray(cellule.locaux) && cellule.locaux.length > 0
                    ? cellule.locaux.map(l => String(l).trim()).filter(Boolean)
                    : locauxFiliere;

                const descOccurrence = dateTxt + " (" + creneauTxt + ") — Locaux : " + (locauxCellule.join(", ") || "Aucun");
                if (!occurrencesMatiere.has(matiereNorm)) {
                    occurrencesMatiere.set(matiereNorm, { libelle: matiereNom, slots: [] });
                }
                occurrencesMatiere.get(matiereNorm).slots.push(descOccurrence);

                if (!sallesParCreneau.has(cleCreneau)) sallesParCreneau.set(cleCreneau, new Set());
                etudiantsParCreneau.set(cleCreneau, (etudiantsParCreneau.get(cleCreneau) || 0) + effectifFiliere);

                const effectifParLocalDefaut = locauxCellule.length > 0
                    ? Math.round(effectifFiliere / locauxCellule.length)
                    : effectifFiliere;

                locauxCellule.forEach(codeLocal => {
                    const cleLocalNorm = codeLocal.replace(/\s+/g, "");
                    sallesParCreneau.get(cleCreneau).add(cleLocalNorm);

                    const cleSalleCreneau = cleLocalNorm + "||" + cleCreneau;
                    if (!occupationParSalleCreneau.has(cleSalleCreneau)) {
                        const infoSalle = mapCapacites.get(cleLocalNorm);
                        occupationParSalleCreneau.set(cleSalleCreneau, {
                            codeSalle: codeLocal,
                            date: dateTxt,
                            creneau: creneauTxt,
                            effectifTotal: 0,
                            capacite: infoSalle ? infoSalle.capacite : 0,
                            groupes: []
                        });
                    }

                    const effLocal = repMap.has(cleLocalNorm) ? repMap.get(cleLocalNorm) : effectifParLocalDefaut;
                    const bloc = occupationParSalleCreneau.get(cleSalleCreneau);
                    bloc.effectifTotal += effLocal;
                    bloc.groupes.push({
                        filiere: filiereCode,
                        matiere: matiereNom,
                        dureeMin
                    });
                });
            });

            const doublonsMatieres = [];
            occurrencesMatiere.forEach(info => {
                if (info.slots.length > 1) {
                    nbRepetitionsMatiere++;
                    doublonsMatieres.push('"' + info.libelle + '" (' + info.slots.length + " fois : " + info.slots.join(" ; ") + ")");
                }
            });

            if (doublonsMatieres.length > 0) {
                alertes.push({
                    niveau: "ROUGE",
                    famille: "Intégrité Calendrier",
                    type: "Répétition de matière(s)",
                    detail: 'Calendrier "' + nomCal + '" — La filière ' + filiereCode + " comporte " + doublonsMatieres.length + " matière(s) répétée(s) : " + doublonsMatieres.join(" | ") + "."
                });
            }
        });

        occurrencesFiliereDansCal.forEach(liste => {
            if (liste.length > 1) {
                nbRepetitionsFiliere++;
                const nomFiliere = liste[0].filiereCode;
                const resumeOcc = liste
                    .map(o => "Entrée #" + o.index + " (" + o.nbExamens + " épreuve(s))")
                    .join(" vs ");
                alertes.push({
                    niveau: "ROUGE",
                    famille: "Intégrité Calendrier",
                    type: "Répétition de filière",
                    detail: 'Calendrier "' + nomCal + '" — La filière ' + nomFiliere + " apparaît " + liste.length + " fois dans ce même calendrier : " + resumeOcc + "."
                });
            }
        });
    });

    if (Array.isArray(matieres)) {
        const matieresSession = matieres.filter(m =>
            correspondCritere(m, CHAMPS_MATIERES.annee, criteres.annee) &&
            correspondCritere(m, CHAMPS_MATIERES.semestre, criteres.semestre) &&
            correspondCritere(m, CHAMPS_MATIERES.regime, criteres.regime) &&
            correspondCritere(m, CHAMPS_MATIERES.session, criteres.session)
        );

        const manquantesParFiliere = new Map();

        matieresSession.forEach(m => {
            const niv = String(lireChamp(m, CHAMPS_MATIERES.niveau) ?? "").trim();
const fils = valeursTexte(lireChamp(m, CHAMPS_MATIERES.filiere));
const codeM = String(lireChamp(m, CHAMPS_MATIERES.code) ?? "").trim();
const libM = String(lireChamp(m, CHAMPS_MATIERES.libelle) ?? codeM ?? "").trim();
if (!libM) return;
fils.forEach(f => {
const cleNivFil = normaliser(niv) + "|" + normaliser(f);
if (matieresPlanifieesParFiliere.has(cleNivFil)) {
const planifiees = matieresPlanifieesParFiliere.get(cleNivFil);
const estPlanifiee = planifiees.has(normaliser(libM)) || (codeM && planifiees.has(normaliser(codeM)));
if (!estPlanifiee) {
const cleAffichage = niv ? (niv + " - " + f) : f;
if (!manquantesParFiliere.has(cleAffichage)) {
manquantesParFiliere.set(cleAffichage, new Set());
}
manquantesParFiliere.get(cleAffichage).add(libM);
}
}
});
});
manquantesParFiliere.forEach((setMatieres, labelFiliere) => {
nbOublisMatiere += setMatieres.size;
alertes.push({
niveau: "ROUGE",
famille: "Complétude",
type: "Oubli de matière",
detail: "Filière " + labelFiliere + " — " + setMatieres.size + " matière(s) de la maquette non programmée(s) dans le calendrier : " + [...setMatieres].join(", ") + "."
});
});
}
    let nbSallesIdeales = 0;
    let totalSallesEvaluees = 0;

    const sallesParCreneauPourFusion = new Map();
    occupationParSalleCreneau.forEach(bloc => {
        const cleC = bloc.date + "||" + bloc.creneau;
        if (!sallesParCreneauPourFusion.has(cleC)) {
            sallesParCreneauPourFusion.set(cleC, []);
        }
        sallesParCreneauPourFusion.get(cleC).push(bloc);
    });

    const getPrefixeLocal = code => /^a/i.test(String(code ?? "").trim()) ? "Amphi " : "Salle ";

    occupationParSalleCreneau.forEach(bloc => {
        const prefixeLocal = getPrefixeLocal(bloc.codeSalle);

        if (bloc.groupes.length > 1) {
            const dureesDistinctes = [...new Set(bloc.groupes.map(g => g.dureeMin).filter(d => d > 0))];
            if (dureesDistinctes.length > 1) {
                const detailsGroupes = bloc.groupes
                    .map(g => g.filiere + " (" + g.matiere + " : " + formaterDuree(g.dureeMin) + ")")
                    .join(" vs ");
                alertes.push({
                    niveau: "BLEU",
                    famille: "Qualité Affectation",
                    type: "Durées décalées",
                    detail: "Cohabitation en " + prefixeLocal.toLowerCase() + bloc.codeSalle + " le " + bloc.date + " (" + bloc.creneau + ") avec des durées différentes : " + detailsGroupes + "."
                });
            }
        }

        if (bloc.capacite > 0 && bloc.effectifTotal > 0) {
            totalSallesEvaluees++;
            const taux = Math.round((bloc.effectifTotal / bloc.capacite) * 100);
            const listeFil = [...new Set(bloc.groupes.map(g => g.filiere))].join(", ");

            if (taux < 60) {
                const candidats = (sallesParCreneauPourFusion.get(bloc.date + "||" + bloc.creneau) || [])
                    .filter(autre =>
                        autre.codeSalle !== bloc.codeSalle &&
                        autre.capacite > 0 &&
                        (autre.effectifTotal + bloc.effectifTotal) <= autre.capacite
                    )
                    .sort((a, b) => {
                        const tauxA = (a.effectifTotal + bloc.effectifTotal) / a.capacite;
                        const tauxB = (b.effectifTotal + bloc.effectifTotal) / b.capacite;
                        return tauxB - tauxA;
                    });

                let conseilAction = "Regroupement ou local plus petit conseillé.";
                if (candidats.length > 0) {
                    const meilleur = candidats[0];
                    const prefAutre = getPrefixeLocal(meilleur.codeSalle);
                    const filAutre = [...new Set(meilleur.groupes.map(g => g.filiere))].join(", ");
                    const totalFusion = meilleur.effectifTotal + bloc.effectifTotal;
                    const tauxFusion = Math.round((totalFusion / meilleur.capacite) * 100);

                    conseilAction = "Suggestion : fusionner avec " + filAutre + " (en " + prefAutre + meilleur.codeSalle + ", " + meilleur.effectifTotal + "/" + meilleur.capacite + " places) → total " + totalFusion + "/" + meilleur.capacite + " places (" + tauxFusion + "%).";
                }

                alertes.push({
                    niveau: "ROUGE",
                    famille: "Capacité & Flux",
                    type: "Sous-exploitation (< 60 %)",
                    detail: prefixeLocal + bloc.codeSalle + " (" + bloc.date + ", " + bloc.creneau + ") occupé(e) à " + taux + "% (" + bloc.effectifTotal + "/" + bloc.capacite + " places — " + listeFil + "). " + conseilAction
                });
            } else if (taux >= 60 && taux < 75) {
                alertes.push({
                    niveau: "BLEU",
                    famille: "Capacité & Flux",
                    type: "Occupation modérée (60 % – 75 %)",
                    detail: prefixeLocal + bloc.codeSalle + " (" + bloc.date + ", " + bloc.creneau + ") occupé(e) à " + taux + "% (" + bloc.effectifTotal + "/" + bloc.capacite + " places — " + listeFil + ")."
                });
            } else if (taux >= 75 && taux <= 90) {
                nbSallesIdeales++;
            }
        }
    });

const comptesLocauxParCreneau = [];
sallesParCreneau.forEach((setLocaux, cleCreneau) => {
const [dateTxt, creneauTxt] = cleCreneau.split("||");
const nbLocaux = setLocaux.size;
const nbEtudiants = etudiantsParCreneau.get(cleCreneau) || 0;
comptesLocauxParCreneau.push({ cleCreneau, dateTxt, creneauTxt, nbLocaux, nbEtudiants });
if (capaciteTotaleParc > 0 && nbEtudiants > 0) {
const tauxParc = Math.round((nbEtudiants / capaciteTotaleParc) * 100);
if (tauxParc > 90) {
alertes.push({
niveau: "ROUGE",
famille: "Capacité & Flux",
type: "Saturation du parc (> 90 %)",
detail: "Créneau du " + dateTxt + " (" + creneauTxt + ") : " + tauxParc + "% de la capacité totale de la FSGF mobilisée (" + nbEtudiants + "/" + capaciteTotaleParc + " places)."
});
}
}
});
let mu = 0;
let sigma = 0;
let nbCreneauxLisses = 0;
if (comptesLocauxParCreneau.length > 0) {
const valeurs = comptesLocauxParCreneau.map(c => c.nbLocaux);
mu = valeurs.reduce((s, v) => s + v, 0) / valeurs.length;
const variance = valeurs.reduce((s, v) => s + Math.pow(v - mu, 2), 0) / valeurs.length;
sigma = Math.sqrt(variance);
const seuilTension = mu + sigma;
const seuilPic = mu + 2 * sigma;
comptesLocauxParCreneau.forEach(c => {
if (sigma > 0 && c.nbLocaux > seuilPic) {
alertes.push({
niveau: "ROUGE",
famille: "Statistique",
type: "Pic de mobilisation (> μ + 2σ)",
detail: "Créneau du " + c.dateTxt + " (" + c.creneauTxt + ") : " + c.nbLocaux + " locaux ouverts, dépassant le seuil critique μ + 2σ (" + seuilPic.toFixed(1) + " locaux ; μ=" + mu.toFixed(1) + ", σ=" + sigma.toFixed(1) + ")."
});
} else if (sigma > 0 && c.nbLocaux > seuilTension) {
alertes.push({
niveau: "BLEU",
famille: "Statistique",
type: "Tension ressources (μ + σ à μ + 2σ)",
detail: "Créneau du " + c.dateTxt + " (" + c.creneauTxt + ") : " + c.nbLocaux + " locaux ouverts (entre μ + σ = " + seuilTension.toFixed(1) + " et μ + 2σ = " + seuilPic.toFixed(1) + "). Vigilance sur la surveillance."
});
} else {
nbCreneauxLisses++;
}
});
}
if (nbRepetitionsFiliere === 0 && nbRepetitionsMatiere === 0 && nbOublisMatiere === 0 && calendriersFiltres.length > 0) {
alertes.push({
niveau: "VERT",
famille: "Validation",
type: "Intégrité vérifiée",
detail: "Aucune répétition de filière, aucun doublon de matière et aucun oubli par rapport à la maquette du semestre."
});
}
if (nbSallesIdeales > 0) {
alertes.push({
niveau: "VERT",
famille: "Validation",
type: "Remplissage idéal (75 % – 90 %)",
detail: nbSallesIdeales + " affectation(s) salle/créneau sur " + totalSallesEvaluees + " atteignent un taux d'occupation optimal entre 75% et 90%."
});
}
if (comptesLocauxParCreneau.length > 0 && nbCreneauxLisses === comptesLocauxParCreneau.length) {
alertes.push({
niveau: "VERT",
famille: "Validation",
type: "Charge lissée (μ ± σ)",
detail: "Tous les créneaux (" + comptesLocauxParCreneau.length + ") respectent l'équilibre statistique (moyenne μ = " + mu.toFixed(1) + " locaux/créneau, écart-type σ = " + sigma.toFixed(1) + ")."
});
}
const totalCreneauxSession = sallesParCreneau.size;
const creneauxParLocalUniquement = new Map();

occupationParSalleCreneau.forEach(bloc => {
    const cleNorm = bloc.codeSalle.replace(/\s+/g, "");
    const info = mapCapacites.get(cleNorm);
    const estAmphi = info ? info.categorie === "amphi" : /^a\s*\d|^amphi/i.test(bloc.codeSalle);
    const categorie = estAmphi ? "amphi" : "salle";

    if (!creneauxParLocalUniquement.has(cleNorm)) {
        creneauxParLocalUniquement.set(cleNorm, {
            code: bloc.codeSalle,
            categorie,
            capacite: info ? info.capacite : 0,
            creneaux: new Set()
        });
    }
    creneauxParLocalUniquement.get(cleNorm).creneaux.add(bloc.date + "||" + bloc.creneau);
});

["amphi", "salle"].forEach(categorieCible => {
    const listeLocauxCat = Array.from(creneauxParLocalUniquement.values())
        .filter(l => l.categorie === categorieCible)
        .sort((a, b) =>
            a.code.replace(/\s+/g, "").localeCompare(b.code.replace(/\s+/g, ""), "fr", { numeric: true })
        );

    const pairesComplementaires = [];
    for (let i = 0; i < listeLocauxCat.length; i++) {
        for (let j = i + 1; j < listeLocauxCat.length; j++) {
            const lA = listeLocauxCat[i];
            const lB = listeLocauxCat[j];

            let chevauchement = false;
            for (const cr of lA.creneaux) {
                if (lB.creneaux.has(cr)) {
                    chevauchement = true;
                    break;
                }
            }

            if (!chevauchement) {
                const totalComb = lA.creneaux.size + lB.creneaux.size;
                const libresRestants = Math.max(0, totalCreneauxSession - totalComb);
                pairesComplementaires.push({
                    lA,
                    lB,
                    totalComb,
                    libresRestants
                });
            }
        }
    }

    pairesComplementaires.sort((p1, p2) => p2.totalComb - p1.totalComb);

    const nomType = categorieCible === "amphi" ? "Amphi" : "Salle";
    const typeAlerte = categorieCible === "amphi"
        ? "Amphis complémentaires (0 conflit)"
        : "Salles complémentaires (0 conflit)";

    pairesComplementaires.forEach(paire => {
        const capA = paire.lA.capacite > 0 ? " (" + paire.lA.capacite + " pl.)" : "";
        const capB = paire.lB.capacite > 0 ? " (" + paire.lB.capacite + " pl.)" : "";
        alertes.push({
            niveau: "JAUNE",
            famille: "Optimisation Locaux",
            type: typeAlerte,
            detail:
                nomType + " " + paire.lA.code + capA + " [" + paire.lA.creneaux.size + " créneau(x)] et " +
                nomType + " " + paire.lB.code + capB + " [" + paire.lB.creneaux.size + " créneau(x)] ne se chevauchent jamais : " +
                "leur fusion libère 1 " + nomType.toLowerCase() + " complet(e) (occupation combinée : " + paire.totalComb + "/" + totalCreneauxSession + " créneaux, " + paire.libresRestants + " libre(s))."
        });
    });
});

const nbPairesComplementaires = alertes.filter(a => a.niveau === "JAUNE").length;
if (nbPairesComplementaires === 0 && totalCreneauxSession > 0) {
    alertes.push({
        niveau: "JAUNE",
        famille: "Optimisation Locaux",
        type: "Locaux complémentaires (0 conflit)",
        detail: "Aucune paire de salles ou d'amphis fusionnable détectée : chaque local exploité possède des créneaux propres non redondants."
    });
}

const ordreNiveau = { JAUNE: 0, ROUGE: 1, BLEU: 2, VERT: 3 };
alertes.sort((a, b) => ordreNiveau[a.niveau] - ordreNiveau[b.niveau]);
return {
alertes,
stats: {
mu: Number(mu.toFixed(2)),
sigma: Number(sigma.toFixed(2)),
nbJaunes: nbPairesComplementaires,
nbRouges: alertes.filter(a => a.niveau === "ROUGE").length,
nbBleus: alertes.filter(a => a.niveau === "BLEU").length,
nbVerts: alertes.filter(a => a.niveau === "VERT").length
}
};

}
function afficherAlertesRecap(calendriers, matieres, sallesDisponibles, listeEffectifs) {
const conteneurLocaux = document.getElementById("tableauRecapLocaux");
if (!conteneurLocaux) return;
let zoneAlertes = document.getElementById("zoneAlertesRecap");
if (!zoneAlertes) {
zoneAlertes = document.createElement("div");
zoneAlertes.id = "zoneAlertesRecap";
zoneAlertes.style.margin = "18px 0 24px 0";
conteneurLocaux.parentNode.insertBefore(zoneAlertes, conteneurLocaux);
}
if (!document.getElementById("styleAlertesRecapFSGF")) {
const style = document.createElement("style");
style.id = "styleAlertesRecapFSGF";
style.textContent =
".pastille-alerte { display: inline-block; width: 13px; height: 13px; border-radius: 50%; vertical-align: middle; margin-right: 7px; }" +
".pastille-JAUNE { background-color: #eab308; box-shadow: 0 0 7px rgba(234, 179, 8, 0.85); }" +
".pastille-ROUGE { background-color: #ef4444; box-shadow: 0 0 7px rgba(239, 68, 68, 0.75); }" +
".pastille-BLEU  { background-color: #3b82f6; box-shadow: 0 0 7px rgba(59, 130, 246, 0.75); }" +
".pastille-VERT  { background-color: #22c55e; box-shadow: 0 0 7px rgba(34, 197, 94, 0.75); }" +
".btn-filtre-alerte { display: inline-flex; align-items: center; gap: 6px; padding: 6px 13px; border-radius: 20px; border: 1px solid #cbd5e1; background: #ffffff; font-size: 13.5px; font-weight: 700; cursor: pointer; transition: all 0.15s ease; }" +
".btn-filtre-alerte:hover { background: #f1f5f9; }" +
".btn-filtre-alerte.actif { border-color: #163A5F; background: #163A5F; color: #ffffff; }" +
"#tableAlertesRecap { width: 100%; border-collapse: collapse; background: #ffffff; font-size: 14px; }" +
"#tableAlertesRecap thead th { background: #163A5F; color: #ffffff; padding: 10px 14px; border: 1px solid #64748b; text-align: left; }" +
"#tableAlertesRecap td { padding: 9px 14px; border: 1px solid #cbd5e1; vertical-align: middle; }" +
"#tableAlertesRecap tbody tr:nth-child(even) { background-color: #f8fafc; }";
document.head.appendChild(style);
}

const annee = selectAnneeRecap?.value;
const semestre = selectSemestreRecap?.value;
const regime = selectRegimeRecap?.value;
const session = selectSessionRecap?.value;
zoneAlertes.innerHTML = "";
dernieresAlertesRecap = [];
if (!annee || !semestre || !regime || !session) return;
const calendriersFiltres = calendriers.filter(c =>
c.anneeUniversitaire === annee &&
c.semestreCode === semestre &&
c.regimeCode === regime &&
c.sessionCode === session &&
c.statut === "publie"
);
if (calendriersFiltres.length === 0) return;
const { alertes, stats } = analyserAlertesSession(
calendriersFiltres,
matieres,
sallesDisponibles,
listeEffectifs,
{ annee, semestre, regime, session }
);
dernieresAlertesRecap = alertes;
const header = document.createElement("div");
header.style.cssText = "display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px;";
const titre = document.createElement("h4");
titre.textContent = "🚨 Alertes";
titre.style.cssText = "margin:0; color:#163A5F; font-size:1.3rem;";
header.appendChild(titre);
const badgeStats = document.createElement("span");
badgeStats.style.cssText = "background:#f1f5f9; color:#334155; border:1px solid #cbd5e1; padding:5px 12px; border-radius:6px; font-size:13px; font-weight:600;";
badgeStats.textContent = "Statistiques créneaux : Moyenne μ = " + stats.mu + " locaux | Écart-type σ = " + stats.sigma;
header.appendChild(badgeStats);
zoneAlertes.appendChild(header);
const barreFiltres = document.createElement("div");
barreFiltres.className = "no-print";
barreFiltres.style.cssText = "display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:12px; padding:10px 14px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px;";
const boutons = [
{ filtre: "TOUS", label: "Toutes (" + alertes.length + ")", pastille: null },
{ filtre: "JAUNE", label: "Libres (" + stats.nbJaunes + ")", pastille: "JAUNE" },
{ filtre: "ROUGE", label: "Critiques (" + stats.nbRouges + ")", pastille: "ROUGE" },
{ filtre: "BLEU", label: "À surveiller (" + stats.nbBleus + ")", pastille: "BLEU" },
{ filtre: "VERT", label: "Optimales (" + stats.nbVerts + ")", pastille: "VERT" }
];
boutons.forEach((b, idx) => {
const btn = document.createElement("button");
btn.type = "button";
btn.className = "btn-filtre-alerte" + (idx === 0 ? " actif" : "");
btn.dataset.filtre = b.filtre;
if (b.pastille) {
const dot = document.createElement("span");
dot.className = "pastille-alerte pastille-" + b.pastille;
dot.style.marginRight = "0";
btn.appendChild(dot);
}
btn.appendChild(document.createTextNode(b.label));
barreFiltres.appendChild(btn);
});
zoneAlertes.appendChild(barreFiltres);
const wrapper = document.createElement("div");
wrapper.style.cssText = "overflow-x:auto; border-radius:8px; border:1px solid #94a3b8; box-shadow:0 2px 6px rgba(15,23,42,0.05);";
const table = document.createElement("table");
table.id = "tableAlertesRecap";
const thead = document.createElement("thead");
const trHead = document.createElement("tr");
[
{ txt: "Niveau", w: "130px" },
{ txt: "Famille", w: "175px" },
{ txt: "Type d'alerte", w: "220px" },
{ txt: "Détails et diagnostic", w: "" }
].forEach(col => {
const th = document.createElement("th");
th.textContent = col.txt;
if (col.w) th.style.width = col.w;
trHead.appendChild(th);
});
thead.appendChild(trHead);
table.appendChild(thead);
const tbody = document.createElement("tbody");
const libellesNiveau = { JAUNE: "Libres", ROUGE: "Critique", BLEU: "Attention", VERT: "Optimal" };
const stylesBadge = {
JAUNE: { bg: "#fef9c3", color: "#854d0e" },
ROUGE: { bg: "#fee2e2", color: "#991b1b" },
BLEU: { bg: "#dbeafe", color: "#1e40af" },
VERT: { bg: "#dcfce7", color: "#166534" }
};
alertes.forEach(alerte => {
const tr = document.createElement("tr");
tr.dataset.niveau = alerte.niveau;
const tdNiv = document.createElement("td");
tdNiv.style.fontWeight = "700";
const spanBadge = document.createElement("span");
spanBadge.style.cssText = "display:inline-flex; align-items:center; padding:3px 10px; border-radius:12px; font-size:12.5px; background:" + stylesBadge[alerte.niveau].bg + "; color:" + stylesBadge[alerte.niveau].color + ";";
const dot = document.createElement("span");
dot.className = "pastille-alerte pastille-" + alerte.niveau;
spanBadge.appendChild(dot);
spanBadge.appendChild(document.createTextNode(libellesNiveau[alerte.niveau]));
tdNiv.appendChild(spanBadge);
const tdFam = document.createElement("td");
tdFam.style.cssText = "font-weight:600; color:#475569;";
tdFam.textContent = alerte.famille;
const tdType = document.createElement("td");
tdType.style.cssText = "font-weight:700; color:#0f172a;";
tdType.textContent = alerte.type;
const tdDet = document.createElement("td");
tdDet.style.color = "#1e293b";
tdDet.textContent = alerte.detail;
tr.appendChild(tdNiv);
tr.appendChild(tdFam);
tr.appendChild(tdType);
tr.appendChild(tdDet);
tbody.appendChild(tr);
});
table.appendChild(tbody);
wrapper.appendChild(table);
zoneAlertes.appendChild(wrapper);
barreFiltres.querySelectorAll(".btn-filtre-alerte").forEach(btn => {
btn.addEventListener("click", () => {
barreFiltres.querySelectorAll(".btn-filtre-alerte").forEach(b => b.classList.remove("actif"));
btn.classList.add("actif");
const cible = btn.dataset.filtre;
tbody.querySelectorAll("tr").forEach(tr => {
tr.style.display = (cible === "TOUS" || tr.dataset.niveau === cible) ? "" : "none";
});
});
});
}
// =====================================================
// BILAN D'UTILISATION PAR LOCAL (5 COLONNES : PALMARÈS)
// =====================================================
function afficherRecapitulatifLocaux(calendriers, sallesDisponibles) {
const listeSalles = Array.isArray(sallesDisponibles) ? sallesDisponibles : [];
const conteneur = document.getElementById("tableauRecapLocaux");
if (!conteneur) return;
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
const mapInfosSalles = new Map();
listeSalles.forEach(function (s) {
mapInfosSalles.set(s.code.replace(/\s+/g, ""), s);
});
const occupations = [];
const creneauxSession = new Set();
for (const calendrier of calendriersFiltres) {
const filieres = Array.isArray(calendrier.planning?.filieres)
? calendrier.planning.filieres
: [];
for (const filiere of filieres) {
const amphisBruts = Array.isArray(filiere.amphis)
? filiere.amphis
: [];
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
: [];
for (const cellule of cellules) {
const dateTxt = cellule.dateAffichage || "";
const creneauTxt = (cellule.heureDebutAffichage || "") + "–" + (cellule.heureFinAffichage || "");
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
infoTri.textContent = bilanLocaux.length + " local/aux · " + totalCreneaux + " créneaux";
barreTitre.appendChild(infoTri);
conteneur.appendChild(barreTitre);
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
const tdOccupes = document.createElement("td");
tdOccupes.textContent = local.nbOccupes + " parmi " + totalCreneaux;
tr.appendChild(tdOccupes);
const tdLibres = document.createElement("td");
tdLibres.textContent = String(local.nbLibres);
tr.appendChild(tdLibres);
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
const tdEtat = document.createElement("td");
tdEtat.style.cssText = "font-weight:700; background-color:" + local.bgEtat + "; color:" + local.colorEtat + ";";
tdEtat.textContent = local.etatLibelle;
tr.appendChild(tdEtat);
tbody.appendChild(tr);
});
table.appendChild(tbody);
wrapper.appendChild(table);
conteneur.appendChild(wrapper);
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
// =====================================================

function trierLocauxParBloc(listeLocaux, mapInfosSalles) {
    function rangBloc(code) {
        const clean = String(code ?? "").trim().toUpperCase();
        const info = mapInfosSalles.get(clean.replace(/\s+/g, ""));
        const estAmphi = info ? info.categorie === "amphi" : /^A\s*\d|^AMPHI/i.test(clean);

        if (estAmphi) return 0;
        if (/^I\b|^I[\s\-_0-9]/i.test(clean)) return 1;
        if (/^J\b|^J[\s\-_0-9]/i.test(clean)) return 2;
        if (/^K\b|^K[\s\-_0-9]/i.test(clean)) return 3;
        return 4;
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
    const trHead = document.createElement("tr");
    [
        { txt: "Niveau", align: "center", width: "100px" },
        { txt: "Filière", align: "left", width: "210px" },
        { txt: "Effectif", align: "center", width: "110px" },
        { txt: "Locaux affectés (Amphis → Bloc I → Bloc J → Bloc K)", align: "left", width: "" }
    ].forEach(col => {
        const th = document.createElement("th");
        th.textContent = col.txt;
        th.style.cssText = "background:#163A5F; color:#ffffff; padding:11px 14px; border:1px solid #64748b; text-align:" + col.align + ";" + (col.width ? " width:" + col.width + ";" : "");
        trHead.appendChild(th);
    });
    thead.appendChild(trHead);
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
            tdLoc.innerHTML = '<span style="color:#94a3b8; font-style:italic;">Aucun local affecté</span>';
        } else {
            tdLoc.innerHTML = item.locaux.map(code => {
                const cleNorm = code.replace(/\s+/g, "");
                const info = mapInfosSalles.get(cleNorm);
                const estAmphi = info ? info.categorie === "amphi" : /^A\s*\d|^AMPHI/i.test(code);
                const eff = item.repMap.get(cleNorm);
                const label = eff ? (echapperHTML(code) + " (" + eff + ")") : echapperHTML(code);
                const bg = estAmphi ? "#dbeafe" : "#f1f5f9";
                const border = estAmphi ? "#93c5fd" : "#cbd5e1";
                const color = estAmphi ? "#1e40af" : "#0f172a";

                return '<span style="display:inline-block; margin:2px 6px 2px 0; padding:3px 10px; border-radius:12px; background:' + bg + '; border:1px solid ' + border + '; color:' + color + '; font-weight:600; font-size:13px;">' + label + '</span>';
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
feuille.eachRow(ligne => { ligne.height = 24; });
feuille.views = [{ state: "frozen", xSplit: 1, ySplit: 1 }];
feuille.autoFilter = {
from: { row: 1, column: 1 },
to: { row: 1, column: feuille.columnCount }
};
// Onglet Alertes dans l'export Excel
if (dernieresAlertesRecap.length > 0) {
const feuilleAlertes = classeur.addWorksheet("Alertes");
const libelles = { ROUGE: "Critique", BLEU: "Attention", VERT: "Optimal" };
const couleursFill = { ROUGE: "FFFEE2E2", BLEU: "FFDBEAFE", VERT: "FFDCFCE7" };
const entete = feuilleAlertes.getRow(1);
["Niveau", "Famille", "Type d'alerte", "Détails et diagnostic"].forEach((txt, idx) => {
const c = entete.getCell(idx + 1);
c.value = txt;
c.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF163A5F" } };
c.alignment = { horizontal: idx === 0 ? "center" : "left", vertical: "middle" };
});
entete.height = 24;
entete.commit();
dernieresAlertesRecap.forEach((al, idx) => {
const row = feuilleAlertes.getRow(idx + 2);
const vals = [libelles[al.niveau], al.famille, al.type, al.detail];
vals.forEach((v, cIdx) => {
const c = row.getCell(cIdx + 1);
c.value = v;
c.font = { name: "Arial", size: 10, bold: cIdx === 0 || cIdx === 2 };
c.alignment = { horizontal: cIdx === 0 ? "center" : "left", vertical: "middle", wrapText: true };
c.border = {
top: { style: "thin", color: { argb: "FFCBD5E1" } },
left: { style: "thin", color: { argb: "FFCBD5E1" } },
bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
right: { style: "thin", color: { argb: "FFCBD5E1" } }
};
if (cIdx === 0) {
c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: couleursFill[al.niveau] } };
}
});
row.height = 28;
row.commit();
});
feuilleAlertes.columns = [
{ width: 14 },
{ width: 22 },
{ width: 28 },
{ width: 85 }
];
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
{ width: 12 },
{ width: 26 },
{ width: 14 },
{ width: 55 }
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
afficherAlertesRecap(calendriers, matieres, sallesDisponibles, listeEffectifs);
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
