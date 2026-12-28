// =================================================
// AFFECTATION DES SALLES / AMPHIS
// =================================================

import { app } from "../firebase-config.js";

import {
    getFirestore,
    getDocs,
    collection,
    onSnapshot,
    doc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";

// =================================================
// FIRESTORE
// =================================================

const db = getFirestore(app);
const TAUX_MAX_TOLERE = 1.125; // Tolérance +12,5 % (ex: 24 pl. -> 27 ét. max)

function capaciteMaxAutorisee(capacite) {
    const cap = Number(capacite);
    // Tolérance +12,5 % uniquement pour les petites salles (<= 24 places : 24 -> 27)
    // Les amphis (> 24 places) restent strictement plafonnés à 100 % de leur capacité
    return cap <= 24 ? Math.floor(cap * TAUX_MAX_TOLERE) : cap;
}

console.log("✓ affectation-salles.js chargé.");
console.log("✓ Firestore initialisé pour l'affectation des salles.");

// =================================================
// VALIDATION PARTAGÉE : génération, contrôle et réservations externes
// =================================================

function jourCivilAffectation(valeur) {
    let date;
    if (valeur instanceof Date) date = valeur;
    else if (valeur && typeof valeur.toDate === "function") date = valeur.toDate();
    else if (valeur && Number.isInteger(valeur.seconds)) {
        const ns = valeur.nanoseconds ?? 0;
        if (!Number.isInteger(ns) || ns < 0 || ns >= 1e9) throw new Error("Date Timestamp invalide.");
        date = new Date(valeur.seconds * 1000 + ns / 1e6);
    } else if (typeof valeur === "string") {
        // ISO uniquement : pas de parsing dépendant de la langue, ni dates corrigées silencieusement.
        const m = valeur.match(/^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/);
        if (!m) throw new Error("Date non ISO ou invalide.");
        const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
        const verif = new Date(0); verif.setUTCFullYear(y, mo - 1, d); verif.setUTCHours(0, 0, 0, 0);
        if (verif.getUTCFullYear() !== y || verif.getUTCMonth() !== mo - 1 || verif.getUTCDate() !== d) throw new Error("Jour civil invalide.");
        if (!m[4]) return m[1] + "-" + m[2] + "-" + m[3];
        date = new Date(valeur);
    } else throw new Error("Format de date non pris en charge.");
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error("Date invalide.");
    // Même convention que generation.js : jour civil dans le fuseau du navigateur.
    return String(date.getFullYear()).padStart(4, "0") + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}


function jourCivilCelluleAffectation(cellule) {
    if (!cellule) return null;
    if (typeof cellule.dateAffichage === "string") {
        const mFR = cellule.dateAffichage.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (mFR) {
            return mFR[3] + "-" + mFR[2].padStart(2, "0") + "-" + mFR[1].padStart(2, "0");
        }
    }
    return jourCivilAffectation(cellule.date);
}

function cleCreneauAffectation(cellule) {
    if (!cellule || cellule.creneauOrdre == null || cellule.creneauOrdre === "" || typeof cellule.creneauOrdre === "boolean") throw new Error("Créneau absent ou invalide.");
    const ordre = Number(cellule.creneauOrdre);
    if (!Number.isInteger(ordre) || ordre <= 0) throw new Error("Ordre de créneau invalide.");
    return jourCivilCelluleAffectation(cellule) + "|" + ordre;
}

function catalogueLocauxValide(salles) {
    if (!Array.isArray(salles)) throw new Error("Catalogue des locaux invalide.");
    const codes = new Set();
    salles.forEach(s => {
        if (!s || typeof s.code !== "string" || !s.code.trim() || s.code !== s.code.trim()) throw new Error("Code local vide ou non normalisé.");
        if (codes.has(s.code)) throw new Error("Code local dupliqué : " + s.code);
        codes.add(s.code);
        if (typeof s.capacite === "boolean" || s.capacite == null || String(s.capacite).trim() === "" || !Number.isInteger(Number(s.capacite)) || Number(s.capacite) <= 0) throw new Error("Capacité invalide : " + s.code);
    });
}

function codesLocauxStricts(amphis) {
    if (!Array.isArray(amphis)) throw new Error("Liste de locaux invalide.");
    const codes = amphis.map(l => typeof l === "string" ? l : (l && (l.code || l.localCode)));
    const vus = new Set();
    codes.forEach(c => {
        if (typeof c !== "string" || !c.trim() || c !== c.trim()) throw new Error("Code d'affectation invalide.");
        if (vus.has(c)) throw new Error("Local affecté en double : " + c);
        vus.add(c);
    });
    return codes;
}

function validerPlanningDates(planning) {
    if (!planning || !Array.isArray(planning.filieres) || !planning.filieres.length || !planning.niveauCode) throw new Error("Structure du planning invalide.");
    const vus = new Set();
    planning.filieres.forEach(f => {
        if (!f || !f.filiereCode || vus.has(f.filiereCode) || !Array.isArray(f.cellules)) throw new Error("Filière absente, dupliquée ou cellules invalides.");
        if (f.niveauCode != null && f.niveauCode !== planning.niveauCode) throw new Error("Niveau de filière contradictoire avec le planning : " + f.filiereCode);
        vus.add(f.filiereCode);
        f.cellules.forEach(c => {
            if (!c || typeof c.estOccupee !== "boolean") throw new Error("Cellule invalide.");
            if (c.estOccupee) cleCreneauAffectation(c);
        });
    });
}

// Copie en mémoire : le niveau parent fait autorité, sans mutation du document source.
function filiereAvecNiveau(filiere, niveauCode) {
    if (!filiere || !niveauCode || (filiere.niveauCode != null && filiere.niveauCode !== niveauCode)) throw new Error("Niveau de filière contradictoire ou absent du planning.");
    return { ...filiere, niveauCode };
}

// Code normalisé pour comparer (espaces, casse, accents) : " IMM 2 " == "imm 2"
function normaliserCode(valeur) {
    return String(valeur ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase();
}

function lireEffectifStrict(effectifs, annee, niveau, filiere) {
    if (typeof annee !== "string" || !annee.trim()) throw new Error("Année universitaire explicite requise.");

    const a = annee.trim(), n = normaliserCode(niveau), f = normaliserCode(filiere);

    const lignes = effectifs.filter(l =>
        l &&
        String(l.anneeUniversitaire ?? "").trim() === a &&
        normaliserCode(l.niveauCode) === n &&
        normaliserCode(l.filiereCode) === f
    );

    if (lignes.length === 0) {
        throw new Error("aucune ligne d'effectif pour " + a + " / " + niveau + " / [" + String(filiere).trim() + "] (vérifier le code de la filière dans les effectifs importés)");
    }

    const valeurs = lignes.map(l => l.effectif);

    valeurs.forEach(v => {
        if (typeof v === "boolean" || v == null || String(v).trim() === "" || !Number.isInteger(Number(v)) || Number(v) <= 0) {
            throw new Error("Effectif invalide : " + String(filiere).trim());
        }
    });

    // Plusieurs lignes identiques : acceptées ; lignes contradictoires : refusées
    const distincts = [...new Set(valeurs.map(Number))];

    if (distincts.length > 1) {
        throw new Error("effectif ambigu pour " + a + " / " + niveau + " / [" + String(filiere).trim() + "] : " + distincts.join(" ou "));
    }

    return distincts[0];
}

// Chaque répartition est fixe pour tous les examens de la filière.
function repartitionValidee(filiere, locaux, effectif, salles) {
    const r = filiere.repartitionLocaux;
    if (!Array.isArray(r) || r.length !== locaux.length) throw new Error("Répartition par local absente ou incomplète.");
    const vus = new Set(); let total = 0;
    r.forEach(a => {
        if (!a || !locaux.includes(a.codeLocal) || vus.has(a.codeLocal)) throw new Error("Code de répartition invalide ou dupliqué.");
        vus.add(a.codeLocal);
        if (typeof a.effectif === "boolean" || !Number.isInteger(a.effectif) || a.effectif <= 0) throw new Error("Effectif par local invalide.");
        const s = salles.find(s => s.code === a.codeLocal);
        if (!s || a.effectif > capaciteMaxAutorisee(s.capacite)) throw new Error("Répartition supérieure à la capacité tolérée du local.");

        total += a.effectif;
    });
    if (total !== effectif) throw new Error("Somme de la répartition différente de l'effectif annuel.");
    return r.map(a => ({ codeLocal: a.codeLocal, effectif: a.effectif }));
}

// -------------------------------------------------
// Cache des clés "date|créneau" par filière
// (évite de re-parser les dates des milliers de fois pendant la recherche)
// -------------------------------------------------

const _cacheExamens = new WeakMap();

function infosExamens(filiere) {
    let info = _cacheExamens.get(filiere);
    if (!info) {
        const liste = [...new Set(
            filiere.cellules.filter(c => c.estOccupee).map(c => cleCreneauAffectation(c))
        )];
        info = { liste, ensemble: new Set(liste) };
        _cacheExamens.set(filiere, info);
    }
    return info;
}

function clesExamens(filiere) {
    return infosExamens(filiere).liste;
}
// Vérifie si une filière passe une épreuve de 3h sur ce créneau (début ou prolongation)
function estCreneau3Heures(filiere, cleCreneau) {
    return (filiere.cellules || []).some(c => {
        if (!c || !c.estOccupee) return false;
        if (cleCreneauAffectation(c) !== cleCreneau) return false;
        return c.estDebut3h === true || c.estProlongation3h === true || Number(c.duree) >= 3;
    });
}

function capaciteRestanteLocal(filiere, code, salles, affectations) {
    const capacite = capaciteMaxAutorisee(salles.find(s => s.code === code).capacite);
    let restant = capacite;

    for (const cle of clesExamens(filiere)) {
        const moiEn3h = estCreneau3Heures(filiere, cle);
        let utilise = 0;

        for (const a of affectations) {
            if (!a.locaux.includes(code) || !infosExamens(a.filiere).ensemble.has(cle)) continue;
            if (!filiere.niveauCode || !a.filiere.niveauCode) throw new Error("Niveau canonique de réservation absent.");

            // 1. Partage entre niveaux différents interdit
            if (filiere.niveauCode !== a.filiere.niveauCode) return 0;

            // 2. ZÉRO COHABITATION SI ÉPREUVE DE 3H (éviter le bruit au 1er ou 2e créneau)
            if (moiEn3h || estCreneau3Heures(a.filiere, cle)) {
                return 0; // Local verrouillé à 100 % sur les 2 créneaux
            }

            const r = a.repartitionLocaux || a.filiere.repartitionLocaux;
            if (!Array.isArray(r)) throw new Error("Répartition de réservation absente.");
            utilise += r.find(x => x.codeLocal === code)?.effectif || 0;
        }
        restant = Math.min(restant, capacite - utilise);
    }
    return Math.max(0, restant);
}


function reservationsHorsSelection(documents, selection, salles, effectifs = []) {
    const ids = new Set(selection.map(d => d.id)), resultat = [];
    for (const docu of documents) {
        if (ids.has(docu.id)) continue;
        const donnees = docu.data(), p = donnees.planning;
        if (!p || !Array.isArray(p.filieres)) {
            if (p != null) throw new Error(docu.id + " : planning externe inexploitable.");
            continue;
        }
        for (const sourceFiliere of p.filieres) {
            const f = filiereAvecNiveau(sourceFiliere, p.niveauCode);
            if (!f) throw new Error(docu.id + " : filière externe invalide.");
            if (f.amphis == null || (Array.isArray(f.amphis) && f.amphis.length === 0)) continue;
            const locaux = codesLocauxStricts(f.amphis);
            validerPlanningDates({ niveauCode: p.niveauCode, filieres: [f] });
            locaux.forEach(code => { if (!salles.some(s => s.code === code)) throw new Error(docu.id + " : local réservé inconnu : " + code); });
            let repartitionLocaux, prudente = false;
            if (f.repartitionLocaux != null) {
                const effectif = lireEffectifStrict(effectifs, donnees.anneeUniversitaire, p.niveauCode, f.filiereCode);
                repartitionLocaux = repartitionValidee(f, locaux, effectif, salles);
            } else {
                // Monolocal historique : reconstruction exacte seulement si cohorte identifiable.
                let effectif = null;
                if (locaux.length === 1) {
                    try { effectif = lireEffectifStrict(effectifs, donnees.anneeUniversitaire, p.niveauCode, f.filiereCode); } catch (_) { /* Réserver le local entier, sans deviner l'année ni l'effectif. */ }
                    if (effectif != null && effectif > Number(salles.find(s => s.code === locaux[0]).capacite)) throw new Error(docu.id + " : capacité de réservation insuffisante.");
                }
                prudente = effectif == null;
                repartitionLocaux = locaux.map(code => ({ codeLocal: code, effectif: effectif ?? Number(salles.find(s => s.code === code).capacite) }));
            }
            resultat.push({ calendrierId: docu.id, filiere: f, locaux, repartitionLocaux, reservationPrudente: prudente });
        }
    }
    return resultat;
}

function verifierAffectationsPartagees(elements, salles, effectifs, reservations = []) {
    catalogueLocauxValide(salles);
    const anomalies = [], affectations = [];
    elements.forEach(e => {
        try { validerPlanningDates(e.planning); } catch (err) { anomalies.push(e.id + " : " + err.message); return; }
        e.planning.filieres.forEach(sourceFiliere => {
            const f = filiereAvecNiveau(sourceFiliere, e.planning.niveauCode);
            try {
                const locaux = codesLocauxStricts(f.amphis);
                if (!locaux.length) throw new Error("Aucun local affecté.");
                const effectif = lireEffectifStrict(effectifs, e.anneeUniversitaire, e.planning.niveauCode, f.filiereCode);
                locaux.forEach(code => {
                    const s = salles.find(s => s.code === code);
                    if (!s) throw new Error("Local inconnu : " + code);
                    if (s.disponible !== "Oui") throw new Error("Local indisponible : " + code);
                });
                // Compatibilité historique monolocal ; multilocaux doivent être régénérés.
                let repartitionLocaux, reservationPrudente = false;
                if (f.repartitionLocaux != null) repartitionLocaux = repartitionValidee(f, locaux, effectif, salles);
                else if (locaux.length === 1) repartitionLocaux = [{ codeLocal: locaux[0], effectif }];
                else {
                    const capacite = locaux.reduce((s, c) => s + Number(salles.find(x => x.code === c).capacite), 0);
                    if (capacite < effectif) throw new Error("Capacité insuffisante.");
                    repartitionLocaux = locaux.map(c => ({ codeLocal: c, effectif: Number(salles.find(x => x.code === c).capacite) }));
                    reservationPrudente = true;
                 }
                repartitionLocaux.forEach(r => { if (r.effectif > capaciteMaxAutorisee(salles.find(s => s.code === r.codeLocal).capacite)) throw new Error("Capacité insuffisante."); });
                affectations.push({ calendrierId: e.id, filiere: f, locaux, repartitionLocaux, reservationPrudente });
            } catch (err) { anomalies.push(e.id + " / " + f.filiereCode + " : " + err.message); }
        });
    });
    const charges = new Map();
    [...reservations, ...affectations].forEach(a => {
        clesExamens(a.filiere).forEach(cle => {
            const aUne3h = estCreneau3Heures(a.filiere, cle);
            a.repartitionLocaux.forEach(r => {
                const k = r.codeLocal + "|" + cle;
                if (!charges.has(k)) {
                    charges.set(k, {
                        code: r.codeLocal,
                        cle,
                        total: 0,
                        selection: false,
                        filieres: [],
                        niveaux: new Set(),
                        contient3h: false
                    });
                }
                const charge = charges.get(k);
                charge.niveaux.add(a.filiere.niveauCode);
                charge.total += r.effectif;
                charge.selection ||= affectations.includes(a);
                charge.contient3h ||= aUne3h;
                charge.filieres.push(a.calendrierId + "/" + a.filiere.filiereCode);
            });
        });
    });
    charges.forEach(c => {
        if (c.selection && (c.niveaux.size !== 1 || c.niveaux.has(undefined))) {
            anomalies.push("Partage entre niveaux différents interdit : " + c.code + " / " + c.cle);
        }
        if (c.selection && c.contient3h && c.filieres.length > 1) {
            anomalies.push("Cohabitation interdite pendant une épreuve de 3h (bruit) : " + c.code + " / " + c.cle + " (" + c.filieres.join(", ") + ")");
        }
        if (c.selection && c.total > capaciteMaxAutorisee(salles.find(s => s.code === c.code).capacite)) {
            anomalies.push("Capacité cumulée dépassée : " + c.code + " / " + c.cle + " — " + c.total + " étudiants (" + c.filieres.join(", ") + ")");
        }
    });

    return anomalies;
}

function validerReservationRepartition(prec, salles) {
    const r = prec.repartitionLocaux || prec.filiere.repartitionLocaux;
    if (!Array.isArray(r) || r.length !== prec.locaux.length) throw new Error("Répartition de réservation absente ou incomplète.");
    const codes = new Set();
    r.forEach(a => {
        if (!a || !prec.locaux.includes(a.codeLocal) || codes.has(a.codeLocal) || !Number.isInteger(a.effectif) || a.effectif <= 0) throw new Error("Répartition de réservation invalide.");
        codes.add(a.codeLocal);
        const local = salles.find(s => s.code === a.codeLocal);
        if (!local || a.effectif > capaciteMaxAutorisee(local.capacite)) throw new Error("Réservation supérieure à la capacité tolérée ou local inconnu.");

    });
}

// =================================================
// COMPTER LES MATIÈRES PROGRAMMÉES
// =================================================

function compterMatieresProgrammeesParFiliere(filiere) {
    const matieres = new Set();

    (filiere.cellules || []).forEach(function (cellule) {
        if (cellule && cellule.estOccupee && cellule.matiereLibelle) {
            matieres.add(String(cellule.matiereLibelle).trim());
        }
    });

    return matieres.size;
}

// =================================================
// VECTEUR DE PRIORITÉ D'UN NIVEAU
// =================================================

function construireVecteurPrioriteNiveau(planning) {
    if (!planning || !Array.isArray(planning.filieres)) {
        return [];
    }

    return planning.filieres
        .map(function (filiere) {
            return compterMatieresProgrammeesParFiliere(filiere);
        })
        .sort(function (a, b) {
            return b - a;
        });
}

// =================================================
// CLASSER LES CALENDRIERS
// =================================================

function classerCalendriersPourAffectation(documents, effectifs = []) {
    const elements = documents.map(function (documentCalendrier) {
        const donnees = documentCalendrier.data();
        const planning = donnees.planning;

        const vecteurEffectifs = [];
        if (planning && Array.isArray(planning.filieres)) {
            for (const f of planning.filieres) {
                try {
                    const eff = lireEffectifStrict(
                        effectifs,
                        donnees.anneeUniversitaire,
                        planning.niveauCode,
                        f.filiereCode
                    );
                    vecteurEffectifs.push(eff);
                } catch (_) { /* filière sans effectif ignorée */ }
            }
        }
        vecteurEffectifs.sort((a, b) => b - a);

        const cleGroupe = [
            donnees.anneeUniversitaire || "",
            donnees.regimeCode || "",
            donnees.sessionCode || "",
            donnees.semestreCode || ""
        ].join("|");

        return {
            document: documentCalendrier,
            cleGroupe: cleGroupe,
            niveauCode: (planning && planning.niveauCode) || donnees.niveauCode || "",
            vecteurEffectifs: vecteurEffectifs,
            vecteurMatieres: construireVecteurPrioriteNiveau(planning),
            planningValide: !!planning && Array.isArray(planning.filieres)
        };
    });

    const groupesNiveaux = new Map();

    elements.forEach(function (element) {
        const cleNiveau = element.cleGroupe + "|" + element.niveauCode;
        if (!groupesNiveaux.has(cleNiveau)) {
            groupesNiveaux.set(cleNiveau, {
                cleGroupe: element.cleGroupe,
                niveauCode: element.niveauCode,
                elements: [],
                vecteurEffectifs: [],
                vecteurMatieres: []
            });
        }
        groupesNiveaux.get(cleNiveau).elements.push(element);
    });

    groupesNiveaux.forEach(function (groupe) {
        groupe.vecteurEffectifs = groupe.elements
            .flatMap(e => e.vecteurEffectifs)
            .sort((a, b) => b - a);

        groupe.vecteurMatieres = groupe.elements
            .filter(e => e.planningValide)
            .flatMap(e => e.vecteurMatieres)
            .sort((a, b) => b - a);
    });

    function comparerVecteurs(vA, vB) {
        const longueur = Math.min(vA.length, vB.length);
        for (let i = 0; i < longueur; i++) {
            if (vA[i] !== vB[i]) return vB[i] - vA[i];
        }
        return vB.length - vA.length;
    }

    const niveauxTries = Array.from(groupesNiveaux.values());

    niveauxTries.sort(function (a, b) {
        const comparaisonGroupe = a.cleGroupe.localeCompare(b.cleGroupe);
        if (comparaisonGroupe !== 0) return comparaisonGroupe;

        // 1. Tailles individuelles décroissantes des filières (L1/L2 passent avant MR/MP)
        const cmpEffectifs = comparerVecteurs(a.vecteurEffectifs, b.vecteurEffectifs);
        if (cmpEffectifs !== 0) return cmpEffectifs;

        // 2. À tailles égales : nombre de matières programmées
        const cmpMatieres = comparerVecteurs(a.vecteurMatieres, b.vecteurMatieres);
        if (cmpMatieres !== 0) return cmpMatieres;

        return a.niveauCode.localeCompare(b.niveauCode);
    });

    const resultats = [];

    niveauxTries.forEach(function (groupe) {
        groupe.elements.sort(function (a, b) {
            if (a.planningValide !== b.planningValide) return a.planningValide ? -1 : 1;
            const cmpEff = comparerVecteurs(a.vecteurEffectifs, b.vecteurEffectifs);
            if (cmpEff !== 0) return cmpEff;
            const cmpMat = comparerVecteurs(a.vecteurMatieres, b.vecteurMatieres);
            if (cmpMat !== 0) return cmpMat;
            return a.document.id.localeCompare(b.document.id);
        });

        groupe.elements.forEach(function (element) {
            resultats.push(element.document);
        });
    });

    console.table(
        niveauxTries.map(function (groupe, ordre) {
            return {
                ordre: ordre + 1,
                groupe: groupe.cleGroupe,
                niveau: groupe.niveauCode,
                effectifsFilieres: groupe.vecteurEffectifs.join(", "),
                matieresFilieres: groupe.vecteurMatieres.join(", ")
            };
        })
    );

    return resultats;
}


window.classerCalendriersPourAffectation = classerCalendriersPourAffectation;

// =================================================
// RECHERCHER LA MEILLEURE COMBINAISON DE LOCAUX
//
// - Un seul local : tous les locaux suffisants sont examinés (best-fit réel).
// - Sinon k locaux, avec k minimal (2, puis 3, puis 4).
// - Répartition proportionnelle à la capacité restante (taux homogène).
// - Préférence : moins de locaux, puis taux >= 66 %, puis ajustement le plus serré.
// =================================================

// Répartit l'effectif proportionnellement à la capacité restante de chaque local.
// Renvoie null si impossible.
function repartirProportionnellement(effectif, locaux) {
    const tries = [...locaux].sort((a, b) => b.cap - a.cap);
    const utiles = [];
    let cumul = 0;
    for (const l of tries) {
        if (cumul >= effectif) break;
        utiles.push(l);
        cumul += l.cap;
    }
    if (cumul < effectif) return null;

    const total = utiles.reduce((s, l) => s + l.cap, 0);
    const parts = utiles.map(l => Math.floor(effectif * l.cap / total));
    let reste = effectif - parts.reduce((s, p) => s + p, 0);

    let progres = true;
    while (reste > 0 && progres) {
        progres = false;
        for (let j = 0; j < utiles.length && reste > 0; j++) {
            if (parts[j] < utiles[j].cap) {
                parts[j]++;
                reste--;
                progres = true;
            }
        }
    }

    if (reste !== 0) return null;

    return utiles
        .map((l, i) => ({ codeLocal: l.code, effectif: parts[i] }))
        .filter(r => r.effectif > 0);
}

function rechercherMeilleureCombinaisonLocaux(
    filiere,
    effectif,
    sallesAmphis,
    carteConflits,                 // conservé pour compatibilité (inutilisé)
    affectationsFilieresCourantes,
    affectationsPrecedentes,
    options = {}                   // { dejaValide: true } depuis affecterLocauxFixes
) {
    const eff = Number(effectif);
    if (
        typeof effectif === "boolean" || effectif == null ||
        String(effectif).trim() === "" || !Number.isInteger(eff) || eff <= 0
    ) {
        throw new Error("Effectif invalide.");
    }

    const courantes = Array.isArray(affectationsFilieresCourantes)
        ? affectationsFilieresCourantes
        : Array.from(affectationsFilieresCourantes?.values?.() || []);
    const toutes = [...(affectationsPrecedentes || []), ...courantes];

    if (!options.dejaValide) {
        catalogueLocauxValide(sallesAmphis);
        validerPlanningDates({ niveauCode: filiere.niveauCode, filieres: [filiere] });
        toutes.forEach(a => {
            codesLocauxStricts(a.locaux);
            validerPlanningDates({ niveauCode: a.filiere.niveauCode, filieres: [a.filiere] });
            validerReservationRepartition(a, sallesAmphis);
        });
    }

        const PART_MIN = 10;
    const SEUIL_MIN_TAUX = 10 / 24; // 41,67% minimum (salles et amphis)
    const niveauSecours = Number(options.niveauSecours || (options.autoriserSousSeuil ? 1 : 0));
    const partMinEffective = 1; // Permet aux petits groupes (< 10) de cohabiter dans une salle de 24
    const plafondLocaux = eff >= 100 ? 5 : 3;
    const maxLocauxAutorises = Math.min(plafondLocaux, Math.max(1, Math.ceil(eff / 24)));

    const MAX_VISITES = 5000;
    const MAX_CANDIDATS_BRANCHE = 6;

    const locaux = sallesAmphis
        .filter(s => s.disponible === "Oui")
        .map(s => {
            const nominale = Number(s.capacite);
            const cap = capaciteRestanteLocal(filiere, s.code, sallesAmphis, toutes);
            return { code: s.code, nominale, cap, utilise: nominale - cap };
        })
        .filter(l => l.cap >= partMinEffective)
        .sort((a, b) => b.cap - a.cap || a.code.localeCompare(b.code));

        function evaluerQualiteLocal(local, totalDansCeLocal) {
        const taux = totalDansCeLocal / local.nominale;
        const maxAutorise = capaciteMaxAutorisee(local.nominale);

        if (totalDansCeLocal > maxAutorise) return 0; // Surcharge au-delà de +12,5 % interdite

        // Amphi (< SEUIL_MIN_TAUX) : interdit sauf au niveau de secours ultime (niveauSecours >= 2)
        if (local.estAmphi && taux < SEUIL_MIN_TAUX - 1e-9 && niveauSecours < 2) {
            return 0;
        }

        if (taux >= 0.85 && taux <= 1.0) return 4;   // Optimal sans dépassement (85 % – 100 %)
        if (taux > 1.0) return 3;                    // Tolérance +12,5 % (ex: 25-27 ét. en salle 24) — évite un découpage
        if (taux >= SEUIL_MIN_TAUX - 1e-9) return 2; // Conforme (41,67 % – 84 %)
        return 1;                                    // Sous-seuil (< 41,67 %)
    }


    function construire(groupe) {
        const repartition = repartirProportionnellement(eff, groupe);
        if (!repartition) return null;
        if (repartition.length > maxLocauxAutorises) return null;

        let palierMinGroupe = 3;

        for (let i = 0; i < groupe.length; i++) {
            const local = groupe[i];
            const ajout = repartition[i].effectif;
            const totalDansCeLocal = local.utilise + ajout;
            const palier = evaluerQualiteLocal(local, totalDansCeLocal);

            if (palier === 0) return null;

            // Amphi : une filière seule ne peut pas occuper < 10/24 sauf au secours ultime (niveauSecours >= 2)
            if (local.nominale > 24 && (ajout / local.nominale) < SEUIL_MIN_TAUX - 1e-9 && niveauSecours < 2) {
                return null;
            }

            // Salle de 24 : si total < 10 étudiants, autoriser en passe normale uniquement s'il y a cohabitation possible
            if (local.nominale <= 24 && palier < 2 && niveauSecours === 0) {
                const dejaEntame = local.utilise > 0;
                const autresPetitsRestants = options.petitesFilieresRestantes > 0;
                if (!dejaEntame && !autresPetitsRestants) {
                    return null;
                }
            }

            if (palier < palierMinGroupe) {
                palierMinGroupe = palier;
            }
        }

        const nominale = groupe.reduce((s, l) => s + l.nominale, 0);
        const occupe = groupe.reduce((s, l, i) => s + l.utilise + repartition[i].effectif, 0);
        const partMin = Math.min(...repartition.map(r => r.effectif));

        return {
            locaux: groupe.map(l => l.code),
            capaciteTotale: nominale,
            capaciteRestanteTotale: groupe.reduce((s, l) => s + l.cap, 0),
            tauxOccupation: occupe / nominale,
            palierQualite: palierMinGroupe,
            partMin: partMin,
            repartitionLocaux: repartition
        };
    }


    let combinaisons = [];

    // 1. Un seul local : on les teste TOUS
    for (const l of locaux) {
        if (l.cap >= eff) {
            const c = construire([l]);
            if (c) combinaisons.push(c);
        }
    }

    // 2. Sinon : k locaux propres (avec k <= maxLocauxAutorises)
    if (combinaisons.length === 0 && maxLocauxAutorises >= 2) {
        const prefixe = new Array(1).fill(0);
        locaux.forEach(l => prefixe.push(prefixe[prefixe.length - 1] + l.cap));
        const sommeDe = (i, n) => prefixe[Math.min(i + n, locaux.length)] - prefixe[i];
        let visites = 0;

        for (let k = 2; k <= maxLocauxAutorises && combinaisons.length === 0; k++) {
            const groupe = [];
            const explorer = function (debut, cumul) {
                if (visites++ > MAX_VISITES) return;
                const restants = k - groupe.length;
                if (restants === 0) {
                    if (cumul >= eff) {
                        const c = construire(groupe);
                        if (c) combinaisons.push(c);
                    }
                    return;
                }
                for (let i = debut; i <= locaux.length - restants; i++) {
                    if (cumul + sommeDe(i, restants) < eff) break;
                    groupe.push(locaux[i]);
                    explorer(i + 1, cumul + locaux[i].cap);
                    groupe.pop();
                }
            };
            explorer(0, 0);
        }
    }

    // Supprimer les doublons (même ensemble de locaux)
    const dejaVues = new Set();
    combinaisons = combinaisons.filter(function (c) {
        const cle = c.locaux.slice().sort().join("|");
        if (dejaVues.has(cle)) return false;
        dejaVues.add(cle);
        return true;
    });

    if (combinaisons.length === 0) {
        const creneauxFiliere = clesExamens(filiere);

        // Identifier précisément quel créneau horaire sature les locaux pour faciliter l'ajustement manuel
        let pireCreneau = "";
        let maxLocauxOccupes = -1;
        for (const cle of creneauxFiliere) {
            const locauxOccupes = new Set(
                toutes.filter(a => infosExamens(a.filiere).ensemble.has(cle)).flatMap(a => a.locaux)
            ).size;
            if (locauxOccupes > maxLocauxOccupes) {
                maxLocauxOccupes = locauxOccupes;
                pireCreneau = cle.replace("|", " (Séance ");
            }
        }

        return {
            succes: false,
            locaux: [],
            capaciteTotale: 0,
            tauxOccupation: 0,
            combinaisons: [],
            message: "Non affectée (à ajuster manuellement) : effectif " + eff +
                " (max " + maxLocauxAutorises + " local/aux autorisé(s)), " +
                locaux.length + " local(aux) >= " + partMinEffective + " pl. libre(s) sur toute la semaine" +
                (pireCreneau ? " — créneau le plus saturé : " + pireCreneau + ") avec " + maxLocauxOccupes + " locaux occupés." : ".")
        };
    }
    combinaisons.sort(function (a, b) {
        // 1) Priorité à la cohabitation dans un local déjà entamé
        const entameA = a.capaciteTotale > a.capaciteRestanteTotale;
        const entameB = b.capaciteTotale > b.capaciteRestanteTotale;
        if (entameA !== entameB) return entameA ? -1 : 1;

        // 2) Laisser en dernier les salles entre 42%-85% et amphis entre 58%-85% (palier 2 après palier 3 >=85%)
        if (a.palierQualite !== b.palierQualite) {
            return b.palierQualite - a.palierQualite;
        }

        // 3) Minimum de locaux utilisés
        if (a.locaux.length !== b.locaux.length) {
            return a.locaux.length - b.locaux.length;
        }

        // 4) Best-Fit : minimiser les places vides résiduelles
        const gaspillageA = a.capaciteRestanteTotale - eff;
        const gaspillageB = b.capaciteRestanteTotale - eff;
        if (gaspillageA !== gaspillageB) {
            return gaspillageA - gaspillageB;
        }

        return a.locaux.join().localeCompare(b.locaux.join());
    });


    combinaisons = combinaisons.slice(0, MAX_CANDIDATS_BRANCHE);

    const meilleure = combinaisons[0];
   
    return {
        succes: true,
        locaux: meilleure.locaux,
        capaciteTotale: meilleure.capaciteTotale,
        tauxOccupation: meilleure.tauxOccupation,
        repartitionLocaux: meilleure.repartitionLocaux,
        message: meilleure.locaux.length === 1
            ? "Un seul local suffit : capacité suffisante, priorité au minimum de locaux."
            : "Plusieurs locaux : capacité suffisante, priorité au minimum de locaux.",
        combinaisons: combinaisons
    };
}

window.rechercherMeilleureCombinaisonLocaux = rechercherMeilleureCombinaisonLocaux;

// =================================================
// AFFECTER LES LOCAUX FIXES (avec affectations précédentes)
// =================================================

function affecterLocauxFixes(
    planning,
    sallesAmphis,
    effectifs,
    affectationsPrecedentes = [],
    anneeUniversitaire,
    options = {}
) {
    if (
        !planning ||
        !Array.isArray(planning.filieres) ||
        !Array.isArray(sallesAmphis) ||
        !Array.isArray(effectifs) ||
        !Array.isArray(affectationsPrecedentes)
    ) {
        return {
            succes: false,
            affectations: [],
            message: "Données insuffisantes."
        };
    }

    // Toutes les validations sont faites ICI, une seule fois.
    try {
        catalogueLocauxValide(sallesAmphis);
        validerPlanningDates(planning);
        planning = { ...planning, filieres: planning.filieres.map(f => filiereAvecNiveau(f, planning.niveauCode)) };
        affectationsPrecedentes.forEach(prec => {
            codesLocauxStricts(prec.locaux);
            validerPlanningDates({ niveauCode: prec.filiere.niveauCode, filieres: [prec.filiere] });
            validerReservationRepartition(prec, sallesAmphis);
            prec.locaux.forEach(code => { if (!sallesAmphis.some(s => s.code === code)) throw new Error("Local réservé inconnu : " + code); });
        });
        if (!anneeUniversitaire) throw new Error("Année universitaire explicite requise.");
    } catch (erreur) {
        return { succes: false, affectations: [], message: erreur.message };
    }

    const donneesFilieres = planning.filieres.map(function (filiere) {
        let effectif;

        try {
            effectif = lireEffectifStrict(
                effectifs,
                anneeUniversitaire,
                planning.niveauCode,
                filiere.filiereCode
            );
        } catch (erreur) {
            return {
                filiere: filiere,
                valide: false,
                effectif: null,
                message: erreur.message
            };
        }

        return {
            filiere: filiere,
            valide: true,
            effectif: effectif,
            message: ""
        };
    });

    // Filières sans effectif exploitable : signalées, exclues de la recherche
    const donneesInvalides = donneesFilieres.filter(d => !d.valide);

    if (donneesInvalides.length > 0) {
        console.warn(
            "⚠ Filières sans effectif exploitable (" + planning.niveauCode + ") :",
            donneesInvalides.map(d => "[" + d.filiere.filiereCode + "] " + d.message)
        );
        console.warn(
            "Codes présents dans les effectifs pour " + anneeUniversitaire + " / " + planning.niveauCode + " :",
            effectifs
                .filter(l => l &&
                    String(l.anneeUniversitaire ?? "").trim() === String(anneeUniversitaire).trim() &&
                    normaliserCode(l.niveauCode) === normaliserCode(planning.niveauCode))
                .map(l => "[" + l.filiereCode + "] = " + l.effectif)
        );
    }

    const donneesValides = donneesFilieres.filter(d => d.valide);

     const LIMITE_RECHERCHE = Number.isFinite(options.limiteNoeuds) ? options.limiteNoeuds : 2000;
    const LIMITE_APRES_SOLUTION = 300;
    const LIMITE_MS = Number.isFinite(options.limiteMs) ? options.limiteMs : 1500;
    const debutRecherche = performance.now();

    let noeudsExplores = 0;
    let limiteAtteinte = false;
    let solutionCompleteTrouvee = false;
    let noeudsPremiereSolution = 0;

    // Meilleure solution complète
    let meilleureSolution = new Map();
    let meilleurScoreComplet = null;

    // Meilleure solution partielle
    let meilleureSolutionPartielle = new Map();
    let meilleurNombreAffectePartiel = -1;
    let meilleurScorePartiel = null;

    function copierSolution(solution) {
        return new Map(
            Array.from(solution.entries()).map(function (entree) {
                const affectation = entree[1];

                return [
                    entree[0],
                    Object.assign({}, affectation, {
                        locaux: Array.isArray(affectation.locaux)
                            ? affectation.locaux.slice()
                            : [],

                        repartitionLocaux: Array.isArray(
                            affectation.repartitionLocaux
                        )
                            ? affectation.repartitionLocaux.map(function (r) {
                                return { ...r };
                            })
                            : affectation.repartitionLocaux
                    })
                ];
            })
        );
    }

    function calculerScoreSolution(solution) {
        const affectations = Array.from(solution.values())
            .filter(a => a.succes);

        const utilisations = new Map();

        affectations.forEach(a => {
            const repartition = a.repartitionLocaux;

            if (!Array.isArray(repartition)) {
                throw new Error(
                    "Répartition des locaux absente pour " + a.filiereCode
                );
            }

            const cles = clesExamens(a.filiere);

            cles.forEach(cle => {
                repartition.forEach(r => {
                    const k = r.codeLocal + "|" + cle;

                    if (!utilisations.has(k)) {
                        const local = sallesAmphis.find(
                            s => s.code === r.codeLocal
                        );

                        if (!local) {
                            throw new Error("Local inconnu : " + r.codeLocal);
                        }

                        utilisations.set(k, {
                            codeLocal: r.codeLocal,
                            cle,
                            capacite: Number(local.capacite),
                            effectif: 0
                        });
                    }

                    utilisations.get(k).effectif += Number(r.effectif);
                });
            });
        });

        const nombreAffecte = affectations.length;

        const nombreLocaux = utilisations.size;

        const capaciteTotale = Array.from(utilisations.values())
            .reduce((total, u) => total + u.capacite, 0);

        const effectifTotal = Array.from(utilisations.values())
            .reduce((total, u) => total + u.effectif, 0);

        const tauxOccupationMoyen = capaciteTotale > 0
            ? effectifTotal / capaciteTotale
            : 0;

        return {
            nombreAffecte,
            nombreLocaux,
            capaciteTotale,
            tauxOccupationMoyen
        };
    }

    function enregistrerMeilleureSolution(solution) {
        const score = calculerScoreSolution(solution);

        // 1. Conserver la meilleure solution partielle.
        if (
            score.nombreAffecte > meilleurNombreAffectePartiel ||
            (
                score.nombreAffecte === meilleurNombreAffectePartiel &&
                meilleurScorePartiel &&
                (
                    solution.size > meilleureSolutionPartielle.size ||
                    (
                        solution.size === meilleureSolutionPartielle.size &&
                        score.nombreLocaux < meilleurScorePartiel.nombreLocaux
                    )
                )
            )
        ) {
            meilleurNombreAffectePartiel = score.nombreAffecte;
            meilleureSolutionPartielle = copierSolution(solution);
            meilleurScorePartiel = score;
        }

          // 2. Une solution complète est prioritaire.
        if (
            solution.size !== donneesValides.length ||
            score.nombreAffecte !== donneesValides.length
        ) {
            return;
        }

        // En mode strict (niveauSecours === 0), vérifier créneau par créneau que chaque salle de 24
        // utilisée accueille au moins 10 étudiants présents ensemble (cohabitation réelle)
        const niveauSecoursActuel = Number(options.niveauSecours || (options.autoriserSousSeuil ? 1 : 0));
        if (niveauSecoursActuel === 0) {
            const chargeParCreneauSalle = new Map();
            Array.from(solution.values()).forEach(a => {
                if (!a.succes || !Array.isArray(a.repartitionLocaux)) return;
                clesExamens(a.filiere).forEach(cleCr => {
                    a.repartitionLocaux.forEach(r => {
                        const k = r.codeLocal + "|" + cleCr;
                        chargeParCreneauSalle.set(k, (chargeParCreneauSalle.get(k) || 0) + Number(r.effectif));
                    });
                });
            });
            for (const [k, totalPresent] of chargeParCreneauSalle.entries()) {
                const codeLoc = k.split("|")[0];
                const locObj = sallesAmphis.find(s => s.code === codeLoc);
                if (locObj && Number(locObj.capacite) <= 24 && totalPresent < 10) {
                    return; // Rejeter tant qu'au moins un créneau de la salle reste < 10 étudiants
                }
            }
        }


        const meilleure =
            !meilleurScoreComplet ||
            score.nombreLocaux < meilleurScoreComplet.nombreLocaux ||
            (
                score.nombreLocaux === meilleurScoreComplet.nombreLocaux &&
                score.capaciteTotale < meilleurScoreComplet.capaciteTotale
            ) ||
            (
                score.nombreLocaux === meilleurScoreComplet.nombreLocaux &&
                score.capaciteTotale === meilleurScoreComplet.capaciteTotale &&
                score.tauxOccupationMoyen > meilleurScoreComplet.tauxOccupationMoyen
            );

        if (meilleure) {
            meilleureSolution = copierSolution(solution);
            meilleurScoreComplet = score;
            if (!solutionCompleteTrouvee) noeudsPremiereSolution = noeudsExplores;
            solutionCompleteTrouvee = true;
        }
    }

      function rechercher(filieresRestantes, affectationsCourantes) {
        if (
            noeudsExplores >= LIMITE_RECHERCHE ||
            performance.now() - debutRecherche > LIMITE_MS
        ) {
            limiteAtteinte = true;
            enregistrerMeilleureSolution(affectationsCourantes);
            return;
        }

        if (solutionCompleteTrouvee && noeudsExplores - noeudsPremiereSolution > LIMITE_APRES_SOLUTION) {
            return;
        }

        // Élagage Branch & Bound : coupe les branches qui ne peuvent plus battre le record actuel
        const succesActuels = Array.from(affectationsCourantes.values()).filter(a => a.succes).length;
        const maxPossible = succesActuels + filieresRestantes.length;
        if (solutionCompleteTrouvee && maxPossible < donneesValides.length) return;
        if (!solutionCompleteTrouvee && maxPossible < meilleurNombreAffectePartiel) return;

        noeudsExplores++;
        enregistrerMeilleureSolution(affectationsCourantes);

        if (filieresRestantes.length === 0) return;

        const affectationsReussies = Array.from(affectationsCourantes.values()).filter(a => a.succes);
        const nbPetitesRestantes = filieresRestantes.filter(d => d.valide && d.effectif < 10).length;
        const niveauSecoursActuel = Number(options.niveauSecours || (options.autoriserSousSeuil ? 1 : 0));

        const possibilites = filieresRestantes.map(function (donnee) {
            if (!donnee.valide) {
                return { donnee, combinaisons: [], message: donnee.message };
            }
            const petitesAutres = donnee.effectif < 10 ? nbPetitesRestantes - 1 : nbPetitesRestantes;
            const resultatRecherche = rechercherMeilleureCombinaisonLocaux(
                donnee.filiere,
                donnee.effectif,
                sallesAmphis,
                null,
                affectationsReussies,
                affectationsPrecedentes,
                {
                    dejaValide: true,
                    niveauSecours: niveauSecoursActuel,
                    petitesFilieresRestantes: petitesAutres
                }
            );

            const combinaisons = Array.isArray(resultatRecherche.combinaisons)
                ? resultatRecherche.combinaisons
                : (resultatRecherche.succes
                    ? [{
                        locaux: resultatRecherche.locaux,
                        capaciteTotale: resultatRecherche.capaciteTotale,
                        tauxOccupation: resultatRecherche.tauxOccupation,
                        repartitionLocaux: resultatRecherche.repartitionLocaux
                    }]
                    : []);
            return { donnee, combinaisons, message: resultatRecherche.message };
        });

        // MRV + Gros Cailloux en premier
        possibilites.sort(function (a, b) {
            const lenA = a.combinaisons.length;
            const lenB = b.combinaisons.length;
            if (lenA === 0 || lenB === 0) return lenA - lenB;
            if (lenA === 1 || lenB === 1) {
                if (lenA !== lenB) return lenA - lenB;
            }
            const effDiff = (b.donnee.effectif || 0) - (a.donnee.effectif || 0);
            if (effDiff !== 0) return effDiff;
            return lenA - lenB;
        });

        const selection = possibilites[0];
        const donnee = selection.donnee;
        const filiere = donnee.filiere;
        const code = filiere.filiereCode;
        const restantes = filieresRestantes.filter(item => item.filiere.filiereCode !== code);

        if (selection.combinaisons.length === 0) {
            const branche = new Map(affectationsCourantes);
            branche.set(code, {
                filiereCode: code,
                effectif: donnee.effectif,
                succes: false,
                locaux: [],
                message: selection.message || "Aucune combinaison compatible trouvée."
            });
            rechercher(restantes, branche);
            return;
        }

        for (const combinaison of selection.combinaisons) {
            if (limiteAtteinte) break;

            const branche = new Map(affectationsCourantes);
            branche.set(code, {
                filiereCode: code,
                effectif: donnee.effectif,
                succes: true,
                locaux: combinaison.locaux.slice(),
                filiere: filiere,
                repartitionLocaux: combinaison.repartitionLocaux.map(a => ({ ...a })),
                capaciteTotale: combinaison.capaciteTotale,
                tauxOccupation: combinaison.tauxOccupation,
                message: combinaison.locaux.length === 1
                    ? "Un local : capacité résiduelle suffisante."
                    : "Plusieurs locaux : capacité résiduelle suffisante."
            });

            rechercher(restantes, branche);
        }
    } 
    

    console.log("DÉBUT DE LA RECHERCHE RÉCURSIVE :", {
        filieres: donneesFilieres.length,
        locaux: sallesAmphis.length
    });

    rechercher(donneesValides.slice(), new Map());

    console.log("FIN DE LA RECHERCHE RÉCURSIVE :", {
        dureeMs: Math.round(performance.now() - debutRecherche),
        noeudsExplores: noeudsExplores,
        limiteAtteinte: limiteAtteinte,
        solutionComplete: meilleureSolution.size,
        solutionPartielle: meilleureSolutionPartielle.size
    });

    // -------------------------------------------------
    // SÉLECTION DE LA SOLUTION FINALE
    // -------------------------------------------------

    const solutionFinale =
        solutionCompleteTrouvee
            ? meilleureSolution
            : meilleureSolutionPartielle;

    const resultats = donneesFilieres.map(function (donnee) {
        const code = donnee.filiere.filiereCode;
        const resultat = solutionFinale.get(code);

        if (resultat) {
            return resultat;
        }

        return {
            filiereCode: code,
            effectif: donnee.effectif,
            succes: false,
            locaux: [],
            message: !donnee.valide
                ? donnee.message
                : limiteAtteinte
                    ? "Affectation non résolue : limite de recherche atteinte."
                    : "Affectation non résolue."
        };
    });

    const nombreAffecte = resultats.filter(function (resultat) {
        return resultat.succes;
    }).length;

    const toutesAffectees = nombreAffecte === donneesFilieres.length;

    return {
        succes: toutesAffectees,
        affectations: resultats,
        message: toutesAffectees
            ? "Toutes les filières sont affectées."
            : limiteAtteinte
                ? "Meilleure solution trouvée, mais limite de recherche atteinte : résultat à vérifier."
                : "Solution partielle : " + nombreAffecte + " filière(s) affectée(s) sur " +
                    donneesFilieres.length + ".",
        rechercheLimitee: limiteAtteinte,
        nombreAffecte: nombreAffecte,
        nombreFilieres: donneesFilieres.length
    };
}

window.affecterLocauxFixes = affecterLocauxFixes;

function celluleRespecteContraintesDeplacement(filiere, celluleCandidate, est3h = false) {
    if (!celluleCandidate || celluleCandidate.estOccupee) return false;
    const idx = filiere.cellules.indexOf(celluleCandidate);
    const ordre = Number(celluleCandidate.creneauOrdre);
    const cleDateCandidate = jourCivilCelluleAffectation(celluleCandidate);

    if (!est3h) {
        return !filiere.cellules.some(function (autre) {
            if (!autre || !autre.estOccupee) return false;
            if (jourCivilCelluleAffectation(autre) !== cleDateCandidate) return false;
            return Math.abs(Number(autre.creneauOrdre) - ordre) <= 1;
        });
    }

    const celluleSuivante = filiere.cellules[idx + 1];
    if (!celluleSuivante || celluleSuivante.estOccupee) return false;
    if (jourCivilCelluleAffectation(celluleSuivante) !== cleDateCandidate) return false;
    if (Number(celluleSuivante.creneauOrdre) !== ordre + 1) return false;

    return !filiere.cellules.some(function (autre) {
        if (!autre || !autre.estOccupee) return false;
        if (jourCivilCelluleAffectation(autre) !== cleDateCandidate) return false;
        const ordAutre = Number(autre.creneauOrdre);
        return ordAutre >= ordre - 1 && ordAutre <= ordre + 2;
    });
}

function deplacerBlocMatiere(filiere, idxSource, idxCible) {
    const src1 = filiere.cellules[idxSource];
    const cib1 = filiere.cellules[idxCible];
    const est3h = src1.estDebut3h === true || Number(src1.duree) >= 3;

    cib1.estOccupee = true;
    cib1.estCommune = false;
    cib1.matiereLibelle = src1.matiereLibelle;
    cib1.regimeCode = src1.regimeCode || "";
    cib1.semestreCode = src1.semestreCode || "";
    cib1.filiereCode = filiere.filiereCode;
    if (src1.duree) cib1.duree = src1.duree;
    if (src1.estDebut3h) cib1.estDebut3h = true;

    src1.estOccupee = false;
    src1.estCommune = false;
    src1.matiereLibelle = "";
    src1.regimeCode = "";
    src1.semestreCode = "";
    src1.filiereCode = "";
    delete src1.duree;
    delete src1.estDebut3h;
    delete src1.heureFinReelle;

    if (est3h) {
        const src2 = filiere.cellules[idxSource + 1];
        const cib2 = filiere.cellules[idxCible + 1];

        cib2.estOccupee = true;
        cib2.estCommune = false;
        cib2.matiereLibelle = cib1.matiereLibelle;
        cib2.regimeCode = cib1.regimeCode;
        cib2.semestreCode = cib1.semestreCode;
        cib2.filiereCode = filiere.filiereCode;
        cib2.duree = cib1.duree;
        cib2.estProlongation3h = true;

        if (src2) {
            src2.estOccupee = false;
            src2.estCommune = false;
            src2.matiereLibelle = "";
            src2.regimeCode = "";
            src2.semestreCode = "";
            src2.filiereCode = "";
            delete src2.duree;
            delete src2.estProlongation3h;
            delete src2.heureFinReelle;
        }
    }

    _cacheExamens.delete(filiere);
}

function calculerEcartEquilibragePlanning(planning) {
    const charges = {};
    (planning.filieres || []).forEach(function (filiere) {
        (filiere.cellules || []).forEach(function (cellule) {
            const cle = cleCreneauAffectation(cellule);
            if (charges[cle] === undefined) charges[cle] = 0;
            if (cellule.estOccupee === true && cellule.estProlongation3h !== true) {
                charges[cle]++;
            }
        });
    });
    const valeurs = Object.values(charges);
    return valeurs.length === 0 ? 0 : Math.max(...valeurs) - Math.min(...valeurs);
}

function tenterAffectationAvecDeplacementMatieres(
    planning,
    sallesAmphis,
    effectifs,
    affectationsPrecedentes,
    anneeUniversitaire,
    resultatInitial
) {
    const filieresEnEchecInitial = (resultatInitial.affectations || [])
        .filter(a => !a.succes)
        .map(a => a.filiereCode);

    if (filieresEnEchecInitial.length === 0) {
        return { resultat: resultatInitial, deplacements: [] };
    }

    const deplacementsEffectues = [];
    let meilleurResultat = resultatInitial;
    const paliersEcart = new Array(2, 3, 4, 5, 6);

    for (const seuilEcartMax of paliersEcart) {
        const filieresRestantes = (meilleurResultat.affectations || [])
            .filter(a => !a.succes)
            .map(a => a.filiereCode);

        if (filieresRestantes.length === 0) break;

        for (const codeFiliere of filieresRestantes) {
            const filiere = planning.filieres.find(f => f.filiereCode === codeFiliere);
            if (!filiere) continue;

            const cellulesSources = filiere.cellules.filter(
                c => c.estOccupee === true && c.estCommune !== true && c.estProlongation3h !== true
            );

            let resolu = false;

            for (const source of cellulesSources) {
                if (resolu) break;

                const est3h = source.estDebut3h === true || Number(source.duree) >= 3;
                const idxSource = filiere.cellules.indexOf(source);

                const cellulesCibles = filiere.cellules.filter(
                    c => !c.estOccupee && celluleRespecteContraintesDeplacement(filiere, c, est3h)
                );

                const creneauxPetitsMemeNiveau = new Set();
                if (!est3h) {
                    (planning.filieres || []).forEach(autreF => {
                        if (autreF.filiereCode === codeFiliere) return;
                        try {
                            const effAutre = lireEffectifStrict(effectifs, anneeUniversitaire, planning.niveauCode, autreF.filiereCode);
                            if (effAutre < 15) {
                                clesExamens(autreF).forEach(k => creneauxPetitsMemeNiveau.add(k));
                            }
                        } catch (_) { /* ignore */ }
                    });
                }

                cellulesCibles.sort(function (a, b) {
                    const cleA = cleCreneauAffectation(a);
                    const cleB = cleCreneauAffectation(b);
                    const cohabA = creneauxPetitsMemeNiveau.has(cleA) ? 0 : 1;
                    const cohabB = creneauxPetitsMemeNiveau.has(cleB) ? 0 : 1;
                    if (cohabA !== cohabB) return cohabA - cohabB;

                    const occA = affectationsPrecedentes.filter(x => infosExamens(x.filiere).ensemble.has(cleA)).length;
                    const occB = affectationsPrecedentes.filter(x => infosExamens(x.filiere).ensemble.has(cleB)).length;
                    return occA - occB;
                });

                const meilleuresCibles = cellulesCibles.slice(0, 6);

                for (const cible of meilleuresCibles) {
                    const idxCible = filiere.cellules.indexOf(cible);
                    const libelleMatiere = source.matiereLibelle;
                    const ancienneDate = source.dateAffichage + " (Créneau " + source.creneauOrdre + (est3h ? "-" + (source.creneauOrdre + 1) : "") + ")";
                    const nouvelleDate = cible.dateAffichage + " (Créneau " + cible.creneauOrdre + (est3h ? "-" + (cible.creneauOrdre + 1) : "") + ")";

                    const sauvegardeLigne = filiere.cellules.map(c => ({ ...c }));

                    deplacerBlocMatiere(filiere, idxSource, idxCible);

                    const ecartApres = calculerEcartEquilibragePlanning(planning);
                    if (ecartApres > seuilEcartMax) {
                        filiere.cellules.forEach((c, i) => {
                            Object.keys(c).forEach(k => delete c[k]);
                            Object.assign(c, sauvegardeLigne[i]);
                        });
                        _cacheExamens.delete(filiere);
                        continue;
                    }

                    const nouvelEssai = affecterLocauxFixes(
                        planning,
                        sallesAmphis,
                        effectifs,
                        affectationsPrecedentes,
                        anneeUniversitaire,
                        { limiteMs: 250, limiteNoeuds: 600 }
                    );

                    const affFiliere = nouvelEssai.affectations.find(a => a.filiereCode === codeFiliere);
                    const ancienNb = meilleurResultat.affectations.filter(a => a.succes).length;
                    const nouveauNb = nouvelEssai.affectations.filter(a => a.succes).length;

                    if (affFiliere && affFiliere.succes && nouveauNb >= ancienNb) {
                        meilleurResultat = nouvelEssai;
                        resolu = true;
                        deplacementsEffectues.push({
                            filiereCode: codeFiliere,
                            matiere: libelleMatiere,
                            de: ancienneDate,
                            vers: nouvelleDate,
                            ecartObtenu: ecartApres
                        });
                        break;
                    } else {
                        filiere.cellules.forEach((c, i) => {
                            Object.keys(c).forEach(k => delete c[k]);
                            Object.assign(c, sauvegardeLigne[i]);
                        });
                        _cacheExamens.delete(filiere);
                    }
                }
            }
        }
    }

    for (const niveauSecours of new Array(1, 2)) {
        if (!(meilleurResultat.affectations || []).some(a => !a.succes)) break;

        const essaiSecours = affecterLocauxFixes(
            planning,
            sallesAmphis,
            effectifs,
            affectationsPrecedentes,
            anneeUniversitaire,
            { niveauSecours }
        );
        const nbAvant = meilleurResultat.affectations.filter(a => a.succes).length;
        const nbSecours = essaiSecours.affectations.filter(a => a.succes).length;
        if (nbSecours > nbAvant) {
            meilleurResultat = essaiSecours;
        }
    }
return { resultat: meilleurResultat, deplacements: deplacementsEffectues };
}



// =================================================
// INITIALISER LES FILTRES
// =================================================

(function initialiserFiltresAffectation() {
    const selectAnnee =
        document.getElementById("anneeAffectationSalles");

    const selectSemestre =
        document.getElementById("semestreAffectationSalles");

    const selectRegime =
        document.getElementById("regimeAffectationSalles");

    const selectSession =
        document.getElementById("sessionAffectationSalles");

    if (
        !selectAnnee ||
        !selectSemestre ||
        !selectRegime ||
        !selectSession
    ) {
        console.error(
            "❌ Filtres d'affectation introuvables dans la page."
        );
        return;
    }

    let calendriersPublies = [];

    // =================================================
    // OUTILS POUR LES FILTRES
    // =================================================
    function valeurTexte(valeur) {
        return valeur == null ? "" : String(valeur).trim();
    }

    function ajouterOption(select, valeur, libelle) {
        const option = document.createElement("option");
        option.value = valeur;
        option.textContent = libelle;
        select.appendChild(option);
    }

    function valeursDistinctes(calendriers, champ) {
        return [
            ...new Set(
                calendriers
                    .map(function (calendrier) {
                        return valeurTexte(calendrier[champ]);
                    })
                    .filter(Boolean)
            )
        ].sort(function (a, b) {
            return a.localeCompare(b, "fr");
        });
    }

    // Reconstruire une liste et conserver la sélection
    // uniquement si elle reste disponible.
    function remplirSelect(
        select,
        valeurs,
        texteInitial,
        fonctionLibelle
    ) {
        const ancienneValeur = select.value;

        select.replaceChildren();

        ajouterOption(select, "", texteInitial);

        valeurs.forEach(function (valeur) {
            ajouterOption(
                select,
                valeur,
                fonctionLibelle
                    ? fonctionLibelle(valeur)
                    : valeur
            );
        });

        if (valeurs.includes(ancienneValeur)) {
            select.value = ancienneValeur;
        } else {
            select.value = "";
        }

        select.disabled = valeurs.length === 0;
    }

    // =================================================
    // ACTUALISATION EN CASCADE
    // Année → Semestre → Régime → Session
    // Uniquement à partir des calendriers publiés
    // =================================================
    function actualiserFiltres() {
        const ancienneAnnee = selectAnnee.value;
        const ancienSemestre = selectSemestre.value;
        const ancienRegime = selectRegime.value;
        const ancienneSession = selectSession.value;

        // 1. Années universitaires publiées
        const annees = valeursDistinctes(
            calendriersPublies,
            "anneeUniversitaire"
        );

        remplirSelect(
            selectAnnee,
            annees,
            annees.length
                ? "Choisir une année universitaire"
                : "Aucune année publiée"
        );

        if (annees.includes(ancienneAnnee)) {
            selectAnnee.value = ancienneAnnee;
        }

        const annee = selectAnnee.value;

        // 2. Semestres de l'année sélectionnée
        const calendriersAnnee = calendriersPublies.filter(
            function (calendrier) {
                return (
                    annee !== "" &&
                    valeurTexte(calendrier.anneeUniversitaire) === annee
                );
            }
        );

        const semestres = valeursDistinctes(
            calendriersAnnee,
            "semestreCode"
        );

        remplirSelect(
            selectSemestre,
            semestres,
            annee
                ? (semestres.length
                    ? "Choisir un semestre"
                    : "Aucun semestre publié")
                : "Choisir d'abord une année"
        );

        if (semestres.includes(ancienSemestre)) {
            selectSemestre.value = ancienSemestre;
        }

        const semestre = selectSemestre.value;

        // 3. Régimes disponibles pour l'année et le semestre
        const calendriersSemestre = calendriersAnnee.filter(
            function (calendrier) {
                return (
                    semestre !== "" &&
                    valeurTexte(calendrier.semestreCode) === semestre
                );
            }
        );

        const regimes = valeursDistinctes(
            calendriersSemestre,
            "regimeCode"
        );

        remplirSelect(
            selectRegime,
            regimes,
            semestre
                ? (regimes.length
                    ? "Choisir un régime"
                    : "Aucun régime publié")
                : "Choisir d'abord un semestre"
        );

        if (regimes.includes(ancienRegime)) {
            selectRegime.value = ancienRegime;
        }

        const regime = selectRegime.value;

        // 4. Sessions disponibles pour la sélection
        const calendriersRegime = calendriersSemestre.filter(
            function (calendrier) {
                return (
                    regime !== "" &&
                    valeurTexte(calendrier.regimeCode) === regime
                );
            }
        );

        const sessionsMap = new Map();

        calendriersRegime.forEach(function (calendrier) {
            const code = valeurTexte(calendrier.sessionCode);

            if (!code) return;

            const libelle =
                valeurTexte(calendrier.sessionLibelle) || code;

            if (!sessionsMap.has(code)) {
                sessionsMap.set(code, libelle);
            }
        });

        const sessions = Array.from(sessionsMap.keys()).sort(
            function (a, b) {
                return a.localeCompare(b, "fr");
            }
        );

        remplirSelect(
            selectSession,
            sessions,
            regime
                ? (sessions.length
                    ? "Choisir une session"
                    : "Aucune session publiée")
                : "Choisir d'abord un régime",
            function (code) {
                return sessionsMap.get(code) || code;
            }
        );

        if (sessions.includes(ancienneSession)) {
            selectSession.value = ancienneSession;
        }

        console.log("✓ Filtres actualisés :", {
            annee: selectAnnee.value,
            semestre: selectSemestre.value,
            regime: selectRegime.value,
            session: selectSession.value
        });
    }

    // =================================================
    // ÉVÉNEMENTS DES FILTRES
    // =================================================
    selectAnnee.addEventListener(
        "change",
        actualiserFiltres
    );

    selectSemestre.addEventListener(
        "change",
        actualiserFiltres
    );

    selectRegime.addEventListener(
        "change",
        actualiserFiltres
    );

    // =================================================
    // SOURCE UNIQUE : CALENDRIERS PUBLIÉS
    // =================================================
    [
        selectAnnee,
        selectSemestre,
        selectRegime,
        selectSession
    ].forEach(function (select) {
        select.disabled = true;
    });

    onSnapshot(
        collection(db, "calendriers"),

        function (snapshot) {
            calendriersPublies = snapshot.docs
                .map(function (documentFirestore) {
                    return {
                        id: documentFirestore.id,
                        ...documentFirestore.data()
                    };
                })
                .filter(function (calendrier) {
                    return calendrier.statut === "publie";
                });

            actualiserFiltres();

            console.log(
                "✓ Calendriers publiés chargés pour les filtres :",
                calendriersPublies.length
            );
        },

        function (erreur) {
            console.error(
                "❌ Erreur de lecture des calendriers publiés :",
                erreur
            );

            [
                selectAnnee,
                selectSemestre,
                selectRegime,
                selectSession
            ].forEach(function (select) {
                select.replaceChildren();

                ajouterOption(
                    select,
                    "",
                    "Erreur de chargement"
                );

                select.disabled = true;
            });
        }
    );
})();

/* =================================================
   GÉNÉRER LES AFFECTATIONS DE TOUS LES CALENDRIERS
   (écriture réelle dans Firestore)
================================================= */

const btnGenererAffectations = document.getElementById("btnGenererAffectations");

if (btnGenererAffectations) {
    btnGenererAffectations.addEventListener("click", async function () {
        const statut = document.getElementById("statutAffectationSalles");
        const resume = document.getElementById("resumeAffectationSalles");

        btnGenererAffectations.disabled = true;

        if (statut) {
            statut.textContent = "Chargement des calendriers enregistrés...";
        }

        try {
            let donnees = window.generationExamens.obtenirDonnees();
            if (!donnees.sallesAmphis?.length || !donnees.effectifs?.length) {
                await window.generationExamens.chargerDonnees();
                donnees = window.generationExamens.obtenirDonnees();
            }
            const sallesAmphis = donnees.sallesAmphis || [];
            const effectifs = donnees.effectifs || [];
            catalogueLocauxValide(sallesAmphis);

            if (sallesAmphis.length === 0 || effectifs.length === 0) {
                throw new Error("Les salles/amphis ou les effectifs sont absents.");
            }

            const annee = document.getElementById("anneeAffectationSalles")?.value;
            const semestre = document.getElementById("semestreAffectationSalles")?.value;
            const regime = document.getElementById("regimeAffectationSalles")?.value;
            const session = document.getElementById("sessionAffectationSalles")?.value;

            if (!annee || !semestre || !regime || !session) {
                throw new Error(
                    "Veuillez sélectionner l'année, le semestre, le régime et la session avant de générer les affectations."
                );
            }

            const snapshot = await getDocs(collection(db, "calendriers"));

            if (snapshot.empty) {
                throw new Error("Aucun calendrier enregistré dans Firestore.");
            }

           const calendriersSelectionnes = snapshot.docs.filter(function (documentCalendrier) {
                const calendrier = documentCalendrier.data();
                return (
                    calendrier.statut === "publie" &&
                    String(calendrier.anneeUniversitaire ?? "").trim() === annee &&
                    String(calendrier.semestreCode ?? "").trim() === semestre &&
                    String(calendrier.regimeCode ?? "").trim() === regime &&
                    String(calendrier.sessionCode ?? "").trim() === session
                );
            });

            console.log("=== DIAGNOSTIC DES CALENDRIERS FILTRÉS ===", {
                annee, semestre, regime, session,
                nombreTrouve: calendriersSelectionnes.length,
                calendriers: calendriersSelectionnes.map(function (d) {
                    const c = d.data();
                    return {
                        id: d.id,
                        anneeUniversitaire: c.anneeUniversitaire,
                        semestreCode: c.semestreCode,
                        regimeCode: c.regimeCode,
                        sessionCode: c.sessionCode
                    };
                })
            });

            if (calendriersSelectionnes.length === 0) {
                throw new Error(
                    "Aucun calendrier trouvé pour la sélection : " +
                    annee + " / " + semestre + " / " + regime + " / " + session + "."
                );
            }

            let calendriersTraites = 0;
            let calendriersEnregistres = 0;
            let calendriersEnErreur = 0;
            const erreurs = [];
            const notesReamenagement = [];
            const calendriersAEnregistrer = [];

            // Classement
            const calendriersTries = classerCalendriersPourAffectation(calendriersSelectionnes, effectifs);

            // Accumuler les affectations réussies des calendriers précédents
            const reservationsExternes = reservationsHorsSelection(snapshot.docs, calendriersSelectionnes, sallesAmphis, effectifs);
            const affectationsPrecedentesGlobales = reservationsExternes.slice();

            for (const documentCalendrier of calendriersTries) {
                const donneesCalendrier = documentCalendrier.data();
                const planning = donneesCalendrier.planning;

                if (!planning || !Array.isArray(planning.filieres)) {
                    calendriersEnErreur++;
                    erreurs.push(
                        documentCalendrier.id +
                        " : structure du planning invalide."
                    );
                    continue;
                }

                try {
                    validerPlanningDates(planning);
                } catch (erreur) {
                    console.error(
                        "ÉCHEC DE VALIDATION DU PLANNING :",
                        documentCalendrier.id,
                        erreur
                    );

                    calendriersEnErreur++;

                    erreurs.push(
                        documentCalendrier.id + " : " + erreur.message
                    );

                    continue;
                }

                console.log("PRÉPARATION DE L'APPEL À AFFECTER :", {
                    calendrier: documentCalendrier.id,
                    nombreFilieres: planning.filieres.length,
                    nombreSalles: sallesAmphis.length,
                    nombreEffectifs: effectifs.length,
                    reservationsPrecedentes: affectationsPrecedentesGlobales.length
                });

                calendriersTraites++;
    if (statut) {
                    statut.textContent = "Affectation en cours (" + calendriersTraites + "/" + calendriersTries.length + ") : " + documentCalendrier.id + "...";
                }
                await new Promise(resolve => setTimeout(resolve, 10));
                // Appel avec les affectations déjà préparées des calendriers précédents
                                let resultat = window.affecterLocauxFixes(
                    planning,
                    sallesAmphis,
                    effectifs,
                    affectationsPrecedentesGlobales,
                    donneesCalendrier.anneeUniversitaire
                );

                if (resultat && !resultat.succes) {
                    const rattrapage = tenterAffectationAvecDeplacementMatieres(
                        planning,
                        sallesAmphis,
                        effectifs,
                        affectationsPrecedentesGlobales,
                        donneesCalendrier.anneeUniversitaire,
                        resultat
                    );
                    resultat = rattrapage.resultat;

                    rattrapage.deplacements.forEach(d => {
                        notesReamenagement.push(
                            "🔄 " + documentCalendrier.id + " (" + d.filiereCode + ") : " +
                            d.matiere + " déplacée de " + d.de + " vers " + d.vers +
                            " [écart créneaux : " + d.ecartObtenu + "]"
                        );
                    });
                }


                if (!resultat || !Array.isArray(resultat.affectations)) {
                    calendriersEnErreur++;

                    erreurs.push(
                        documentCalendrier.id +
                        " : " + (resultat?.message || "résultat d'affectation invalide.")
                    );
                    continue;
                }

                console.group("Diagnostic affectations : " + documentCalendrier.id);
                console.log("Message général :", resultat.message);
                console.table(
                    resultat.affectations.map(function (a) {
                        return {
                            filiereCode: a.filiereCode,
                            succes: a.succes,
                            effectif: a.effectif,
                            message: a.message,
                            locaux: a.locaux
                        };
                    })
                );
                console.groupEnd();

                const affectationsParFiliere = new Map(
                    resultat.affectations.map(function (affectation) {
                        return [affectation.filiereCode, affectation];
                    })
                );

                let erreursCalendrier = 0;

                // Reporter les locaux dans les filières sans perdre
                // les affectations réussies lorsqu'une autre échoue.
                const filieresMisesAJour = planning.filieres.map(function (filiere) {
                    const affectation = affectationsParFiliere.get(
                        filiere.filiereCode
                    );

                    if (
                        !affectation ||
                        !affectation.succes ||
                        !Array.isArray(affectation.locaux) ||
                        affectation.locaux.length === 0
                    ) {
                        erreursCalendrier++;

                        erreurs.push(
                            documentCalendrier.id +
                            " — filière " + filiere.filiereCode +
                            " : " + (affectation?.message || "affectation impossible ou manquante.")
                        );

                        // Vider les anciens locaux : ils ne sont pas réservés pour les
                        // calendriers suivants et pourraient provoquer des conflits.
                        return { ...filiere, amphis: [], repartitionLocaux: null };
                    }

                    return {
                        ...filiere,
                        amphis: affectation.locaux,
                        repartitionLocaux: affectation.repartitionLocaux
                    };
                });

                if (erreursCalendrier > 0) {
                    calendriersEnErreur++;

                    console.warn(
                        "Calendrier partiellement affecté :",
                        documentCalendrier.id,
                        erreursCalendrier,
                        "filière(s) en échec."
                    );
                }

                const planningMisAJour = {
                    ...planning,
                    filieres: filieresMisesAJour
                };

                // Conserver le résultat pour la validation globale.
                calendriersAEnregistrer.push({
                    id: documentCalendrier.id,
                    planning: planningMisAJour
                });

                // Ajouter uniquement les affectations réussies
                // pour les contrôles des calendriers suivants.
                for (const aff of resultat.affectations) {
                    if (
                        !aff.succes ||
                        !Array.isArray(aff.locaux) ||
                        aff.locaux.length === 0
                    ) {
                        continue;
                    }

                    const filiereComplete = filieresMisesAJour.find(
                        function (f) {
                            return f.filiereCode === aff.filiereCode;
                        }
                    );

                    if (filiereComplete) {
                        affectationsPrecedentesGlobales.push({
                            calendrierId: documentCalendrier.id,
                            planning: planningMisAJour,
                            filiere: filiereAvecNiveau(filiereComplete, planning.niveauCode),
                            locaux: aff.locaux,
                            repartitionLocaux: aff.repartitionLocaux
                        });
                    }
                }
            }

            // =================================================
            // VALIDATION GLOBALE
            // =================================================
            const anomaliesGlobales = [];

            if (calendriersEnErreur > 0) {
                anomaliesGlobales.push(
                    "Au moins un calendrier comporte une erreur d'affectation."
                );
            }

            if (calendriersAEnregistrer.length !== calendriersSelectionnes.length) {
                anomaliesGlobales.push(
                    "Tous les calendriers sélectionnés n'ont pas été préparés (" +
                    calendriersAEnregistrer.length + " / " + calendriersSelectionnes.length + ")."
                );
            }

            anomaliesGlobales.push(...verifierAffectationsPartagees(
                calendriersAEnregistrer.map(e => ({
                    ...e,
                    anneeUniversitaire: calendriersSelectionnes.find(d => d.id === e.id).data().anneeUniversitaire
                })),
                sallesAmphis,
                effectifs,
                reservationsExternes
            ));

            console.table(anomaliesGlobales.map(function (m) {
                return { anomalie: m };
            }));

            // =================================================
            // BLOQUER L'ÉCRITURE EN CAS DE VRAI CONFLIT DE LOCAUX
            // =================================================
            const conflitsBloquants = anomaliesGlobales.filter(function (m) {
                return m.includes("Capacité cumulée") || m.includes("Partage entre niveaux");
            });

            if (conflitsBloquants.length > 0) {
                if (statut) {
                    statut.textContent =
                        "Enregistrement annulé : " + conflitsBloquants.length + " conflit(s) de locaux.";
                }
                if (resume) {
                    resume.textContent = conflitsBloquants.join("\n");
                }
                return; // le bloc finally réactive le bouton
            }

            // =================================================
            // ÉCRITURE RÉELLE DANS FIRESTORE
            // =================================================
            if (statut) {
                statut.textContent = "Contrôles terminés. Enregistrement en cours...";
            }

                                   // Nettoie uniquement les valeurs undefined sans altérer les Date ni les Timestamp Firestore
            function nettoyerPourFirestore(val) {
                if (val === undefined) return null;
                if (val === null || typeof val !== "object") return val;
                if (val instanceof Date || typeof val.toDate === "function") return val;
                if (Array.isArray(val)) return val.map(nettoyerPourFirestore);
                const propre = {};
                for (const [k, v] of Object.entries(val)) {
                    if (v !== undefined) {
                        propre[k] = nettoyerPourFirestore(v);
                    }
                }
                return propre;
            }

                       if (calendriersAEnregistrer.length > 0) {
                let cacheLocal = {};
                try {
                    cacheLocal = JSON.parse(localStorage.getItem("calendriersFSGF") || "{}");
                } catch (_) { /* ignore */ }

                for (const element of calendriersAEnregistrer) {
                    const planningPropre = nettoyerPourFirestore(element.planning);
                    await updateDoc(
                        doc(db, "calendriers", element.id),
                        { planning: planningPropre }
                    );
                    calendriersEnregistres++;

                    // Synchronisation immédiate du cache local Admin (0 lecture Firestore)
                    if (cacheLocal[element.id]) {
                        cacheLocal[element.id].planning = planningPropre;
                        cacheLocal[element.id].modifieLe = new Date().toISOString();
                    }
                }

                try {
                    localStorage.setItem("calendriersFSGF", JSON.stringify(cacheLocal));
                } catch (_) { /* ignore */ }

                window.dispatchEvent(new Event("calendriersLocauxMisAJour"));
            }

            const bilan =
                "Calendriers correspondant aux filtres : " +
                calendriersSelectionnes.length +
                " | Traités : " + calendriersTraites +
                " | Enregistrés : " + calendriersEnregistres +
                " | En erreur : " + calendriersEnErreur;

            if (statut) {
                statut.textContent =
                    bilan +
                    " | Anomalies détectées : " +
                    anomaliesGlobales.length;
            }

            if (resume) {
                const lignesResume = [bilan];

                if (erreurs.length > 0) {
                    lignesResume.push(
                        "Erreurs d'affectation :",
                        ...erreurs
                    );
                }

                if (anomaliesGlobales.length > 0) {
                    lignesResume.push(
                        "Anomalies détectées :",
                        ...anomaliesGlobales
                    );
                }
                if (notesReamenagement.length > 0) {
                        lignesResume.push(
                     "Réaménagements de créneaux effectués :",
                         ...notesReamenagement
                      );
                        }

                resume.textContent = lignesResume.join("\n");
            }

            console.log("Bilan des affectations :", {
                total: calendriersSelectionnes.length,
                totalFirestore: snapshot.size,
                traites: calendriersTraites,
                enregistres: calendriersEnregistres,
                erreurs: erreurs
            });

        } catch (erreur) {
            console.error("Erreur lors de la génération des affectations :", erreur);
            if (statut) {
                statut.textContent = "Échec : " + erreur.message;
            }
        } finally {
            btnGenererAffectations.disabled = false;
        }
    });
}

/* =====================================================
   CONTRÔLER LES AFFECTATIONS EXISTANTES
===================================================== */
(function installerControleAffectations() {
    const bouton = document.getElementById("btnControlerAffectations");
    if (!bouton || bouton.dataset.controleInstalle === "oui") return;
    bouton.dataset.controleInstalle = "oui";
    bouton.addEventListener("click", async function () {
        const statut = document.getElementById("statutAffectationSalles"), resume = document.getElementById("resumeAffectationSalles");
        bouton.disabled = true;
        try {
            const filtres = ["anneeAffectationSalles", "semestreAffectationSalles", "regimeAffectationSalles", "sessionAffectationSalles"].map(id => document.getElementById(id)?.value);
            if (filtres.some(v => !v)) throw new Error("Veuillez sélectionner l'année, le semestre, le régime et la session.");
            let donnees = window.generationExamens.obtenirDonnees();
            if (!donnees.sallesAmphis?.length || !donnees.effectifs?.length) {
                await window.generationExamens.chargerDonnees();
                donnees = window.generationExamens.obtenirDonnees();
            }
            const salles = donnees.sallesAmphis || [], effectifs = donnees.effectifs || [];

            catalogueLocauxValide(salles);
            const resultat = await getDocs(collection(db, "calendriers"));
            const selection = resultat.docs.filter(d => ["anneeUniversitaire", "semestreCode", "regimeCode", "sessionCode"].every((k, i) => String(d.data()[k] ?? "").trim() === filtres[i]));
            if (!selection.length) throw new Error("Aucun calendrier trouvé pour les filtres sélectionnés.");
            const externes = reservationsHorsSelection(resultat.docs, selection, salles, effectifs);
            const anomalies = verifierAffectationsPartagees(selection.map(d => ({ id: d.id, ...d.data() })), salles, effectifs, externes);
            console.table(anomalies.map(probleme => ({ probleme })));
            if (statut) statut.textContent = anomalies.length ? "Contrôle terminé : " + anomalies.length + " anomalie(s) détectée(s)." : "Contrôle terminé : aucune anomalie détectée.";
            if (resume) resume.textContent = "Calendriers correspondant aux filtres : " + selection.length + " | Réservations externes : " + externes.length + " | Anomalies : " + anomalies.length + (anomalies.length ? "\n" + anomalies.join("\n") : "");
        } catch (erreur) { console.error(erreur); if (statut) statut.textContent = "Échec : " + erreur.message; if (resume) resume.textContent = "Contrôle impossible : " + erreur.message; }
        finally { bouton.disabled = false; }
    });
})();

/* =================================================
   DIAGNOSTICS
================================================= */

window.diagnostiquerFiltresAffectation = async function () {
    const annee = document.getElementById("anneeAffectationSalles")?.value;
    const semestre = document.getElementById("semestreAffectationSalles")?.value;
    const regime = document.getElementById("regimeAffectationSalles")?.value;
    const session = document.getElementById("sessionAffectationSalles")?.value;

    if (!annee || !semestre || !regime || !session) {
        console.warn("Sélection incomplète : choisissez les quatre filtres.");
        return;
    }

    try {
        const snapshot = await getDocs(collection(db, "calendriers"));

        const resultats = snapshot.docs
            .filter(function (d) {
                const c = d.data();
                return (
                    String(c.anneeUniversitaire ?? "").trim() === annee &&
                    String(c.semestreCode ?? "").trim() === semestre &&
                    String(c.regimeCode ?? "").trim() === regime &&
                    String(c.sessionCode ?? "").trim() === session
                );
            })
            .map(function (d) {
                const c = d.data();
                return {
                    id: d.id,
                    anneeUniversitaire: c.anneeUniversitaire,
                    semestreCode: c.semestreCode,
                    regimeCode: c.regimeCode,
                    sessionCode: c.sessionCode,
                    nombreFilieres: Array.isArray(c.planning?.filieres)
                        ? c.planning.filieres.length
                        : "Planning absent ou invalide"
                };
            });

        console.log("Filtres sélectionnés :", { annee, semestre, regime, session });
        console.log("Nombre de calendriers correspondants :", resultats.length);
        console.table(resultats);
    } catch (erreur) {
        console.error("Erreur du diagnostic en lecture seule :", erreur);
    }
};

window.diagnostiquerTousLesCalendriers = async function () {
    try {
        const snapshot = await getDocs(collection(db, "calendriers"));
        const resultats = snapshot.docs.map(function (d) {
            const c = d.data();
            return {
                id: d.id,
                annee: c.anneeUniversitaire,
                semestre: c.semestreCode,
                regime: c.regimeCode,
                session: c.sessionCode,
                nombreFilieres: Array.isArray(c.planning?.filieres)
                    ? c.planning.filieres.length
                    : 0
            };
        });
        console.table(resultats);
        console.log("Nombre total de calendriers :", resultats.length);
    } catch (erreur) {
        console.error("Erreur du diagnostic :", erreur);
    }
};

window.diagnostiquerDatesAffectations = async function () {
    try {
        const snapshot = await getDocs(collection(db, "calendriers"));

        for (const documentCalendrier of snapshot.docs) {
            const donnees = documentCalendrier.data();
            const planning = donnees.planning;

            if (!planning || !Array.isArray(planning.filieres)) continue;

            const cellule = planning.filieres
                .flatMap(filiere => filiere.cellules || [])
                .find(cellule => cellule.estOccupee);

            if (cellule) {
                console.log("Diagnostic date/créneau :", documentCalendrier.id, {
                    date: cellule.date,
                    typeDate: typeof cellule.date,
                    creneauOrdre: cellule.creneauOrdre,
                    estOccupee: cellule.estOccupee
                });
                return;
            }
        }

        console.warn("Aucune cellule occupée trouvée.");
    } catch (erreur) {
        console.error("Erreur du diagnostic :", erreur);
    }
};

/* =====================================================
   VUE D'OCCUPATION PAR LOCAL (AVEC LÉGENDE, FILTRES & EXCEL)
===================================================== */

document.addEventListener("click", async function (evenement) {
    const bouton = evenement.target.closest("#btnVueOccupationLocaux");
    if (!bouton) return;

    const zone = document.querySelector("#siad #zoneOccupationLocaux")
        || document.getElementById("zoneOccupationLocaux");
    if (!zone) return;

    if (zone.dataset.affiche === "oui") {
        zone.innerHTML = "";
        zone.style.display = "none";
        zone.dataset.affiche = "non";
        bouton.textContent = "📊 Afficher l'occupation par local";
        return;
    }

    const annee = document.getElementById("anneeSIAD")?.value
        || document.getElementById("anneeAffectationSalles")?.value;
    const session = document.getElementById("sessionSIAD")?.value
        || document.getElementById("sessionAffectationSalles")?.value;

    if (!annee || !session) {
        zone.style.display = "block";
        zone.innerHTML = "<p style='color:#b45309;font-weight:bold;'>⚠️ Sélectionnez d'abord une année universitaire et une session dans SIAD.</p>";
        return;
    }

    bouton.disabled = true;
    zone.style.display = "block";
    zone.innerHTML = "<p>⏳ Chargement de la matrice des locaux depuis Firestore...</p>";

    function formaterDateCourteFR(cleISO) {
        const [a, m, j] = cleISO.split("-").map(Number);
        const d = new Date(Date.UTC(a, m - 1, j));
        const jours = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
        return jours[d.getUTCDay()] + " " + String(j).padStart(2, "0") + "/" + String(m).padStart(2, "0") + "/" + a;
    }

    function determinerCategorieLocal(salleDoc, code) {
        const typeNorm = normaliserCode(salleDoc.type ?? salleDoc.typeLocal ?? "");
        const libNorm = normaliserCode(salleDoc.libelle ?? "");
        if (typeNorm.includes("AMPHI") || (typeNorm === "" && libNorm.includes("AMPHI"))) {
            return "amphi";
        }
        if (typeNorm.includes("SALLE") || libNorm.includes("SALLE")) {
            return "salle";
        }
        return /^A\s*\d|^AMPHI/i.test(code) ? "amphi" : "salle";
    }

    try {
        const [snapCalendriers, snapSalles, snapEffectifs] = await Promise.all([
            getDocs(collection(db, "calendriers")),
            getDocs(collection(db, "salles_amphis")),
            getDocs(collection(db, "effectifs"))
        ]);

               const salles = snapSalles.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(s => s && (s.code || s.id))
            .map(s => {
                const code = String(s.code ?? s.id).trim();
                return {
                    code: code,
                    capacite: Number(s.capacite) || 0,
                    categorie: determinerCategorieLocal(s, code),
                    disponible: normaliserCode(s.disponible ?? "OUI") === "OUI"
                };
            })
            .sort((a, b) => a.code.localeCompare(b.code, "fr", { numeric: true }));


        const effectifs = snapEffectifs.docs.map(d => d.data());

        const calendriersSession = snapCalendriers.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(c =>
                c.statut === "publie" &&
                String(c.anneeUniversitaire ?? "").trim() === annee &&
                String(c.sessionCode ?? "").trim() === session
            );

        if (calendriersSession.length === 0) {
            zone.innerHTML = "<p class='siad-message'>Aucun calendrier publié trouvé pour " + annee + " / " + session + ".</p>";
            return;
        }

        if (salles.length === 0) {
            zone.innerHTML = "<p class='siad-message'>Aucun local trouvé dans la collection salles_amphis.</p>";
            return;
        }

        const mapCreneaux = new Map();
        const mapOccupations = new Map();

        calendriersSession.forEach(cal => {
            const planning = cal.planning;
            if (!planning || !Array.isArray(planning.filieres)) return;

            planning.filieres.forEach(filiere => {
                const locaux = Array.isArray(filiere.amphis) ? filiere.amphis : [];
                const repartition = Array.isArray(filiere.repartitionLocaux) ? filiere.repartitionLocaux : [];

                let effectifFiliere = null;
                try {
                    effectifFiliere = lireEffectifStrict(effectifs, cal.anneeUniversitaire, planning.niveauCode, filiere.filiereCode);
                } catch (_) { /* ignore */ }

                (filiere.cellules || []).forEach(cellule => {
                    const dateISO = jourCivilCelluleAffectation(cellule);
                    const ordre = Number(cellule.creneauOrdre);
                    const cleCreneau = dateISO + "|" + ordre;

                    if (!mapCreneaux.has(cleCreneau)) {
                        const horaire = (cellule.heureDebutAffichage && cellule.heureFinAffichage)
                            ? cellule.heureDebutAffichage + " - " + cellule.heureFinAffichage
                            : "Créneau " + ordre;
                        mapCreneaux.set(cleCreneau, { cle: cleCreneau, dateISO, ordre, horaire });
                    }

                    if (cellule.estOccupee === true && locaux.length > 0) {
                        locaux.forEach(codeLocal => {
                            const codeNorm = String(codeLocal).trim();
                            const repLocal = repartition.find(r => String(r.codeLocal).trim() === codeNorm);
                            const nbEtudiants = repLocal
                                ? Number(repLocal.effectif)
                                : (locaux.length === 1 && effectifFiliere ? effectifFiliere : 0);

                            const cleOcc = codeNorm + "@@" + cleCreneau;
                            if (!mapOccupations.has(cleOcc)) {
                                mapOccupations.set(cleOcc, []);
                            }
                            mapOccupations.get(cleOcc).push({
                                filiere: filiere.filiereCode,
                                matiere: cellule.matiereLibelle || "",
                                effectif: nbEtudiants
                            });
                        });
                    }
                });
            });
        });

        const creneauxTries = Array.from(mapCreneaux.values()).sort((a, b) =>
            a.dateISO.localeCompare(b.dateISO) || a.ordre - b.ordre
        );

        const groupesDates = [];
        creneauxTries.forEach(cr => {
            let g = groupesDates.find(x => x.dateISO === cr.dateISO);
            if (!g) {
                g = { dateISO: cr.dateISO, creneaux: [] };
                groupesDates.push(g);
            }
            g.creneaux.push(cr);
        });

        const table = document.createElement("table");
        table.className = "siad-table";
        table.style.borderCollapse = "collapse";
        table.style.width = "100%";
        table.style.fontSize = "13px";

        const thead = document.createElement("thead");
        const trDates = document.createElement("tr");
        const thLocal = document.createElement("th");
        thLocal.textContent = "LOCAL (CAPACITÉ)";
        thLocal.rowSpan = 2;
        thLocal.style.position = "sticky";
        thLocal.style.left = "0";
        thLocal.style.background = "#163A5F";
        thLocal.style.color = "#ffffff";
        thLocal.style.zIndex = "2";
        trDates.appendChild(thLocal);

        groupesDates.forEach(g => {
            const th = document.createElement("th");
            th.textContent = formaterDateCourteFR(g.dateISO);
            th.colSpan = g.creneaux.length;
            trDates.appendChild(th);
        });
        thead.appendChild(trDates);

        const trCreneaux = document.createElement("tr");
        groupesDates.forEach(g => {
            g.creneaux.forEach(cr => {
                const th = document.createElement("th");
                th.textContent = "C" + cr.ordre + " (" + cr.horaire + ")";
                trCreneaux.appendChild(th);
            });
        });
        thead.appendChild(trCreneaux);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");

        salles.forEach(salle => {
            const capacite = Number(salle.capacite);
            const tr = document.createElement("tr");
            tr.dataset.categorie = salle.categorie;

            const creneauxLibres = [];

            const tdNom = document.createElement("th");
            tdNom.innerHTML = "<strong>" + salle.code + "</strong> <span style='color:#64748b;'>(" + capacite + " pl.)</span>";
            tdNom.style.position = "sticky";
            tdNom.style.left = "0";
            tdNom.style.background = "#f8fafc";
            tdNom.style.whiteSpace = "nowrap";
            tdNom.style.zIndex = "1";
            tr.appendChild(tdNom);

            creneauxTries.forEach(cr => {
                const td = document.createElement("td");
                const cleOcc = salle.code + "@@" + cr.dateISO + "|" + cr.ordre;
                const liste = mapOccupations.get(cleOcc) || [];

                               if (liste.length === 0) {
                    if (!salle.disponible) {
                        td.textContent = "Indisponible";
                        td.style.setProperty("background-color", "rgb(191, 191, 191)", "important");
                        td.style.setProperty("color", "#1e293b", "important");
                        td.style.fontStyle = "italic";
                        td.style.textAlign = "center";
                    } else {
                        creneauxLibres.push(cr.cle);
                        td.textContent = "Libre";
                        td.style.setProperty("background-color", "#ffffff", "important");
                        td.style.setProperty("color", "#0f172a", "important");
                        td.style.textAlign = "center";
                    }
                } else {

                    const totalEtudiants = liste.reduce((s, item) => s + item.effectif, 0);
                    const taux = capacite > 0 ? Math.round((totalEtudiants / capacite) * 100) : 0;

                    const details = liste.map(item =>
                        "<div><strong>" + item.filiere + "</strong>" +
                        (item.effectif ? " (" + item.effectif + ")" : "") +
                        "<br><small style='color:#475569;'>" + item.matiere + "</small></div>"
                    ).join("<hr style='margin:3px 0;border:0;border-top:1px dashed #cbd5e1;'>");

                    td.innerHTML = details +
                        "<div style='margin-top:4px;font-size:11px;font-weight:bold;'>" +
                        totalEtudiants + "/" + capacite + " pl. (" + taux + "%)</div>";
if (totalEtudiants > capaciteMaxAutorisee(capacite)) {
    td.style.setProperty("background-color", "#fecaca", "important");
    td.style.setProperty("color", "#7f1d1d", "important");
    td.style.setProperty("border", "2px solid #dc2626", "important");
} else if (totalEtudiants > capacite) {
    td.style.setProperty("background-color", "#fed7aa", "important");
    td.style.setProperty("color", "#9a3412", "important");
    td.style.setProperty("border", "1px solid #f97316", "important");
} else if (taux >= 85) {

    td.style.setProperty("background-color", "#fef08a", "important");
    td.style.setProperty("color", "#854d0e", "important");
} else if (taux < 58) {
    td.style.setProperty("background-color", "#ede9fe", "important");
    td.style.setProperty("color", "#5b21b6", "important");
    td.style.setProperty("border", "1px solid #8b5cf6", "important");
} else {
    td.style.setProperty("background-color", "#dbeafe", "important");
    td.style.setProperty("color", "#1e40af", "important");
}
}
tr.appendChild(td);
});
tr.dataset.libres = creneauxLibres.join(",");
tbody.appendChild(tr);
});
table.appendChild(tbody);
const wrapper = document.createElement("div");
wrapper.className = "siad-table-wrapper";
wrapper.style.cssText = "display:block !important; width:100% !important; overflow-x:auto; visibility:visible !important; opacity:1 !important;";
wrapper.appendChild(table);
const libelleSession = document.getElementById("sessionSIAD")?.selectedOptions?.[0]?.textContent?.trim() || session;
        const optionsCreneaux = creneauxTries.map(function (cr) {
            return '<option value="' + cr.cle + '">' + formaterDateCourteFR(cr.dateISO) + ' — C' + cr.ordre + ' (' + cr.horaire + ')</option>';
        }).join("");

        const enteteOccupation = document.createElement("div");
        enteteOccupation.style.cssText = "margin-bottom: 12px; padding: 14px; background: #ffffff; border: 1px solid #d5dfea; border-radius: 8px;";
        enteteOccupation.innerHTML =
            '<h3 class="siad-section-titre" style="margin: 0 0 10px 0; color: #163A5F;">🏢 Détail d\'occupation par local — ' + libelleSession + ' (' + annee + ')</h3>' +
               '<div style="display: flex; flex-wrap: wrap; gap: 14px; align-items: center; font-size: 13px; color: #334155; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0;">' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #ffffff; border: 1px solid #22c55e; border-radius: 3px; display: inline-block;"></span><strong>Libre</strong> : local disponible</span>' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #bfbfbf; border: 1px solid #737373; border-radius: 3px; display: inline-block;"></span><strong>Indisponible</strong> : local fermé / hors service</span>' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #ede9fe; border: 1px solid #8b5cf6; border-radius: 3px; display: inline-block;"></span><strong>Sous-occupation (&lt; 58 %)</strong> : remplissage faible</span>' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #dbeafe; border: 1px solid #3b82f6; border-radius: 3px; display: inline-block;"></span><strong>Occupé (58 % – 84 %)</strong> : remplissage normal</span>' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #fef08a; border: 1px solid #eab308; border-radius: 3px; display: inline-block;"></span><strong>Forte occupation (≥ 85 %)</strong> : proche de la capacité maximale</span>' +
              '<span style="display: inline-flex; align-items: center; gap: 6px;"><span style="width: 15px; height: 15px; background: #fecaca; border: 2px solid #dc2626; border-radius: 3px; display: inline-block;"></span><strong>Surcharge (&gt; 100 %)</strong> : capacité dépassée</span>' +
              '</div>' +

            '<div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 13px;">' +
                '<label style="font-weight: 600; color: #1e293b;">Type de local : ' +
                    '<select id="filtreTypeLocalOccupation" style="margin-left: 6px; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff;">' +
                        '<option value="tous">Tous (' + salles.length + ')</option>' +
                        '<option value="amphi">Amphis uniquement (' + salles.filter(s => s.categorie === "amphi").length + ')</option>' +
                        '<option value="salle">Salles uniquement (' + salles.filter(s => s.categorie === "salle").length + ')</option>' +
                    '</select>' +
                '</label>' +
                '<label style="font-weight: 600; color: #1e293b;">Libres uniquement sur le créneau : ' +
                    '<select id="filtreCreneauLibreOccupation" style="margin-left: 6px; padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff;">' +
                        '<option value="">— Afficher tous les locaux —</option>' +
                        optionsCreneaux +
                    '</select>' +
                '</label>' +
                '<span id="compteurLocauxFiltres" style="margin-left: auto; font-weight: 600; color: #163A5F;">' + salles.length + ' local/aux affiché(s)</span>' +
                '<button id="btnExporterOccupationExcel" type="button" style="padding: 7px 12px; background: #16805D; color: #ffffff; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;">📥 Exporter en Excel</button>' +
            '</div>';

               const sectionSiad = document.getElementById("siad");
        if (sectionSiad) {
            sectionSiad.style.display = "block";
        }
       // Style d'impression (saut de page + ajustement 100 % largeur sans coupure à droite)
        const nbColsOcc = 1 + creneauxTries.length;
        const fontSizeOcc = nbColsOcc > 30 ? "7.2px" : nbColsOcc > 22 ? "8px" : nbColsOcc > 14 ? "9px" : "10px";
        const padOcc = nbColsOcc > 22 ? "3px 3px" : "4px 5px";

        let stylePage = document.getElementById("styleOccupationLocauxPage");
        if (!stylePage) {
            stylePage = document.createElement("style");
            stylePage.id = "styleOccupationLocauxPage";
            document.head.appendChild(stylePage);
        }
        stylePage.textContent =
            "#zoneOccupationLocaux.vue-page-occupation { min-height: 100vh !important; background: #f8fafc !important; padding: 18px !important; border-radius: 10px; border: 1px solid #cbd5e1; box-sizing: border-box; }" +
            "@page { size: A3 landscape; margin: 6mm; }" +
            "@media print {" +
                ".entete-admin, .menu-admin, .pied-page-admin, .carte-admin > h2 { display: none !important; }" +
                ".espace-admin, .carte-admin, #siad, #zoneSIAD { width: 100% !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; border: none !important; box-shadow: none !important; background: #ffffff !important; }" +
                "#zoneOccupationLocaux { page-break-before: always !important; break-before: page !important; min-height: auto !important; width: 100% !important; max-width: 100% !important; padding: 0 !important; margin: 0 !important; background: #ffffff !important; border: none !important; overflow: visible !important; }" +
                "#zoneOccupationLocaux .siad-table-wrapper { width: 100% !important; overflow: visible !important; }" +
                "#zoneOccupationLocaux .siad-table { width: 100% !important; min-width: 0 !important; table-layout: fixed !important; font-size: " + fontSizeOcc + " !important; }" +
                "#zoneOccupationLocaux .siad-table th, #zoneOccupationLocaux .siad-table td { font-size: " + fontSizeOcc + " !important; padding: " + padOcc + " !important; white-space: normal !important; word-break: break-word !important; overflow-wrap: anywhere !important; line-height: 1.15 !important; position: static !important; }" +
                "#zoneOccupationLocaux .siad-table thead tr:first-child th:first-child, #zoneOccupationLocaux .siad-table tbody th:first-child { width: 72px !important; }" +
                "#zoneOccupationLocaux .siad-table small, #zoneOccupationLocaux .siad-table div { font-size: inherit !important; line-height: 1.1 !important; }" +
                "#filtreTypeLocalOccupation, #filtreCreneauLibreOccupation, #btnExporterOccupationExcel, #btnImprimerOccupationLocaux, #btnRetourHautSIAD, #btnVueOccupationLocaux { display: none !important; }" +
            "}";


        // Barre de navigation (Retour aux indicateurs SIAD + Imprimer)
        const barreNav = document.createElement("div");
        barreNav.style.cssText = "display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; gap:10px; flex-wrap:wrap;";
        barreNav.innerHTML =
            '<button id="btnRetourHautSIAD" type="button" style="padding:7px 14px; background:#334155; color:#ffffff; border:none; border-radius:6px; font-weight:600; cursor:pointer;">⬅ Retour aux indicateurs SIAD</button>' +
            '<button id="btnImprimerOccupationLocaux" type="button" style="padding:7px 14px; background:#163A5F; color:#ffffff; border:none; border-radius:6px; font-weight:600; cursor:pointer;">🖨 Imprimer cette page</button>';

        zone.className = "vue-page-occupation";
        zone.style.cssText = "display:block !important; width:100% !important; margin-top:24px; overflow-x:auto; visibility:visible !important; opacity:1 !important;";
        zone.innerHTML = "";
        zone.appendChild(barreNav);
        zone.appendChild(enteteOccupation);
        zone.appendChild(wrapper);
        zone.dataset.affiche = "oui";
        bouton.textContent = "🙈 Masquer l'occupation par local";

        document.getElementById("btnRetourHautSIAD")?.addEventListener("click", function () {
            (sectionSiad || document.body).scrollIntoView({ behavior: "smooth", block: "start" });
        });

        document.getElementById("btnImprimerOccupationLocaux")?.addEventListener("click", function () {
            window.print();
        });


        const selectType = document.getElementById("filtreTypeLocalOccupation");
        const selectCreneauLibre = document.getElementById("filtreCreneauLibreOccupation");
        const compteur = document.getElementById("compteurLocauxFiltres");

        function appliquerFiltresLocaux() {
            const typeChoisi = selectType.value;
            const creneauChoisi = selectCreneauLibre.value;
            let visibles = 0;

            tbody.querySelectorAll("tr").forEach(function (tr) {
                const okType = (typeChoisi === "tous") || (tr.dataset.categorie === typeChoisi);
                const listeLibres = tr.dataset.libres ? tr.dataset.libres.split(",") : [];
                const okLibre = (!creneauChoisi) || listeLibres.includes(creneauChoisi);

                if (okType && okLibre) {
                    tr.style.display = "";
                    visibles++;
                } else {
                    tr.style.display = "none";
                }
            });

            if (compteur) {
                compteur.textContent = visibles + " local/aux affiché(s) sur " + salles.length;
            }
        }

        selectType.addEventListener("change", appliquerFiltresLocaux);
        selectCreneauLibre.addEventListener("change", appliquerFiltresLocaux);

        const btnExportExcel = document.getElementById("btnExporterOccupationExcel");
        if (btnExportExcel) {
            btnExportExcel.addEventListener("click", function () {
                const nomFichier = ("Occupation_Locaux_" + annee + "_" + session).replace(/[^a-zA-Z0-9_-]+/g, "_") + ".xls";
                const texteFiltreType = selectType?.selectedOptions?.[0]?.textContent || "Tous";
                const texteFiltreCreneau = selectCreneauLibre?.value
                    ? "Libres sur : " + (selectCreneauLibre.selectedOptions[0]?.textContent || "")
                    : "Tous les créneaux";
                const nbColonnes = 1 + creneauxTries.length;

                const tableClone = table.cloneNode(true);
                tableClone.removeAttribute("style");
                tableClone.setAttribute("border", "1");
                tableClone.style.borderCollapse = "collapse";
                tableClone.style.fontFamily = "Calibri, Arial, sans-serif";
                tableClone.style.fontSize = "11pt";

                tableClone.querySelectorAll("tbody tr").forEach(function (tr) {
                    if (tr.style.display === "none") tr.remove();
                });

                tableClone.querySelectorAll("th, td").forEach(function (cell) {
                    cell.style.position = "static";
                    cell.style.border = "1px solid #94a3b8";
                    cell.style.padding = "6px 8px";
                    cell.style.verticalAlign = "middle";
                });

                const htmlExcel =
                    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org">' +
                    '<head><meta charset="UTF-8"><style>br{mso-data-placement:same-cell;}td,th{border:1px solid #94a3b8;font-family:Calibri,Arial,sans-serif;}</style></head>' +
                    '<body>' +
                    '<table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;margin-bottom:12px;">' +
                    '<tr><td colspan="' + nbColonnes + '" style="font-size:14pt;font-weight:bold;background-color:#163A5F;color:#ffffff;padding:10px;">🏢 Détail d\'occupation par local — ' + libelleSession + ' (' + annee + ')</td></tr>' +
                    '<tr><td colspan="' + nbColonnes + '" style="font-size:10pt;background-color:#f8fafc;color:#334155;padding:6px;"><strong>Filtres appliqués :</strong> ' + texteFiltreType + ' | ' + texteFiltreCreneau + ' | ' + (compteur?.textContent || "") + '</td></tr>' +
                    '</table><br/>' +
                    tableClone.outerHTML +
                    '</body></html>';

                const blob = new Blob(["\ufeff", htmlExcel], { type: "application/vnd.ms-excel;charset=utf-8;" });
                const url = URL.createObjectURL(blob);
                const lien = document.createElement("a");
                lien.href = url;
                lien.download = nomFichier;
                document.body.appendChild(lien);
                lien.click();
                document.body.removeChild(lien);
                URL.revokeObjectURL(url);
            });
        }

             requestAnimationFrame(() => {
            const topAbsolu = zone.getBoundingClientRect().top + window.scrollY - 12;
            window.scrollTo({ top: topAbsolu, behavior: "smooth" });
        });


    } catch (erreur) {
        console.error("Erreur vue occupation par local :", erreur);
        zone.innerHTML = "<p style='color:#dc2626;font-weight:bold;'>❌ Erreur : " + erreur.message + "</p>";
    } finally {
        bouton.disabled = false;
    }
});

/* =====================================================
   EXPORT DONNÉES EXCEL — RÉCAPITULATIF (ADMIN)
   Colonnes : NIVEAU | FILIÈRE | AMPHIS | Matière | Créneau | Date
===================================================== */
document.addEventListener("click", async function (evenement) {
    const btnExport = evenement.target.closest("#btnExportDonneesExcelRecap");
    if (!btnExport) return;

    const selectAnnee    = document.getElementById("anneeRecap");
    const selectSemestre = document.getElementById("semestreRecap");
    const selectRegime   = document.getElementById("regimeRecap");
    const selectSession  = document.getElementById("sessionRecap");

    const annee    = String(selectAnnee?.value ?? "").trim();
    const semestre = String(selectSemestre?.value ?? "").trim();
    const regime   = String(selectRegime?.value ?? "").trim();
    const session  = String(selectSession?.value ?? "").trim();

    if (!annee || !semestre || !regime || !session) {
        alert("⚠️ Veuillez choisir l'Année universitaire, le Semestre, le Régime et la Session avant d'exporter.");
        return;
    }

    const texteOriginal = btnExport.innerHTML;
    btnExport.disabled = true;
    btnExport.textContent = "⏳ Exportation...";

    function echapperHTML(texte) {
        return String(texte ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

     function formaterDateFR(dateISO) {
        const [a, m, j] = dateISO.split("-").map(Number);
        const d = new Date(Date.UTC(a, m - 1, j));
        const jours = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
        return jours[d.getUTCDay()] + " " + String(j).padStart(2, "0") + "/" + String(m).padStart(2, "0") + "/" + a;
    }
    try {
        const snapshot = await getDocs(collection(db, "calendriers"));

        const calendriersPublies = snapshot.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .filter(c =>
                c.statut === "publie" &&
                String(c.anneeUniversitaire ?? "").trim() === annee &&
                String(c.semestreCode ?? "").trim() === semestre &&
                String(c.regimeCode ?? "").trim() === regime &&
                String(c.sessionCode ?? "").trim() === session
            );

        if (calendriersPublies.length === 0) {
            alert("Aucun calendrier publié trouvé pour cette sélection.");
            return;
        }

        const lignes = [];

        calendriersPublies.forEach(cal => {
            const planning = cal.planning;
            if (!planning || !Array.isArray(planning.filieres)) return;

            const niveau = String(planning.niveauCode ?? cal.niveauCode ?? "").trim();

            planning.filieres.forEach(filiere => {
                const locaux = Array.isArray(filiere.amphis) ? filiere.amphis : [];
                const texteAmphis = locaux.length > 0
                    ? locaux.map(code => String(code).trim()).join(" + ")
                    : "Non affecté";

                (filiere.cellules || []).forEach(cellule => {
                    if (cellule && cellule.estOccupee === true) {
                        const dateISO = jourCivilCelluleAffectation(cellule);
                        const ordre = Number(cellule.creneauOrdre) || 0;
                        const horaire = (cellule.heureDebutAffichage && cellule.heureFinAffichage)
                            ? cellule.heureDebutAffichage + " - " + cellule.heureFinAffichage
                            : "Séance " + ordre;

                        lignes.push({
                            dateISO: dateISO,
                            ordre: ordre,
                            niveau: niveau,
                            filiere: String(filiere.filiereCode ?? "").trim(),
                            amphis: texteAmphis,
                            matiere: String(cellule.matiereLibelle ?? "").trim(),
                            creneau: "C" + ordre + " (" + horaire + ")",
                            dateAffichage: formaterDateFR(dateISO)
                        });
                    }
                });
            });
        });

        if (lignes.length === 0) {
            alert("Aucune matière programmée trouvée pour cette sélection.");
            return;
        }

        // Tri par Date, puis Créneau, puis Niveau, puis Filière
        lignes.sort((a, b) =>
            a.dateISO.localeCompare(b.dateISO) ||
            a.ordre - b.ordre ||
            a.niveau.localeCompare(b.niveau, "fr") ||
            a.filiere.localeCompare(b.filiere, "fr")
        );

        const libelleSemestre = selectSemestre?.selectedOptions?.[0]?.textContent?.trim() || semestre;
        const libelleRegime   = selectRegime?.selectedOptions?.[0]?.textContent?.trim() || regime;
        const libelleSession  = selectSession?.selectedOptions?.[0]?.textContent?.trim() || session;

        const titreEtablissement =
            document.querySelector("#publicCalendriers h1, #publicCalendriers h2, .titre-etablissement, header h1")?.textContent?.trim()
            || "CALENDRIER DES EXAMENS — RÉCAPITULATIF";

        const lignesHTML = lignes.map(l =>
            '<tr>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;text-align:center;font-weight:bold;">' + echapperHTML(l.niveau) + '</td>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;font-weight:bold;">' + echapperHTML(l.filiere) + '</td>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;">' + echapperHTML(l.amphis) + '</td>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;">' + echapperHTML(l.matiere) + '</td>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;text-align:center;">' + echapperHTML(l.creneau) + '</td>' +
                '<td style="border:1px solid #94a3b8;padding:6px 8px;text-align:center;white-space:nowrap;">' + echapperHTML(l.dateAffichage) + '</td>' +
            '</tr>'
        ).join("");

        const htmlExcel =
            '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org">' +
            '<head><meta charset="UTF-8"><style>br{mso-data-placement:same-cell;}td,th{border:1px solid #94a3b8;font-family:Calibri,Arial,sans-serif;}</style></head>' +
            '<body>' +
            '<table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;margin-bottom:12px;width:100%;">' +
                '<tr><td colspan="6" style="font-size:14pt;font-weight:bold;background-color:#163A5F;color:#ffffff;padding:10px;text-align:center;">' + echapperHTML(titreEtablissement) + '</td></tr>' +
                '<tr><td colspan="6" style="font-size:11pt;font-weight:bold;background-color:#eef2f6;color:#163A5F;padding:7px;text-align:center;">Année universitaire : ' + echapperHTML(annee) + ' | Semestre : ' + echapperHTML(libelleSemestre) + ' | Régime : ' + echapperHTML(libelleRegime) + ' | Session : ' + echapperHTML(libelleSession) + '</td></tr>' +
            '</table><br/>' +
            '<table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;width:100%;">' +
                '<thead>' +
                    '<tr>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">NIVEAU</th>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">FILIÈRE</th>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">AMPHIS</th>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">Matière</th>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">Créneau</th>' +
                        '<th style="background-color:#163A5F;color:#ffffff;border:1px solid #94a3b8;padding:8px;">Date</th>' +
                    '</tr>' +
                '</thead>' +
                '<tbody>' + lignesHTML + '</tbody>' +
            '</table>' +
            '</body></html>';

        const nomFichier = ("Donnees_Recapitulatif_" + annee + "_" + semestre + "_" + regime + "_" + session).replace(/[^a-zA-Z0-9_-]+/g, "_") + ".xls";
        const blob = new Blob(["\ufeff", htmlExcel], { type: "application/vnd.ms-excel;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const lien = document.createElement("a");
        lien.href = url;
        lien.download = nomFichier;
        document.body.appendChild(lien);
        lien.click();
        document.body.removeChild(lien);
        URL.revokeObjectURL(url);

    } catch (erreur) {
        console.error("Erreur Export Données Excel Récapitulatif :", erreur);
        alert("❌ Erreur lors de l'exportation : " + erreur.message);
    } finally {
        btnExport.disabled = false;
        btnExport.innerHTML = texteOriginal;
    }
});

/* =====================================================
   SYNCHRONISATION LÉGÈRE DU BOUTON EXPORT (RÉCAP)
===================================================== */
function synchroniserBoutonExportDonneesRecap() {
    const btnExport = document.getElementById("btnExportDonneesExcelRecap");
    if (!btnExport) return;

    const annee    = document.getElementById("anneeRecap")?.value?.trim();
    const semestre = document.getElementById("semestreRecap")?.value?.trim();
    const regime   = document.getElementById("regimeRecap")?.value?.trim();
    const session  = document.getElementById("sessionRecap")?.value?.trim();

    const pret = Boolean(annee && semestre && regime && session);
    btnExport.disabled = !pret;
    btnExport.style.opacity = pret ? "1" : "0.55";
    btnExport.style.cursor = pret ? "pointer" : "not-allowed";
}

document.addEventListener("change", function (e) {
    if (["anneeRecap", "semestreRecap", "regimeRecap", "sessionRecap"].includes(e.target?.id)) {
        setTimeout(synchroniserBoutonExportDonneesRecap, 50);
    }
});
