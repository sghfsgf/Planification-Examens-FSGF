// =====================================================
// CONTRÔLE DU PLANNING DES EXAMENS (avec support 1.5H / 2H / 3H)
// =====================================================

(function () {
    "use strict";

    function creerJournal(silencieux) {
        const muet = function () {};
        if (silencieux) {
            return { log: muet, warn: muet, error: muet };
        }
        return {
            log: console.log.bind(console),
            warn: console.warn.bind(console),
            error: console.error.bind(console)
        };
    }

    function normaliserLibelle(valeur) {
        return String(valeur ?? "").trim().replace(/\s+/g, " ");
    }

    function jourCivilStrict(valeur) {
        try {
            let date;
            if (valeur instanceof Date) {
                date = valeur;
            } else if (valeur && typeof valeur.toDate === "function") {
                date = valeur.toDate();
            } else if (valeur && Number.isInteger(valeur.seconds)) {
                date = new Date(valeur.seconds * 1000 + (valeur.nanoseconds ?? 0) / 1e6);
            } else if (typeof valeur === "string") {
                const m = valeur.trim().match(
                    /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/
                );
                if (!m) return null;
                const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
                const verif = new Date(0);
                verif.setUTCFullYear(y, mo - 1, d);
                verif.setUTCHours(0, 0, 0, 0);
                if (verif.getUTCFullYear() !== y || verif.getUTCMonth() !== mo - 1 || verif.getUTCDate() !== d) {
                    return null;
                }
                if (!m[4]) return m[1] + "-" + m[2] + "-" + m[3];
                date = new Date(valeur.trim());
            } else {
                return null;
            }

            if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return null;

            return (
                String(date.getFullYear()).padStart(4, "0") + "-" +
                String(date.getMonth() + 1).padStart(2, "0") + "-" +
                String(date.getDate()).padStart(2, "0")
            );
        } catch (_) {
            return null;
        }
    }

    function jourCivilCellule(cellule) {
        if (!cellule) return null;
        if (typeof cellule.dateAffichage === "string") {
            const mFR = cellule.dateAffichage.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
            if (mFR) {
                return mFR[3] + "-" + mFR[2].padStart(2, "0") + "-" + mFR[1].padStart(2, "0");
            }
        }
        return jourCivilStrict(cellule.date);
    }

    function lireCreneauStrict(valeur) {
        if (valeur == null || valeur === "" || typeof valeur === "boolean") return null;
        const n = Number(valeur);
        return Number.isInteger(n) && n > 0 ? n : null;
    }

    function creerAnomalie(type, bloquant, message, details) {
        return { type, bloquant, message, details: details ?? null };
    }

    const GRILLE_3_CRENEAUX = [
        { creneauOrdre: 1, heureDebut: "08:00", heureFin: "10:00" },
        { creneauOrdre: 2, heureDebut: "10:30", heureFin: "12:30" },
        { creneauOrdre: 3, heureDebut: "14:00", heureFin: "16:00" }
    ];

    const GRILLE_2_CRENEAUX = GRILLE_3_CRENEAUX.slice(0, 2);

    let grilles = {
        DS_S1: GRILLE_3_CRENEAUX,
        PRINCIPALE_S1: GRILLE_3_CRENEAUX,
        RATTRAPAGE_S1: GRILLE_2_CRENEAUX,
        DS_S2: GRILLE_3_CRENEAUX,
        PRINCIPALE_S2: GRILLE_2_CRENEAUX,
        RATTRAPAGE_S2: GRILLE_2_CRENEAUX
    };

    function definirGrilles(source) {
        const nouvelles = {};
        const ajouter = function (code, ligne) {
            const session = String(code ?? "").trim();
            const ordre = lireCreneauStrict(ligne && ligne.creneauOrdre);
            if (!session || ordre === null) {
                throw new Error("Ligne de grille invalide : " + JSON.stringify(ligne));
            }
            if (!nouvelles[session]) nouvelles[session] = [];
            if (nouvelles[session].some(l => l.creneauOrdre === ordre)) {
                throw new Error("Créneau dupliqué dans la grille " + session + " : " + ordre);
            }
            nouvelles[session].push({
                creneauOrdre: ordre,
                heureDebut: String(ligne.heureDebutAffichage ?? ligne.heureDebut ?? "").trim(),
                heureFin: String(ligne.heureFinAffichage ?? ligne.heureFin ?? "").trim()
            });
        };

        if (Array.isArray(source)) {
            source.forEach(ligne => ajouter(ligne && ligne.sessionCode, ligne));
        } else if (source && typeof source === "object") {
            Object.entries(source).forEach(function ([code, liste]) {
                if (!Array.isArray(liste)) throw new Error("Grille invalide pour " + code);
                liste.forEach(ligne => ajouter(code, ligne));
            });
        } else {
            throw new Error("Format de grilles non pris en charge.");
        }

        Object.values(nouvelles).forEach(liste =>
            liste.sort((a, b) => a.creneauOrdre - b.creneauOrdre)
        );
        grilles = nouvelles;
    }

    function lireGrilles() {
        return JSON.parse(JSON.stringify(grilles));
    }

    function minutesDepuisHeure(valeur) {
        const m = String(valeur ?? "").match(/(\d{1,2})\s*[:hH]\s*(\d{2})/);
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    }

    // =====================================================
    // 1. Vérifier que toutes les matières prévues sont placées
    // =====================================================
    function verifierMatieresPlacees(planning, options = {}) {
        if (!planning) {
            return { valide: false, totalPrevu: 0, totalPlace: 0, matieresManquantes: [], matieresNonPrevues: [] };
        }

        const cle = (filiereCode, libelle) => filiereCode + "|" + normaliserLibelle(libelle);
        const matieresPrevues = [];

        (planning.matieresCommunes || []).forEach(function (matiere) {
            (matiere.filieres || []).forEach(function (filiereCode) {
                matieresPrevues.push({ filiereCode, matiereLibelle: matiere.matiereLibelle });
            });
        });

        (planning.matieresSpecifiques || []).forEach(function (matiere) {
            matieresPrevues.push({ filiereCode: matiere.filiereCode, matiereLibelle: matiere.matiereLibelle });
        });

        const matieresPlacees = [];
        (planning.filieres || []).forEach(function (filiere) {
            (filiere.cellules || []).forEach(function (cellule) {
                if (cellule.estOccupee !== true || !cellule.matiereLibelle || cellule.estProlongation3h === true) {
                    return;
                }
                matieresPlacees.push({ filiereCode: filiere.filiereCode, matiereLibelle: cellule.matiereLibelle });
            });
        });

        const clesPrevues = new Set(matieresPrevues.map(m => cle(m.filiereCode, m.matiereLibelle)));
        const clesPlacees = new Set(matieresPlacees.map(m => cle(m.filiereCode, m.matiereLibelle)));

        const matieresManquantes = matieresPrevues.filter(m => !clesPlacees.has(cle(m.filiereCode, m.matiereLibelle)));
        const matieresNonPrevues = matieresPlacees.filter(m => !clesPrevues.has(cle(m.filiereCode, m.matiereLibelle)));

        return {
            valide: matieresManquantes.length === 0 && matieresNonPrevues.length === 0,
            totalPrevu: matieresPrevues.length,
            totalPlace: matieresPlacees.length,
            matieresManquantes,
            matieresNonPrevues
        };
    }

    // =====================================================
    // 2. Vérifier les doublons de matières par filière
    // =====================================================
    function verifierDoublonsMatieres(planning, options = {}) {
        if (!planning) return { valide: false, doublons: [] };

        const occurrences = new Map();
        (planning.filieres || []).forEach(function (filiere) {
            (filiere.cellules || []).forEach(function (cellule) {
                if (!cellule.estOccupee || !cellule.matiereLibelle || cellule.estProlongation3h === true) {
                    return;
                }
                const libelle = normaliserLibelle(cellule.matiereLibelle);
                const cle = filiere.filiereCode + "|" + libelle;
                if (!occurrences.has(cle)) {
                    occurrences.set(cle, { filiereCode: filiere.filiereCode, matiereLibelle: libelle, nombre: 0 });
                }
                occurrences.get(cle).nombre++;
            });
        });

        const doublons = [...occurrences.values()].filter(o => o.nombre > 1);
        return { valide: doublons.length === 0, doublons };
    }

    // =====================================================
    // 3. Vérifier le placement des matières communes
    // =====================================================
    function verifierMatieresCommunes(planning, options = {}) {
        if (!planning) return { valide: false, erreurs: [] };

        const erreurs = [];
        (planning.matieresCommunes || []).forEach(function (matiereCommune) {
            const matiereLibelle = normaliserLibelle(matiereCommune.matiereLibelle);
            const filieres = matiereCommune.filieres || [];
            const placements = [];

            filieres.forEach(function (filiereCode) {
                const filiere = (planning.filieres || []).find(f => f.filiereCode === filiereCode);
                if (!filiere) {
                    erreurs.push({ matiereLibelle, filiereCode, erreur: "Filière introuvable dans le planning" });
                    return;
                }

                const cellules = (filiere.cellules || []).filter(
                    c => c.estOccupee === true && c.estProlongation3h !== true && normaliserLibelle(c.matiereLibelle) === matiereLibelle
);
if (cellules.length === 0) {
erreurs.push({ matiereLibelle, filiereCode, erreur: "Matière commune non placée" });
return;
}
if (cellules.length > 1) {
erreurs.push({ matiereLibelle, filiereCode, erreur: "Matière commune présente plusieurs fois" });
return;
}
const cellule = cellules[0];
const date = jourCivilCellule(cellule);
const creneau = lireCreneauStrict(cellule.creneauOrdre);
if (date === null || creneau === null) {
erreurs.push({ matiereLibelle, filiereCode, erreur: "Date ou créneau invalide" });
return;
}
placements.push({ filiereCode, date, creneauOrdre: creneau, dateAffichage: cellule.dateAffichage });
});
if (placements.length !== filieres.length || placements.length === 0) return;
const premier = placements[0];
placements.forEach(function (placement) {
if (placement.date !== premier.date || placement.creneauOrdre !== premier.creneauOrdre) {
erreurs.push({
matiereLibelle,
filiereCode: placement.filiereCode,
erreur: "La matière commune n'est pas placée au même jour/créneau",
dateAttendue: premier.dateAffichage,
creneauAttendu: premier.creneauOrdre,
dateTrouvee: placement.dateAffichage,
creneauTrouve: placement.creneauOrdre
});
}
});
});
(planning.filieres || []).forEach(function (filiere) {
const communesParDate = new Map();
(filiere.cellules || []).forEach(function (cellule) {
if (cellule.estOccupee === true && cellule.estCommune === true && cellule.estProlongation3h !== true) {
const d = jourCivilCellule(cellule);
if (!communesParDate.has(d)) communesParDate.set(d, []);
communesParDate.get(d).push(normaliserLibelle(cellule.matiereLibelle));
}
});
communesParDate.forEach(function (listeMatieres, dateCle) {
if (listeMatieres.length > 1) {
erreurs.push({
filiereCode: filiere.filiereCode,
date: dateCle,
matieres: listeMatieres,
erreur: "Plusieurs matières communes sont placées le même jour (" + listeMatieres.join(" / ") + ")"
});
}
});
});
return { valide: erreurs.length === 0, erreurs };
}
// =====================================================
// 4. Vérifier les créneaux successifs (autorise les blocs 3H)
// =====================================================
function verifierCreneauxSuccessifs(planning, options = {}) {
if (!planning) return { valide: false, erreurs: [] };
const erreurs = [];
(planning.filieres || []).forEach(function (filiere) {
const parDate = new Map();
(filiere.cellules || []).forEach(function (cellule) {
if (cellule.estOccupee !== true || !cellule.matiereLibelle) return;
const date = jourCivilCellule(cellule);
const creneau = lireCreneauStrict(cellule.creneauOrdre);
if (date === null || creneau === null) {
erreurs.push({
filiereCode: filiere.filiereCode,
matiereLibelle: cellule.matiereLibelle,
erreur: "Date ou créneau invalide"
});
return;
}
if (!parDate.has(date)) parDate.set(date, []);
parDate.get(date).push({
matiereLibelle: cellule.matiereLibelle,
creneauOrdre: creneau,
dateAffichage: cellule.dateAffichage,
estProlongation3h: cellule.estProlongation3h === true
});
});
parDate.forEach(function (cellules) {
const parOrdre = new Map();
cellules.forEach(c => {
if (!parOrdre.has(c.creneauOrdre)) parOrdre.set(c.creneauOrdre, c);
});
cellules.forEach(function (cellule) {
const suivant = parOrdre.get(cellule.creneauOrdre + 1);
if (suivant && suivant.estProlongation3h !== true) {
erreurs.push({
filiereCode: filiere.filiereCode,
date: cellule.dateAffichage,
matiere1: cellule.matiereLibelle,
creneau1: cellule.creneauOrdre,
matiere2: suivant.matiereLibelle,
creneau2: suivant.creneauOrdre,
erreur: "Deux examens sont placés dans des créneaux successifs le même jour."
});
}
});
});
});
return { valide: erreurs.length === 0, erreurs };
}
// =====================================================
// 5. Vérifier l'équilibrage des charges des créneaux
// =====================================================
function verifierEquilibrageCreneaux(planning, options = {}) {
const indetermine = function (charges) {
return { valide: false, charges: charges || {}, minimum: 0, maximum: 0, ecart: 0, equilibre: "Indéterminé" };
};
if (!planning) return indetermine();
const generation = window.generationExamens;
if (!generation || typeof generation.calculerChargeDesCreneaux !== "function") return indetermine();
let charges;
try {
charges = generation.calculerChargeDesCreneaux(planning);
} catch (_) {
return indetermine();
}
const valeurs = Object.values(charges || {}).map(Number);
if (valeurs.length === 0 || valeurs.some(v => !Number.isFinite(v))) return indetermine(charges);
const minimum = Math.min(...valeurs);
const maximum = Math.max(...valeurs);
const ecart = maximum - minimum;
const equilibre = ecart <= 1 ? "Excellent" : ecart <= 2 ? "Acceptable" : "Dégradé";
return {
valide: true,
charges,
minimum,
maximum,
ecart,
seuilIdeal: 1,
seuilAcceptable: 2,
equilibre
};
}
// =====================================================
// 6. Vérifier locaux, grilles et dates autorisées
// =====================================================
function verifierLocauxAffectes(planning) {
const filieresSansLocal = [];
((planning && planning.filieres) || []).forEach(function (filiere) {
const aDesExamens = (filiere.cellules || []).some(c => c.estOccupee === true);
if (aDesExamens && (!Array.isArray(filiere.amphis) || filiere.amphis.length === 0)) {
filieresSansLocal.push(filiere.filiereCode);
}
});
return { valide: filieresSansLocal.length === 0, filieresSansLocal };
}
function verifierCreneauxGrille(planning, options = {}) {
const sessionCode = String(options.sessionCode ?? (planning && planning.sessionCode) ?? "").trim();
const resultat = { valide: true, grilleConnue: false, sessionCode, erreurs: [], incoherences: [] };
if (!planning) return { ...resultat, valide: false };
const grille = sessionCode ? grilles[sessionCode] : null;
if (!grille) return resultat;
resultat.grilleConnue = true;
const parOrdre = new Map(grille.map(l => [l.creneauOrdre, l]));
const autorises = grille.map(l => l.creneauOrdre);
(planning.filieres || []).forEach(function (filiere) {
(filiere.cellules || []).forEach(function (cellule) {
if (cellule.estOccupee !== true) return;
const ordre = lireCreneauStrict(cellule.creneauOrdre);
if (ordre === null) return;
const ligne = parOrdre.get(ordre);
if (!ligne) {
resultat.erreurs.push({
filiereCode: filiere.filiereCode,
matiereLibelle: cellule.matiereLibelle,
date: cellule.dateAffichage,
creneauOrdre: ordre,
creneauxAutorises: autorises,
erreur: "Créneau absent de la grille de la session " + sessionCode
});
return;
}
const debutCellule = minutesDepuisHeure(cellule.heureDebutAffichage);
const finCellule = minutesDepuisHeure(cellule.heureFinAffichage);
const debutGrille = minutesDepuisHeure(ligne.heureDebut);
const finGrille = minutesDepuisHeure(ligne.heureFin);
if (
debutCellule !== null && debutGrille !== null &&
finCellule !== null && finGrille !== null &&
(debutCellule !== debutGrille || finCellule !== finGrille)
) {
resultat.incoherences.push({
filiereCode: filiere.filiereCode,
matiereLibelle: cellule.matiereLibelle,
date: cellule.dateAffichage,
creneauOrdre: ordre,
horaireCellule: cellule.heureDebutAffichage + "–" + cellule.heureFinAffichage,
horaireGrille: ligne.heureDebut + "–" + ligne.heureFin
});
}
});
});
resultat.valide = resultat.erreurs.length === 0;
return resultat;
}
function verifierDatesAutorisees(planning, options = {}) {
const erreurs = [];
if (!planning) return { valide: false, erreurs: [] };
const sessionCode = String(options.sessionCode ?? planning.sessionCode ?? "").trim();
const session = (
window.generationExamens &&
typeof window.generationExamens.obtenirSession === "function" &&
sessionCode
) ? window.generationExamens.obtenirSession(sessionCode) : null;
const joursExclus = new Set();
if (session && session.exclu) {
const brut = Array.isArray(session.exclu) ? session.exclu : String(session.exclu).split(/[,;|]+/);
brut.forEach(function (val) {
const str = String(val ?? "").trim();
if (!str) return;
const mFR = str.match(/^(\d{1,2})/-/-$/);
const iso = mFR
? mFR[3] + "-" + mFR[2].padStart(2, "0") + "-" + mFR[1].padStart(2, "0")
: jourCivilStrict(str);
if (iso) joursExclus.add(iso);
});
}
(planning.filieres || []).forEach(function (filiere) {
(filiere.cellules || []).forEach(function (cellule) {
if (cellule.estOccupee !== true) return;
const jourISO = jourCivilCellule(cellule);
if (!jourISO) return;
const [y, m, j] = jourISO.split("-").map(Number);
const d = new Date(Date.UTC(y, m - 1, j));
if (d.getUTCDay() === 0) {
erreurs.push({
filiereCode: filiere.filiereCode,
matiereLibelle: cellule.matiereLibelle,
date: cellule.dateAffichage || jourISO,
erreur: "Examen programmé un dimanche"
});
} else if (joursExclus.has(jourISO)) {
erreurs.push({
filiereCode: filiere.filiereCode,
matiereLibelle: cellule.matiereLibelle,
date: cellule.dateAffichage || jourISO,
erreur: "Examen programmé sur une date exclue de la session"
});
}
});
});
return { valide: erreurs.length === 0, erreurs };
}
// =====================================================
// 7. Contrôle global du planning
// =====================================================
function verifierPlanningGlobal(planning, options = {}) {
const journal = creerJournal(options.silencieux);
const sousOptions = { silencieux: options.silencieux === true };
if (!planning) {
return {
valide: false,
anomaliesBloquantes: ["Planning introuvable"],
avertissements: [],
anomalies: [creerAnomalie("PLANNING_INTROUVABLE", true, "Planning introuvable")]
};
}
const controleMatieres = verifierMatieresPlacees(planning, sousOptions);
const controleDoublons = verifierDoublonsMatieres(planning, sousOptions);
const controleCommunes = verifierMatieresCommunes(planning, sousOptions);
const controleSuccessifs = verifierCreneauxSuccessifs(planning, sousOptions);
const controleEquilibrage = verifierEquilibrageCreneaux(planning, sousOptions);
const controleLocaux = verifierLocauxAffectes(planning);
const controleGrille = verifierCreneauxGrille(planning, {
silencieux: sousOptions.silencieux,
sessionCode: options.sessionCode
});
const controleDates = verifierDatesAutorisees(planning, {
silencieux: sousOptions.silencieux,
sessionCode: options.sessionCode
});
const anomalies = [];
if (!controleDoublons.valide) {
anomalies.push(creerAnomalie("DOUBLONS_MATIERES", true, "Doublons de matières", controleDoublons.doublons));
}
if (!controleCommunes.valide) {
anomalies.push(creerAnomalie("MATIERES_COMMUNES", true, "Matières communes", controleCommunes.erreurs));
}
if (!controleSuccessifs.valide) {
anomalies.push(creerAnomalie("CRENEAUX_SUCCESSIFS", true, "Créneaux successifs", controleSuccessifs.erreurs));
}
if (controleMatieres.matieresManquantes.length > 0) {
anomalies.push(creerAnomalie(
"MATIERES_NON_PLACEES",
options.matieresNonPlaceesBloquantes === true,
"Matières non placées",
controleMatieres.matieresManquantes
));
}
if (controleMatieres.matieresNonPrevues.length > 0) {
anomalies.push(creerAnomalie("MATIERES_NON_PREVUES", false, "Matières non prévues", controleMatieres.matieresNonPrevues));
}
if (!controleEquilibrage.valide || controleEquilibrage.equilibre === "Dégradé") {
anomalies.push(creerAnomalie("EQUILIBRAGE_CRENEAUX", false, "Équilibrage des créneaux", controleEquilibrage));
}
if (!controleLocaux.valide) {
anomalies.push(creerAnomalie("FILIERES_SANS_LOCAL", options.exigerLocaux === true, "Filières sans local", controleLocaux.filieresSansLocal));
}
if (!controleGrille.valide) {
anomalies.push(creerAnomalie("CRENEAU_HORS_GRILLE", true, "Créneaux hors grille", controleGrille.erreurs));
}
if (!controleDates.valide) {
anomalies.push(creerAnomalie("DATE_EXCLUE_OU_DIMANCHE", true, "Examens sur une date exclue ou un dimanche", controleDates.erreurs));
}
if (controleGrille.incoherences.length > 0) {
anomalies.push(creerAnomalie("HORAIRE_INCOHERENT", false, "Horaires différents de la grille", controleGrille.incoherences));
}
if (!controleGrille.grilleConnue) {
anomalies.push(creerAnomalie(
"GRILLE_INCONNUE",
false,
controleGrille.sessionCode
? "Grille de créneaux inconnue pour la session " + controleGrille.sessionCode
: "Session non précisée : créneaux non comparés à la grille",
null
));
}
const anomaliesBloquantes = anomalies.filter(a => a.bloquant).map(a => a.message);
const avertissements = anomalies.filter(a => !a.bloquant).map(a => a.message);
const resultat = {
valide: anomaliesBloquantes.length === 0,
anomaliesBloquantes,
avertissements,
anomalies,
matieresPlacees: controleMatieres,
doublons: controleDoublons,
matieresCommunes: controleCommunes,
creneauxSuccessifs: controleSuccessifs,
equilibrage: controleEquilibrage,
locaux: controleLocaux,
grille: controleGrille
};
journal.log(resultat.valide ? "✅ PLANNING AUTORISÉ" : "❌ PLANNING BLOQUÉ");
return resultat;
}
window.controleExamens = {
verifierPlanningGlobal,
verifierMatieresPlacees,
verifierDoublonsMatieres,
verifierMatieresCommunes,
verifierCreneauxSuccessifs,
verifierEquilibrageCreneaux,
verifierLocauxAffectes,
verifierCreneauxGrille,
verifierDatesAutorisees,
definirGrilles,
lireGrilles,
outils: {
jourCivilStrict,
lireCreneauStrict,
normaliserLibelle
}
};
    })();
