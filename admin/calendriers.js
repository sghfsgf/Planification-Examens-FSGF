// =====================================================
// CALENDRIERS ADMIN
// Affichage du planning généré
// =====================================================

function afficherPlanning(planning) {

    console.log("------------------------------------------");
    console.log("AFFICHAGE DU PLANNING");
    console.log("------------------------------------------");

    if (!planning) {

        console.error("❌ Aucun planning à afficher.");

        return;
    }

    // -------------------------------------------------
    // Construire le tableau
    // -------------------------------------------------

    const tableau =
        construireTableauCalendrier(planning);

    if (!tableau) {

        console.error(
            "❌ Impossible de construire le tableau."
        );

        return;
    }

    // -------------------------------------------------
    // Récupérer la zone d'affichage
    // -------------------------------------------------

    const zoneCalendrier =
        document.querySelector(".bloc-calendrier");

    if (!zoneCalendrier) {

        console.error(
            "❌ Zone .bloc-calendrier introuvable."
        );

        return;
    }

    // -------------------------------------------------
    // Vider le contenu précédent
    // -------------------------------------------------

    zoneCalendrier.innerHTML = "";

    // -------------------------------------------------
    // Ajouter le tableau
    // -------------------------------------------------

    zoneCalendrier.appendChild(tableau);
    actualiserActionsCalendrier();

    console.log(
       "✓ Calendrier inséré dans la page."
    );

    console.log(
    "CONTENU APRÈS INSERTION :",
    zoneCalendrier.innerHTML
);
}

function formaterDateLongue(date) {

    // -------------------------------------------------
    // Normaliser la date
    // -------------------------------------------------

    if (
        date &&
        typeof date.toDate === "function"
    ) {

        date = date.toDate();

    } else if (
        !(date instanceof Date)
    ) {

        date = new Date(date);

    }


    // -------------------------------------------------
    // Vérification
    // -------------------------------------------------

    if (
        !(date instanceof Date) ||
        isNaN(date.getTime())
    ) {

        console.error(
            "❌ Date invalide :",
            date
        );

        return "Date invalide";
    }


    // -------------------------------------------------
    // Jours
    // -------------------------------------------------

    const jours = [
        "Dimanche",
        "Lundi",
        "Mardi",
        "Mercredi",
        "Jeudi",
        "Vendredi",
        "Samedi"
    ];


    // -------------------------------------------------
    // Mois
    // -------------------------------------------------

    const mois = [
        "janvier",
        "février",
        "mars",
        "avril",
        "mai",
        "juin",
        "juillet",
        "août",
        "septembre",
        "octobre",
        "novembre",
        "décembre"
    ];


    return (
        jours[date.getDay()] +
        " " +
        date.getDate() +
        " " +
        mois[date.getMonth()] +
        " " +
        date.getFullYear()
    );
}

// =====================================================
// Construire le tableau HTML du calendrier
// ===================================================
function normaliserDateCellule(valeur) {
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
        // Format JJ/MM/AAAA ou JJ-MM-AAAA (ex: "04/01/2027")
        const matchFR = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (matchFR) {
            return new Date(Number(matchFR[3]), Number(matchFR[2]) - 1, Number(matchFR[1]));
        }
        // Format ISO AAAA-MM-JJ (ex: "2027-01-04...")
        const matchISO = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
        if (matchISO) {
            return new Date(Number(matchISO[1]), Number(matchISO[2]) - 1, Number(matchISO[3]));
        }
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
    }
    return null;
}

function construireTableauCalendrier(planning) {

    console.log("------------------------------------------");
    console.log("CONSTRUCTION DU TABLEAU DU CALENDRIER");
    console.log("------------------------------------------");

    if (!planning) {
        console.error("❌ Aucun planning fourni.");
        return null;
    }

    // -------------------------------------------------
    // Récupérer toutes les cellules de référence
    // -------------------------------------------------

    const premiereFiliere = planning.filieres[0];

    if (!premiereFiliere || premiereFiliere.cellules.length === 0) {
        console.error("❌ Aucune cellule disponible.");
        return null;
    }

    const cellules = premiereFiliere.cellules;

    // -------------------------------------------------
    // Regrouper les cellules par date
    // -------------------------------------------------

    const groupesDates = [];

    cellules.forEach(function (cellule) {

       const dateCellule = normaliserDateCellule(
    cellule.dateAffichage || cellule.date
);
        if (!dateCellule) {
            console.warn(
                "⚠️ Date invalide :",
                cellule.date,
                cellule.dateAffichage
            );
            return;
        }

        const cleDate =
            dateCellule.getFullYear() +
            "-" +
            String(
                dateCellule.getMonth() + 1
            ).padStart(2, "0") +
            "-" +
            String(
                dateCellule.getDate()
            ).padStart(2, "0");

        let groupe =
            groupesDates.find(function (element) {
                return element.cle === cleDate;
            });

        if (!groupe) {

            groupe = {
                cle: cleDate,
                date: dateCellule,
                cellules: []
            };

            groupesDates.push(groupe);
        }

        groupe.cellules.push(cellule);

    });


    // -------------------------------------------------
    // Créer le tableau
    // -------------------------------------------------

    const tableau =
        document.createElement("table");

    tableau.className =
        "tableau-calendrier";

    // -------------------------------------------------
    // THEAD
    // -------------------------------------------------

    const thead =
        document.createElement("thead");

    // -------------------------------------------------
    // Première ligne : dates
    // -------------------------------------------------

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

    groupesDates.forEach(function (groupe) {

        const thDate =
            document.createElement("th");

        thDate.textContent =
            formaterDateLongue(
                groupe.date
            );

        // IMPORTANT :
        // Une date occupe exactement le nombre
        // de créneaux réellement présents ce jour-là.
        thDate.colSpan =
            groupe.cellules.length;

        ligneDates.appendChild(
            thDate
        );

    });

    thead.appendChild(
        ligneDates
    );

    // -------------------------------------------------
    // Deuxième ligne : créneaux
    // -------------------------------------------------

    const ligneCreneaux =
        document.createElement("tr");

    groupesDates.forEach(function (groupe) {

        groupe.cellules.forEach(function (cellule) {

            const thCreneau =
                document.createElement("th");

            thCreneau.textContent =
                cellule.heureDebutAffichage +
                " - " +
                cellule.heureFinAffichage;

            ligneCreneaux.appendChild(
                thCreneau
            );

        });

    });

    thead.appendChild(
        ligneCreneaux
    );

    tableau.appendChild(
        thead
    );

    // -------------------------------------------------
    // TBODY
    // -------------------------------------------------

    const tbody =
        document.createElement("tbody");

    planning.filieres.forEach(function (filiere) {

        const ligne =
            document.createElement("tr");

        // -------------------------------------------------
        // Filière
        // -------------------------------------------------

        const celluleFiliere =
            document.createElement("td");

        celluleFiliere.textContent =
            filiere.filiereCode;

        ligne.appendChild(
            celluleFiliere
        );

       
        // -------------------------------------------------
        // Amphis
        // -------------------------------------------------

        const celluleAmphis =
            document.createElement("td");

        celluleAmphis.textContent =
            filiere.amphis &&
            filiere.amphis.length > 0
                ? filiere.amphis.join(" || ")
                : "";

        celluleAmphis.dataset.filiere =
            filiere.filiereCode;

        // Une cellule vide seulement peut recevoir un local
             celluleAmphis.classList.add("cellule-amphis-modifiable");
        celluleAmphis.title = "Cliquer pour choisir ou modifier le(s) local(aux)";
        celluleAmphis.style.cursor = "pointer";


        ligne.appendChild(
            celluleAmphis
        );


        // -------------------------------------------------
        // Matières
        // -------------------------------------------------

        filiere.cellules.forEach(function (cellule, index) {

            const td =
                document.createElement("td");

            if (cellule.estOccupee) {

                td.textContent =
                    cellule.matiereLibelle;

            } else {

                td.textContent =
                    "";
            }

            // -------------------------------------------------
            // Préparer la cellule pour la modification à la souris
            // -------------------------------------------------

            td.dataset.filiere =
                filiere.filiereCode;

            td.dataset.index =
                index;

            td.classList.add(
                "cellule-calendrier-modifiable"
            );

            td.style.cursor =
                "pointer";

            ligne.appendChild(
                td
            );

        });

        tbody.appendChild(
            ligne
        );

    });

    tableau.appendChild(
        tbody
    );

    console.log(
        "✓ Tableau du calendrier construit."
    );

    console.log(
        "Nombre de dates :",
        groupesDates.length
    );

    console.log(
        "Nombre de filières :",
        planning.filieres.length
    );

    console.log(
        "Créneaux par date :",
        groupesDates.map(function (groupe) {
            return {
                date: groupe.cle,
                nombreCreneaux:
                    groupe.cellules.length
            };
        })
    );

    return tableau;
}

// =====================================================
// FILTRES DU CALENDRIER ADMIN
// =====================================================

// État unique : toute modification invalide la preuve d'enregistrement.
const etatCalendrier = { busy: false, dirty: false, savedId: null, published: false, selection: null, revision: 0, fingerprint: null };
let calendrierUI = null;
// Date se copie ; Timestamp Firestore est immuable et garde son prototype/toDate.
function clonerPlanning(valeur) {
    if (valeur === null || typeof valeur !== 'object') return valeur;
    if (valeur instanceof Date) return new Date(valeur.getTime());
    if (typeof valeur.toDate === 'function') return valeur;
    if (Array.isArray(valeur)) return valeur.map(clonerPlanning);
    return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => [cle, clonerPlanning(v)]));
}
function empreintePlanning() { return JSON.stringify(window.planningCalendrierAdmin || null); }
function retourCalendrier(message) {
    let zone = document.getElementById('etatCalendrierAdmin');
    if (!zone) {
        zone = document.createElement('p'); zone.id = 'etatCalendrierAdmin';
        zone.setAttribute('role', 'status'); zone.setAttribute('aria-live', 'polite');
        const parent = document.querySelector('.bloc-calendrier')?.parentNode || document.body;
        parent?.appendChild(zone);
    }
    zone.textContent = message;
}
function afficherEtatMatieresCalendrier(resultat) {
    const blocages = resultat?.anomaliesBloquantes || [];
    const avertissements = resultat?.avertissements || [];
    retourCalendrier((resultat?.valide === true ? 'Contrôle global réussi.' : 'Contrôle global refusé.') +
        (resultat?.matieresPlacees?.valide === true ? ' Toutes les matières sont placées.' : ' Matières manquantes ou contrôle incomplet.') +
        (blocages.length ? ' Blocages : ' + blocages.join(', ') + '.' : '') +
        (avertissements.length ? ' Avertissements : ' + avertissements.join(', ') + '.' : ''));
}
function invaliderCalendrier() {
    etatCalendrier.revision++; etatCalendrier.dirty = !!window.planningCalendrierAdmin;
    etatCalendrier.savedId = null; etatCalendrier.fingerprint = null; etatCalendrier.published = false;
    if (typeof premiereCelluleSelectionnee !== 'undefined' && premiereCelluleSelectionnee) {
        premiereCelluleSelectionnee.style.outline = ''; premiereCelluleSelectionnee = null;
    }
    actualiserActionsCalendrier();
}
function actualiserActionsCalendrier() {
    if (!calendrierUI) return;
    if (etatCalendrier.savedId && etatCalendrier.fingerprint !== empreintePlanning()) {
        etatCalendrier.savedId = null; etatCalendrier.dirty = true; etatCalendrier.published = false;
    }
    const selection = calendrierUI.selection();
    const valide = selection.every(Boolean) && calendrierUI.sessionValide(selection);
    const correspond = valide && etatCalendrier.selection === JSON.stringify(selection);
    calendrierUI.afficher.disabled = etatCalendrier.busy || !valide;
    calendrierUI.regenerer.disabled = etatCalendrier.busy || !valide;
    calendrierUI.enregistrer.disabled = etatCalendrier.busy || !correspond || !window.planningCalendrierAdmin || !etatCalendrier.dirty;
    calendrierUI.publier.disabled = etatCalendrier.busy || !correspond || !etatCalendrier.savedId || etatCalendrier.dirty || etatCalendrier.published;
    calendrierUI.selects.forEach(s => { s.disabled = etatCalendrier.busy || s.options.length <= 1; });
}
async function operationCalendrier(type) {
    actualiserActionsCalendrier();
    if (!calendrierUI || calendrierUI[type].disabled || etatCalendrier.busy) return;
    const api = window.generationExamens;
    const selection = calendrierUI.selection(); const cle = JSON.stringify(selection);
    const revision = etatCalendrier.revision;
    const courant = () => revision === etatCalendrier.revision && cle === JSON.stringify(calendrierUI.selection());
    etatCalendrier.busy = true; actualiserActionsCalendrier();
    try {
    if (type === 'afficher' || type === 'regenerer') {

    console.log("ÉTAPE 1 - Début chargement", selection);

    let planning = type === 'afficher'
        ? await api.chargerCalendrier(...selection)
        : null;

    console.log("ÉTAPE 2 - Planning chargé :", planning);
    console.log("ÉTAPE 3 - Courant :", courant());

    if (!courant()) return;

    if (!planning) {

        console.log("ÉTAPE 4 - Début de construction du planning");

        planning = await api.construireMatricePlanning(
            selection[0],
            selection[3]
        );

        if (!planning) {
            throw new Error('Construction du planning impossible.');
        }

        console.log("ÉTAPE 5 - Placement des matières communes");

        await api.placerMatieresCommunes(planning);

        console.log("ÉTAPE 6 - Placement des matières spécifiques");

        await api.placerMatieresSpecifiques(planning);
    }

    console.log("ÉTAPE 7 - Vérification du planning :", planning);

    if (!courant()) return;

    if (!Array.isArray(planning.filieres) || !planning.filieres.length) {
        throw new Error('Planning vide ou mal structuré.');
    }

    window.planningCalendrierAdmin = planning;
    etatCalendrier.selection = cle;

    console.log("ÉTAPE 8 - Appel de l'affichage");

    invaliderCalendrier();
    afficherPlanning(planning);
    calendrierUI.titre(planning);

    retourCalendrier('Calendrier affiché. Contrôlez puis enregistrez avant de publier.');

}
        
        else if (type === 'enregistrer') {
    const planning = window.planningCalendrierAdmin;
    if (String(planning.niveauCode).trim() !== selection[0] || String(planning.sessionCode).trim() !== selection[3]) {
        throw new Error('Le planning ne correspond pas aux filtres.');
    }

    const controle = window.controleExamens?.verifierPlanningGlobal;
    if (typeof controle !== 'function') {
        throw new Error('Module de contrôle indisponible.');
    }

    if (!Array.isArray(planning.matieresCommunes) || !Array.isArray(planning.matieresSpecifiques) ||
        planning.matieresCommunes.length + planning.matieresSpecifiques.length === 0) {
        throw new Error('Aucune matière prévue ou planning incomplet.');
    }

    const resultat = controle(planning, { sessionCode: selection[3] });

    // Sécurité absolue : bloquer uniquement si une matière a été détruite/manquante
    if (resultat?.matieresPlacees?.valide !== true) {
        throw new Error('Enregistrement bloqué : des matières sont manquantes ou en doublon.');
    }

    // Enregistrement autorisé même si déséquilibré ou modifié manuellement
    const resultatSauvegarde = await api.enregistrerCalendrier(clonerPlanning(planning));
    if (!resultatSauvegarde?.id) {
        throw new Error('Enregistrement échoué : aucun identifiant retourné.');
    }

    etatCalendrier.savedId = resultatSauvegarde.id;
    etatCalendrier.fingerprint = empreintePlanning();
    etatCalendrier.dirty = false;
    etatCalendrier.published = false;
    actualiserActionsCalendrier();

    retourCalendrier('✅ Calendrier enregistré en brouillon. Vous pouvez maintenant cliquer sur Publier.');
}

 else {
            const id = etatCalendrier.savedId; const fingerprint = empreintePlanning();
            const publie = await api.publierCalendrier(id);
            if (!courant() || fingerprint !== empreintePlanning()) { invaliderCalendrier(); retourCalendrier('Le planning a changé pendant la publication. Vérifiez le statut distant avant de poursuivre.'); return; }
            if (publie !== true) throw new Error('Publication refusée ou échouée. Consultez aussi la console du moteur.');
            etatCalendrier.published = true; retourCalendrier('Calendrier publié.');
        }
    } catch (erreur) { retourCalendrier('Erreur : ' + (erreur?.message || String(erreur))); console.error(erreur); }
    finally { etatCalendrier.busy = false; actualiserActionsCalendrier(); }
}

function initialiserFiltresCalendrierAdmin() {
    const selectNiveau =
        document.getElementById("niveauCalendrierAdmin");

    const selectSemestre =
        document.getElementById("semestreCalendrierAdmin");

    const selectRegime =
        document.getElementById("regimeCalendrierAdmin");

    const selectSession =
        document.getElementById("sessionCalendrierAdmin");

    const bouton =
        document.getElementById("btnAfficherCalendrierAdmin");
    const boutonEnregistrer =
    document.getElementById("btnEnregistrerCalendrierAdmin");
    const boutonRegenerer =
    document.getElementById("btnRegenererCalendrierAdmin");


function mettreAJourTitreCalendrier(planning = null) {

    const titre =
        document.getElementById("titreCalendrierAdmin");

    const sousTitre =
        document.getElementById("sousTitreCalendrierAdmin");

    if (!titre || !sousTitre) {
        return;
    }

    // Niveau sélectionné
    const niveau = selectNiveau.value;

    titre.textContent =
        "Calendrier des examens — " + niveau;

    // Semestre sélectionné
    const semestreTexte =
        selectSemestre.options[
            selectSemestre.selectedIndex
        ].textContent.trim();

    const semestre =
        semestreTexte === "S1"
            ? "Semestre 1"
            : semestreTexte === "S2"
                ? "Semestre 2"
                : semestreTexte;

    // Session sélectionnée
    const sessionOption =
        selectSession.options[
            selectSession.selectedIndex
        ];

    const sessionTexte = sessionOption
        ? sessionOption.textContent.trim()
        : "";

    let sousTitreTexte =
        semestre + " · " + sessionTexte;

    // Déterminer le mois et l'année depuis
    // les dates du planning réellement affiché
    if (planning && Array.isArray(planning.filieres)) {

        const dates = [];

        planning.filieres.forEach(function (filiere) {

            if (!Array.isArray(filiere.cellules)) {
                return;
            }

                 filiere.cellules.forEach(function (cellule) {

                if (!cellule.estOccupee) {
                    return;
                }

                let valeurDate =
                    cellule.dateAffichage || cellule.date;

                if (!valeurDate) {
                    return;
                }

                // Si c'est un Timestamp Firestore
                if (typeof valeurDate.toDate === "function") {
                    dates.push(valeurDate.toDate());
                    return;
                }

                // Si c'est déjà un objet Date JavaScript
                if (valeurDate instanceof Date) {
                    dates.push(valeurDate);
                    return;
                }

                // Sinon on s'assure que c'est du texte avant d'utiliser .match()
                valeurDate = String(valeurDate).trim();
                let correspondance;

                // Format AAAA-MM-JJ
                if (
                    (correspondance =
                        valeurDate.match(
                            /^(\d{4})-(\d{2})-(\d{2})$/
                        ))
                ) {
                    dates.push(new Date(
                        Number(correspondance[1]),
                        Number(correspondance[2]) - 1,
                        Number(correspondance[3])
                    ));
                }

                // Formats JJ-MM-AAAA ou JJ/MM/AAAA
                else if (
                    (correspondance =
                        valeurDate.match(
                            /^(\d{2})[-\/](\d{2})[-\/](\d{4})$/
                        ))
                ) {
                    dates.push(new Date(
                        Number(correspondance[3]),
                        Number(correspondance[2]) - 1,
                        Number(correspondance[1])
                    ));
                }

            });


        });

        if (dates.length > 0) {

            const moisFrancais = [
                "Janvier", "Février", "Mars",
                "Avril", "Mai", "Juin",
                "Juillet", "Août", "Septembre",
                "Octobre", "Novembre", "Décembre"
            ];

            const clesMois = [
                ...new Set(
                    dates.map(function (date) {
                        return (
                            date.getFullYear() + "-" +
                            date.getMonth()
                        );
                    })
                )
            ].sort(function (a, b) {

                const [anneeA, moisA] = a.split("-").map(Number);
                const [anneeB, moisB] = b.split("-").map(Number);

                return anneeA - anneeB || moisA - moisB;
            });

            const libellesMois = clesMois.map(
                function (cle) {

                    const [annee, mois] =
                        cle.split("-").map(Number);

                    return moisFrancais[mois] + " " + annee;
                }
            );

            sousTitreTexte +=
                " · " + libellesMois.join(" – ");
        }
    }

    sousTitre.textContent = sousTitreTexte;
}

if (
   
        !selectNiveau ||
        !selectSemestre ||
        !selectRegime ||
        !selectSession ||
        !bouton ||
        !boutonEnregistrer
    ) {
        console.error(
            "❌ Éléments des filtres du calendrier introuvables."
        );
        return;
    }


    // =================================================
    // METTRE À JOUR LES SESSIONS
    // =================================================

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

function valeursDistinctes(tableau, champ) {
    return [
        ...new Set(
            tableau
                .map(function (item) {
                    return valeurTexte(item[champ]);
                })
                .filter(Boolean)
        )
    ].sort(function (a, b) {
        return a.localeCompare(b, "fr");
    });
}

function remplirSelect(select, valeurs, texteInitial) {
    const ancienneValeur = select.value;
    select.replaceChildren();
    ajouterOption(select, "", texteInitial);

    valeurs.forEach(function (valeur) {
        ajouterOption(select, valeur, valeur); // valeur brute Firestore
    });

    if (valeurs.includes(ancienneValeur)) {
        select.value = ancienneValeur;
    } else {
        select.value = "";
    }
    select.disabled = valeurs.length === 0;
}

// =================================================
// ACTUALISER LES FILTRES DEPUIS LES SESSIONS FIRESTORE
// =================================================
function actualiserFiltres() {
    const donnees = window.generationExamens?.obtenirDonnees();

    if (!donnees || !Array.isArray(donnees.sessions)) {
        console.error("❌ Sessions Firestore indisponibles.");
        return;
    }

    const sessions = donnees.sessions;

// 0. NIVEAUX depuis la collection matieres Firestore
const matieres = donnees.matieres || [];

const niveaux = valeursDistinctes(
    matieres,
    "niveauCode"
);

remplirSelect(
    selectNiveau,
    niveaux,
    niveaux.length
        ? "Choisir un niveau"
        : "Aucun niveau disponible"
);
    
    // 1. Semestres (valeurs brutes)
    const semestres = valeursDistinctes(sessions, "semestreCode");
    remplirSelect(
        selectSemestre,
        semestres,
        semestres.length ? "Choisir un semestre" : "Aucun semestre disponible"
    );

    const semestre = selectSemestre.value;

    // 2. Régimes (valeurs brutes filtrées par semestre)
    const sessionsSemestre = sessions.filter(function (s) {
        return semestre !== "" && valeurTexte(s.semestreCode) === semestre;
    });

    const regimes = valeursDistinctes(sessionsSemestre, "regimeCode");
    remplirSelect(
        selectRegime,
        regimes,
        semestre
            ? (regimes.length ? "Choisir un régime" : "Aucun régime disponible")
            : "Choisir d'abord un semestre"
    );

    const regime = selectRegime.value;

    // 3. Sessions (filtrées par semestre + régime)
    const sessionsFiltrees = sessionsSemestre.filter(function (s) {
        return regime !== "" && valeurTexte(s.regimeCode) === regime;
    });

    const sessionsMap = new Map();
    sessionsFiltrees.forEach(function (s) {
        const code = valeurTexte(s.sessionCode);
        if (!code) return;
        const libelle = valeurTexte(s.sessionLibelle) || code;
        if (!sessionsMap.has(code)) {
            sessionsMap.set(code, libelle);
        }
    });

    const codesSessions = Array.from(sessionsMap.keys()).sort(function (a, b) {
        return a.localeCompare(b, "fr");
    });

    const ancienneSession = selectSession.value;
    selectSession.replaceChildren();
    ajouterOption(
        selectSession,
        "",
        regime
            ? (codesSessions.length ? "Choisir une session" : "Aucune session disponible")
            : "Choisir d'abord un régime"
    );

    codesSessions.forEach(function (code) {
        ajouterOption(selectSession, code, sessionsMap.get(code));
    });

    if (codesSessions.includes(ancienneSession)) {
        selectSession.value = ancienneSession;
    } else {
        selectSession.value = "";
    }
    selectSession.disabled = codesSessions.length === 0;
}

    const boutonPublier = document.getElementById('btnPublierCalendrierAdmin');
    if (!boutonRegenerer || !boutonPublier || calendrierUI) return;
    calendrierUI = {
        selects: [selectNiveau, selectSemestre, selectRegime, selectSession],
        selection: () => [selectNiveau.value, selectSemestre.value, selectRegime.value, selectSession.value].map(valeurTexte),
        sessionValide: v => (window.generationExamens.obtenirDonnees()?.sessions || []).some(s => valeurTexte(s.sessionCode) === v[3] && valeurTexte(s.semestreCode) === v[1] && valeurTexte(s.regimeCode) === v[2]),
        afficher: bouton, regenerer: boutonRegenerer, enregistrer: boutonEnregistrer, publier: boutonPublier, titre: mettreAJourTitreCalendrier
    };
    actualiserFiltres(); mettreAJourTitreCalendrier(); actualiserActionsCalendrier();
    calendrierUI.selects.forEach(select => select.addEventListener('change', () => {
        actualiserFiltres(); etatCalendrier.selection = null; invaliderCalendrier(); mettreAJourTitreCalendrier();
        retourCalendrier('Filtres modifiés : affichez ou régénérez le calendrier.');
    }));
    ['afficher', 'regenerer', 'enregistrer', 'publier'].forEach(type => {
        // Capture sur Publier : neutralise le gestionnaire historique de generation.js
        // qui utilise son dernier identifiant privé, sans modifier ce module.
        calendrierUI[type].addEventListener('click', evenement => {
            if (type === 'publier') { evenement.preventDefault(); evenement.stopImmediatePropagation(); }
            void operationCalendrier(type);
        }, type === 'publier');
    });

}
// =====================================================
// MODIFICATION MANUELLE DU CALENDRIER
// Échange / déplacement de deux cellules par clic
// =====================================================
 let affectationAmphiManuelleEffectuee = false;
 let deplacementMatiereSpecifiqueEffectue = false;
 let premiereCelluleSelectionnee = null;

document.addEventListener("click", function (evenement) {

    // =================================================
    // AFFECTATION MANUELLE D'UN LOCAL
    // =================================================

       // =================================================
    // AFFECTATION / MODIFICATION MANUELLE D'UN LOCAL
    // (avec détection de conflits intra-niveau et inter-niveaux)
    // =================================================

    if (etatCalendrier.busy || !etatCalendrier.selection) return;
    const celluleAmphis = evenement.target.closest(
        "td.cellule-amphis-modifiable"
    );

    if (!celluleAmphis || celluleAmphis.querySelector("select")) {
        return;
    }

    const planning = window.planningCalendrierAdmin;

    if (!planning || !window.generationExamens) {
        console.error("❌ Planning ou moteur introuvable.");
        return;
    }

    const donnees = window.generationExamens.obtenirDonnees();
    const salles = donnees && donnees.sallesAmphis;
    const effectifs = (donnees && donnees.effectifs) || [];

    if (!Array.isArray(salles) || salles.length === 0) {
        alert("Aucun local disponible dans les données.");
        return;
    }

    const codeFiliere = celluleAmphis.dataset.filiere;
    const filiere = planning.filieres.find(f => f.filiereCode === codeFiliere);
    if (!filiere) return;

    const locauxActuels = Array.isArray(filiere.amphis) ? filiere.amphis.slice() : [];
    const textePrecedent = celluleAmphis.textContent;

    const liste = document.createElement("select");
    liste.style.maxWidth = "190px";

    const optionInitiale = document.createElement("option");
    optionInitiale.value = "";
    optionInitiale.textContent = locauxActuels.length > 0
        ? "Modifier (" + locauxActuels.join(" || ") + ")..."
        : "Choisir un local...";
    liste.appendChild(optionInitiale);

    if (locauxActuels.length > 0) {
        const optVider = document.createElement("option");
        optVider.value = "__VIDER__";
        optVider.textContent = "🗑 Retirer les locaux";
        liste.appendChild(optVider);
    }

    salles.forEach(function (salle) {
        if (salle.disponible && salle.disponible !== "Oui") return;

        const option = document.createElement("option");
        option.value = salle.code;
        option.textContent = salle.code + " (" + salle.capacite + " pl.)";
        liste.appendChild(option);

        if (locauxActuels.length > 0 && !locauxActuels.includes(salle.code)) {
            const optAjouter = document.createElement("option");
            optAjouter.value = "__AJOUTER__" + salle.code;
            optAjouter.textContent = "+ Ajouter " + salle.code + " (" + salle.capacite + " pl.)";
            liste.appendChild(optAjouter);
        }
    });

    celluleAmphis.textContent = "";
    celluleAmphis.appendChild(liste);
    liste.focus();

    liste.addEventListener("click", function (e) {
        e.stopPropagation();
    });

    liste.addEventListener("blur", function () {
        if (celluleAmphis.contains(liste)) {
            celluleAmphis.textContent = textePrecedent;
        }
    });

    liste.addEventListener("change", function () {
        if (etatCalendrier.busy || planning !== window.planningCalendrierAdmin || !celluleAmphis.isConnected) return;
        const choix = liste.value;
        if (!choix) {
            celluleAmphis.textContent = textePrecedent;
            return;
        }

        let nouveauxLocaux = [];
        if (choix === "__VIDER__") {
            nouveauxLocaux = [];
        } else if (choix.startsWith("__AJOUTER__")) {
            const codeAjoute = choix.replace("__AJOUTER__", "");
            nouveauxLocaux = [...locauxActuels, codeAjoute];
        } else {
            nouveauxLocaux = [choix];
        }

        const sessionObj = window.generationExamens.obtenirSession?.(planning.sessionCode);
        const annee = String(sessionObj?.anneeUniversitaire || "").trim();

        function trouverEffectifFiliere(niv, fil) {
            const ligneEff = effectifs.find(e =>
                String(e.anneeUniversitaire ?? "").trim() === annee &&
                String(e.niveauCode ?? "").trim().toUpperCase() === String(niv).trim().toUpperCase() &&
                String(e.filiereCode ?? "").trim().toUpperCase() === String(fil).trim().toUpperCase()
            );
            return Number(ligneEff?.effectif) || 0;
        }

        const effTotal = trouverEffectifFiliere(planning.niveauCode, codeFiliere);

        // 1. Calculer la répartition proportionnelle
        let nouvelleRepartition = null;
        if (nouveauxLocaux.length > 0 && effTotal > 0) {
            const locauxInfos = nouveauxLocaux.map(code => {
                const s = salles.find(x => x.code === code);
                return { code, cap: Number(s?.capacite) || 0 };
            });
            const capTotale = locauxInfos.reduce((s, l) => s + l.cap, 0);
            if (capTotale > 0) {
                const parts = locauxInfos.map(l => Math.floor(effTotal * l.cap / capTotale));
                let reste = effTotal - parts.reduce((s, p) => s + p, 0);
                for (let i = 0; i < locauxInfos.length && reste > 0; i++) {
                    parts[i]++;
                    reste--;
                }
                nouvelleRepartition = locauxInfos.map((l, i) => ({
                    codeLocal: l.code,
                    effectif: parts[i]
                }));
            }
        }

        // 2. Vérifier les conflits sur tous les créneaux occupés par cette filière
        if (nouveauxLocaux.length > 0) {
            const alertesConflits = [];
            const creneauxFiliere = (filiere.cellules || [])
                .filter(c => c.estOccupee)
                .map(c => ({
                    cle: `${c.dateAffichage}|${c.creneauOrdre}`,
                    libelle: `${c.dateAffichage} (C${c.creneauOrdre})`
                }));

            // Charger les autres calendriers publiés depuis localStorage (0 lecture Firestore)
            let cacheLocal = {};
            try {
                cacheLocal = JSON.parse(localStorage.getItem("calendriersFSGF") || "{}");
            } catch (_) { /* ignore */ }

            const autresPlannings = Object.values(cacheLocal)
                .filter(doc =>
                    doc?.planning &&
                    doc.statut === "publie" &&
                    String(doc.sessionCode || "").trim() === String(planning.sessionCode || "").trim() &&
                    (!annee || String(doc.anneeUniversitaire || "").trim() === annee) &&
                    String(doc.planning.niveauCode || "").trim() !== String(planning.niveauCode || "").trim()
                )
                .map(doc => doc.planning);

            nouveauxLocaux.forEach(codeLocal => {
                const salleObj = salles.find(s => s.code === codeLocal);
                const capLocal = Number(salleObj?.capacite) || 0;
                const maPart = nouvelleRepartition?.find(r => r.codeLocal === codeLocal)?.effectif || effTotal;

                if (capLocal > 0 && maPart > capLocal) {
                    alertesConflits.push(`• Capacité dépassée dans ${codeLocal} : ${maPart} étudiants pour ${capLocal} places.`);
                }

                creneauxFiliere.forEach(cr => {
                    // A. Conflits inter-niveaux (interdit par les règles métier)
                    autresPlannings.forEach(autrePlan => {
                        (autrePlan.filieres || []).forEach(autreFil => {
                            if (!Array.isArray(autreFil.amphis) || !autreFil.amphis.includes(codeLocal)) return;
                            const occupeMemeCreneau = (autreFil.cellules || []).some(
                                c => c.estOccupee && `${c.dateAffichage}|${c.creneauOrdre}` === cr.cle
                            );
                            if (occupeMemeCreneau) {
                                alertesConflits.push(
                                    `• Conflit inter-niveaux : ${codeLocal} est déjà occupé par ${autrePlan.niveauCode} (${autreFil.filiereCode}) le ${cr.libelle}.`
                                );
                            }
                        });
                    });

                    // B. Cohabitation intra-niveau (vérifier le cumul des effectifs)
                    let cumulMemeNiveau = maPart;
                    const cohabitants = [];
                    (planning.filieres || []).forEach(autreFil => {
                        if (autreFil.filiereCode === codeFiliere) return;
                        if (!Array.isArray(autreFil.amphis) || !autreFil.amphis.includes(codeLocal)) return;
                        const occupeMemeCreneau = (autreFil.cellules || []).some(
                            c => c.estOccupee && `${c.dateAffichage}|${c.creneauOrdre}` === cr.cle
                        );
                        if (occupeMemeCreneau) {
                            const partAutre = autreFil.repartitionLocaux?.find(r => r.codeLocal === codeLocal)?.effectif
                                || trouverEffectifFiliere(planning.niveauCode, autreFil.filiereCode);
                            cumulMemeNiveau += partAutre;
                            cohabitants.push(`${autreFil.filiereCode} (${partAutre} ét.)`);
                        }
                    });

                    if (cohabitants.length > 0) {
                        if (capLocal > 0 && cumulMemeNiveau > capLocal) {
                            alertesConflits.push(
                                `• Surcharge en cohabitation dans ${codeLocal} le ${cr.libelle} : ${cumulMemeNiveau}/${capLocal} places (avec ${cohabitants.join(", ")}).`
                            );
                        } else {
                            alertesConflits.push(
                                `• Info cohabitation dans ${codeLocal} le ${cr.libelle} : partagé avec ${cohabitants.join(", ")} (total ${cumulMemeNiveau}/${capLocal} places).`
                            );
                        }
                    }
                });
            });
const alertesUniques = [...new Set(alertesConflits)];
if (alertesUniques.length > 0) {
const continuer = confirm(
"⚠️ Vérification de disponibilité du local :\n\n" +
alertesUniques.join("\n") +
"\n\nVoulez-vous confirmer cette affectation malgré tout ?"
);
if (!continuer) {
celluleAmphis.textContent = textePrecedent;
retourCalendrier("Modification du local annulée.");
return;
}
}
}
 // 3. Appliquer la modification
        filiere.amphis = nouveauxLocaux;
        filiere.repartitionLocaux = nouvelleRepartition;
        celluleAmphis.textContent = nouveauxLocaux.length > 0 ? nouveauxLocaux.join(" || ") : "";
        window.planningCalendrierAdmin = planning;
        affectationAmphiManuelleEffectuee = true;
        invaliderCalendrier();
        retourCalendrier(`✅ Local mis à jour pour ${codeFiliere}. Cliquez sur "Enregistrer" puis "Publier" pour valider.`);
    });
});

document.addEventListener(
    "click",
    function (evenement) {

        if (etatCalendrier.busy || !etatCalendrier.selection) return;
        const cellule =
            evenement.target.closest(
                ".cellule-calendrier-modifiable"
            );

        // -------------------------------------------------
        // Clic en dehors d'une cellule du calendrier
        // -------------------------------------------------

        if (!cellule) {
            return;
        }

        // =================================================
        // PREMIER CLIC
        // =================================================

        if (!premiereCelluleSelectionnee) {

            premiereCelluleSelectionnee =
                cellule;

            cellule.style.outline =
                "3px solid orange";

            console.log(
                "🟠 Première cellule sélectionnée :",
                cellule.textContent
            );

            return;
        }

        // =================================================
        // DEUXIÈME CLIC
        // =================================================

        const deuxiemeCelluleSelectionnee =
            cellule;

        // -------------------------------------------------
        // Même cellule
        // -------------------------------------------------

        if (
            premiereCelluleSelectionnee ===
            deuxiemeCelluleSelectionnee
        ) {

            premiereCelluleSelectionnee.style.outline =
                "";

            premiereCelluleSelectionnee =
                null;

            console.log(
                "↩️ Sélection annulée."
            );

            return;
        }

        // =================================================
        // RÉCUPÉRER LE PLANNING
        // =================================================

        const planning =
            window.planningCalendrierAdmin;

        if (!planning) {

            console.error(
                "❌ Planning administratif introuvable."
            );

            premiereCelluleSelectionnee =
                null;

            return;
        }

        // =================================================
        // SAUVEGARDER L'ÉTAT AVANT MODIFICATION
        // =================================================

        const planningAvantModification =
            clonerPlanning(planning);

        try {

        // =================================================
        // IDENTIFIER LES DEUX FILIÈRES
        // =================================================

        const filiere1 =
            planning.filieres.find(
                function (filiere) {

                    return (
                        filiere.filiereCode ===
                        premiereCelluleSelectionnee.dataset.filiere
                    );

                }
            );

        const filiere2 =
            planning.filieres.find(
                function (filiere) {

                    return (
                        filiere.filiereCode ===
                        deuxiemeCelluleSelectionnee.dataset.filiere
                    );

                }
            );

        if (!filiere1 || !filiere2) {

            console.error(
                "❌ Filière introuvable."
            );

            premiereCelluleSelectionnee.style.outline =
                "";

            premiereCelluleSelectionnee =
                null;

            return;
        }

        // =================================================
        // IDENTIFIER LES INDEX
        // =================================================

        const index1 =
            Number(
                premiereCelluleSelectionnee.dataset.index
            );

        const index2 =
            Number(
                deuxiemeCelluleSelectionnee.dataset.index
            );

        const cellule1 =
            filiere1.cellules[index1];

        const cellule2 =
            filiere2.cellules[index2];

        if (!cellule1 || !cellule2) {

            console.error(
                "❌ Cellule de planning introuvable."
            );

            premiereCelluleSelectionnee.style.outline =
                "";

            premiereCelluleSelectionnee =
                null;

            return;
        }

        console.log(
            "Cellule 1 :",
            filiere1.filiereCode,
            index1,
            cellule1
        );

        console.log(
            "Cellule 2 :",
            filiere2.filiereCode,
            index2,
            cellule2
        );

        // =================================================
        // IDENTIFIER LA MATIÈRE SOURCE
        // =================================================

        const matiereSource =
            cellule1.matiereLibelle || "";

        const matiereCible =
            cellule2.matiereLibelle || "";
        // =================================================
        // RECHERCHER LES FILIÈRES DE LA MATIÈRE SOURCE
        // =================================================

        const filieresAvecMatiereSource =
            planning.filieres.filter(
                function (filiere) {
                    return filiere.cellules.some(
                        function (cellule) {
                            return (
                                cellule.estOccupee &&
                                cellule.matiereLibelle === matiereSource
                            );
                        }
                    );
                }
            );

        const estMatiereCommune =
            matiereSource !== "" &&
            filieresAvecMatiereSource.length >= 2;

        // =================================================
        // PROTECTION : NE JAMAIS ÉCRASER / DÉTRUIRE UNE MATIÈRE
        // =================================================

        if (estMatiereCommune) {
            // Vérifier qu'aucune matière (ni source ni autre) n'est détruite
            const cibleLibrePourToutes = filieresAvecMatiereSource.every(
                function (filiere) {
                    const celluleCible = filiere.cellules[index2];
                    return (
                        celluleCible &&
                        (!celluleCible.estOccupee || celluleCible.matiereLibelle === matiereSource)
                    );
                }
            );

            if (!cibleLibrePourToutes) {
                premiereCelluleSelectionnee.style.outline = "";
                premiereCelluleSelectionnee = null;
                alert("⛔ Action impossible : le créneau cible est déjà occupé dans au moins une filière concernée (aucune matière ne peut être écrasée).");
                return;
            }

            // Déplacer la matière commune sur toutes les filières concernées
            filieresAvecMatiereSource.forEach(function (filiere) {
                const celluleSource = filiere.cellules.find(
                    c => c.estOccupee && c.matiereLibelle === matiereSource
                );
                const celluleCible = filiere.cellules[index2];

                if (celluleSource && celluleCible) {
                    celluleSource.matiereLibelle = "";
                    celluleSource.estOccupee = false;
                    celluleSource.estCommune = false;

                    celluleCible.matiereLibelle = matiereSource;
                    celluleCible.estOccupee = true;
                    celluleCible.estCommune = true;
                }
            });

        } else {
            // Matière spécifique : doit rester dans sa filière et ne pas écraser une matière commune
            if (filiere1 !== filiere2) {
                premiereCelluleSelectionnee.style.outline = "";
                premiereCelluleSelectionnee = null;
                alert("⛔ Action impossible : une matière spécifique doit rester sur la ligne de sa filière.");
                return;
            }

            if (cellule2.estOccupee && cellule2.estCommune === true) {
                premiereCelluleSelectionnee.style.outline = "";
                premiereCelluleSelectionnee = null;
                alert("⛔ Action impossible : la cellule cible contient une matière commune.");
                return;
            }

            // Échange propre (aucune matière perdue)
            const matiereLibelle1 = cellule1.matiereLibelle;
            const estOccupee1 = cellule1.estOccupee;
            const estCommune1 = cellule1.estCommune || false;

            cellule1.matiereLibelle = cellule2.matiereLibelle;
            cellule1.estOccupee = cellule2.estOccupee;
            cellule1.estCommune = cellule2.estCommune || false;

            cellule2.matiereLibelle = matiereLibelle1;
            cellule2.estOccupee = estOccupee1;
            cellule2.estCommune = estCommune1;
        }

        // =================================================
        // ANALYSER L'IMPACT DU DÉPLACEMENT ET DEMANDER CONFIRMATION
        // =================================================

        if (window.controleExamens && typeof window.controleExamens.verifierPlanningGlobal === "function") {
            const resultat = window.controleExamens.verifierPlanningGlobal(planning, {
                silencieux: true,
                sessionCode: planning.sessionCode
            });

            const impacts = [];

            // 1. Créneaux consécutifs
            if (resultat?.creneauxSuccessifs && !resultat.creneauxSuccessifs.valide) {
                impacts.push("• Deux examens se suivent le même jour dans une filière.");
            }

            // 2. Matières communes (ex: 2 matières communes le même jour)
            if (resultat?.matieresCommunes && !resultat.matieresCommunes.valide) {
                resultat.matieresCommunes.erreurs.forEach(err => {
                    impacts.push("• " + err.erreur + " (" + err.filiereCode + ").");
                });
            }

            // 3. Équilibrage des créneaux (écart Min/Max)
            if (resultat?.equilibrage && resultat.equilibrage.valide) {
                const eq = resultat.equilibrage;
                if (eq.ecart > 1) {
                    impacts.push(
                        "• Déséquilibre des créneaux : écart de " + eq.ecart +
                        " matière(s) entre le créneau le plus chargé (" + eq.maximum +
                        ") et le moins chargé (" + eq.minimum + ") — niveau : " + eq.equilibre + "."
                    );
                }
            }

            // Si un impact est détecté, afficher le détail et demander OK / Annuler
            if (impacts.length > 0) {
                const continuer = confirm(
                    "⚠️ Conséquences de ce déplacement :\n\n" +
                    impacts.join("\n") +
                    "\n\nCliquez sur OK pour valider ce déplacement malgré tout, ou Annuler pour revenir en arrière."
                );

                if (!continuer) {
                    window.planningCalendrierAdmin = clonerPlanning(planningAvantModification);
                    premiereCelluleSelectionnee.style.outline = "";
                    premiereCelluleSelectionnee = null;
                    afficherPlanning(window.planningCalendrierAdmin);
                    retourCalendrier("Déplacement annulé.");
                    return;
                }
            }
        }

        // =================================================
        // DÉPLACEMENT VALIDÉ PAR L'UTILISATEUR
        // =================================================

        window.planningCalendrierAdmin = planning;
        invaliderCalendrier();
        afficherPlanning(window.planningCalendrierAdmin);
        premiereCelluleSelectionnee = null;
        retourCalendrier("✅ Déplacement effectué. Vous pouvez maintenant Enregistrer puis Publier.");


        // =================================================
        // RÉINITIALISER LA SÉLECTION
        // =================================================

        premiereCelluleSelectionnee =
            null;

        console.log(
            "✓ Calendrier mis à jour après modification."
        );
        } catch (erreur) {
            window.planningCalendrierAdmin = planningAvantModification;
            if (premiereCelluleSelectionnee) {
                premiereCelluleSelectionnee.style.outline = "";
            }
            premiereCelluleSelectionnee = null;
            invaliderCalendrier();
            try { afficherPlanning(window.planningCalendrierAdmin); }
            catch (erreurAffichage) { console.error(erreurAffichage); }
            retourCalendrier("Modification annulée : " + (erreur?.message || String(erreur)));
            console.error(erreur);
        }
    }
);

async function initialiserCalendriersApresFirestore() {

    [
        'btnAfficherCalendrierAdmin',
        'btnRegenererCalendrierAdmin',
        'btnEnregistrerCalendrierAdmin',
        'btnPublierCalendrierAdmin'
    ].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.disabled = true;
    });

    retourCalendrier('Chargement des données du calendrier…');

    // Attendre que le moteur de génération soit disponible
    for (let tentative = 0; tentative < 100; tentative++) {

        try {

            const api = window.generationExamens;

            if (!api) {
                await new Promise(resolve => setTimeout(resolve, 100));
                continue;
            }

            // Charger les données depuis Firestore
            const chargementReussi =
                await api.chargerDonnees();

            if (!chargementReussi) {

                retourCalendrier(
                    'Erreur : impossible de charger les données depuis Firestore.'
                );

                return;
            }

           // Vérifier les données après leur chargement
            const donnees = api.obtenirDonnees();

            // Synchroniser les créneaux réels de Firestore avec controle.js
            if (
                donnees &&
                Array.isArray(donnees.creneaux) &&
                donnees.creneaux.length > 0 &&
                window.controleExamens &&
                typeof window.controleExamens.definirGrilles === "function"
            ) {
                window.controleExamens.definirGrilles(donnees.creneaux);
                console.log("✓ Grilles de contrôle synchronisées avec Firestore :", donnees.creneaux.length, "créneaux.");
            }


            if (
                donnees &&
                Array.isArray(donnees.sessions) &&
                donnees.sessions.length &&
                Array.isArray(donnees.matieres) &&
                donnees.matieres.length
            ) {

                initialiserFiltresCalendrierAdmin();

                retourCalendrier(
                    calendrierUI
                        ? 'Sélectionnez les filtres du calendrier.'
                        : 'Interface du calendrier incomplète.'
                );

                return;
            }

            retourCalendrier(
                'Les données Firestore sont chargées, mais certaines collections sont vides.'
            );

            return;

        } catch (erreur) {

            console.error(
                'Erreur d’initialisation des calendriers :',
                erreur
            );

            retourCalendrier(
                'Erreur de chargement : ' + erreur.message
            );

            return;
        }

    }

    retourCalendrier(
        'Moteur de génération indisponible après 10 secondes. Rechargez la page.'
    );
}


if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialiserCalendriersApresFirestore, { once: true });
else void initialiserCalendriersApresFirestore();
/* =====================================================
   SUPPRESSION D'UNE FILIÈRE AU CLIC SUR SA CELLULE (ADMIN/CALENDRIERS)
===================================================== */

const styleSuppressionFiliereCalendrierAdmin = document.createElement("style");
styleSuppressionFiliereCalendrierAdmin.textContent = `
    #calendriers-admin .tableau-calendrier tbody tr td:first-child {
        cursor: pointer;
        transition: background-color 0.15s, color 0.15s;
    }
    #calendriers-admin .tableau-calendrier tbody tr td:first-child:hover {
        background-color: #fee2e2 !important;
        color: #b91c1c !important;
        text-decoration: line-through;
    }
`;
document.head.appendChild(styleSuppressionFiliereCalendrierAdmin);

document.addEventListener("click", function (evenement) {
    if (etatCalendrier.busy || !etatCalendrier.selection) return;

    const celluleFiliere = evenement.target.closest(
        "#calendriers-admin .tableau-calendrier tbody tr td:first-child"
    );
    if (!celluleFiliere) return;

    const planning = window.planningCalendrierAdmin;
    if (!planning || !Array.isArray(planning.filieres)) return;

    const codeFiliere = celluleFiliere.textContent.trim();
    if (!codeFiliere) return;

    if (planning.filieres.length <= 1) {
        alert("⛔ Impossible de supprimer la dernière filière du calendrier.");
        return;
    }

    const ok = confirm(
        `⚠️ Voulez-vous vraiment supprimer la filière "${codeFiliere}" de ce calendrier ?\n\n(Cliquez ensuite sur "Enregistrer" puis "Publier" pour valider dans Firestore.)`
    );
    if (!ok) return;

    // 1. Retirer la filière de window.planningCalendrierAdmin
    planning.filieres = planning.filieres.filter(
        f => String(f.filiereCode || "").trim() !== codeFiliere
    );

    // 2. Mettre à jour matieresCommunes et matieresSpecifiques pour que le contrôle global reste valide
    if (Array.isArray(planning.matieresCommunes)) {
        planning.matieresCommunes.forEach(mc => {
            if (Array.isArray(mc.filieres)) {
                mc.filieres = mc.filieres.filter(code => String(code).trim() !== codeFiliere);
            }
        });
        planning.matieresCommunes = planning.matieresCommunes.filter(
            mc => Array.isArray(mc.filieres) && mc.filieres.length > 0
        );
    }

    if (Array.isArray(planning.matieresSpecifiques)) {
        planning.matieresSpecifiques = planning.matieresSpecifiques.filter(
            ms => String(ms.filiereCode || "").trim() !== codeFiliere
        );
    }

    // 3. Rafraîchir l'affichage et activer le bouton Enregistrer
    window.planningCalendrierAdmin = planning;
    invaliderCalendrier();
    afficherPlanning(planning);
    retourCalendrier(`✅ Filière "${codeFiliere}" supprimée. Cliquez sur "Enregistrer" puis "Publier" pour sauvegarder.`);
});
/* =====================================================
   MODE SUPPRESSION DE MATIÈRE PAR DOUBLE-CLIC SUR LE CALENDRIER
   (Bouton après Imprimer · Confirmation Oui/Non · Local + Firestore)
===================================================== */
(function installerModeSuppressionMatiereDoubleClic() {
    let modeSuppressionActif = false;

    // 1. Style visuel quand le mode suppression est activé (et masqué à l'impression)
    const styleMode = document.createElement("style");
    styleMode.textContent = `
        body.mode-suppression-matiere #calendriers-admin .tableau-calendrier td.cellule-calendrier-modifiable:hover {
            background-color: #fee2e2 !important;
            outline: 2px solid #dc2626 !important;
            cursor: not-allowed !important;
        }
        @media print {
            #btnModeSupprimerMatiere {
                display: none !important;
            }
        }
    `;
    document.head.appendChild(styleMode);

    // 2. Créer et insérer le bouton juste après "Imprimer"
    function creerBouton() {
        const btnPublier = document.getElementById("btnPublierCalendrierAdmin");
        const conteneurBoutons = btnPublier?.parentNode;
        if (!conteneurBoutons || document.getElementById("btnModeSupprimerMatiere")) return;

        // Chercher le bouton Imprimer dans la même barre d'actions
        const boutonImprimer =
            document.getElementById("btnImprimerCalendrierAdmin") ||
            Array.from(conteneurBoutons.querySelectorAll("button")).find(b =>
                b.textContent.includes("Imprimer")
            );

        const cibleInsertion = boutonImprimer || btnPublier;

        const btn = document.createElement("button");
        btn.id = "btnModeSupprimerMatiere";
        btn.type = "button";
        btn.textContent = "🗑 Supprimer une matière";
        btn.style.cssText = "margin-left:8px; background:#dc2626; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; cursor:pointer; font-weight:600;";
        cibleInsertion.parentNode.insertBefore(btn, cibleInsertion.nextSibling);

        btn.addEventListener("click", function () {
            if (!window.planningCalendrierAdmin) {
                alert("⚠️ Veuillez d'abord afficher un calendrier avant d'activer la suppression.");
                return;
            }
            modeSuppressionActif = !modeSuppressionActif;
            document.body.classList.toggle("mode-suppression-matiere", modeSuppressionActif);

            if (modeSuppressionActif) {
                btn.textContent = "✖ Quitter le mode suppression";
                btn.style.background = "#d97706";
                retourCalendrier("🗑 Mode suppression actif : DOUBLE-CLIQUEZ sur une matière dans le tableau pour la supprimer.");
            } else {
                btn.textContent = "🗑 Supprimer une matière";
                btn.style.background = "#dc2626";
                retourCalendrier("Mode suppression désactivé.");
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", creerBouton);
    } else {
        creerBouton();
    }

    // 3. Écouter le DOUBLE-CLIC sur une cellule matière
    document.addEventListener("dblclick", async function (evenement) {
        if (!modeSuppressionActif) return;

        const td = evenement.target.closest("#calendriers-admin .tableau-calendrier td.cellule-calendrier-modifiable");
        if (!td) return;

        evenement.preventDefault();
        evenement.stopPropagation();

        const planning = window.planningCalendrierAdmin;
        if (!planning || !Array.isArray(planning.filieres)) return;

        const codeFiliere = td.dataset.filiere;
        const indexCellule = Number(td.dataset.index);
        const filiere = planning.filieres.find(f => f.filiereCode === codeFiliere);
        const cellule = filiere?.cellules?.[indexCellule];

        if (!cellule || !cellule.estOccupee || !cellule.matiereLibelle) {
            return; // Cellule déjà vide
        }

        const nomMatiere = cellule.matiereLibelle;
        const estCommune = cellule.estCommune === true;

        // Confirmation Oui / Non
        const messageConfirmation = estCommune
            ? `⚠️ "${nomMatiere}" est une MATIÈRE COMMUNE.\n\nVoulez-vous vraiment la supprimer de TOUTES les filières concernées (en local et dans Firestore) ?`
            : `⚠️ Voulez-vous vraiment supprimer la matière "${nomMatiere}" de la filière "${codeFiliere}" (en local et dans Firestore) ?`;

        if (!confirm(messageConfirmation)) {
            return;
        }

        try {
            // 4. Vider la/les cellule(s) dans l'objet planning
            if (estCommune) {
                planning.filieres.forEach(f => {
                    (f.cellules || []).forEach(c => {
                        if (c.estOccupee && c.matiereLibelle === nomMatiere) {
                            c.estOccupee = false;
                            c.estCommune = false;
                            c.matiereLibelle = "";
                        }
                    });
                });
                if (Array.isArray(planning.matieresCommunes)) {
                    planning.matieresCommunes = planning.matieresCommunes.filter(
                        m => m.matiereLibelle !== nomMatiere
                    );
                }
            } else {
                cellule.estOccupee = false;
                cellule.estCommune = false;
                cellule.matiereLibelle = "";
                if (Array.isArray(planning.matieresSpecifiques)) {
                    planning.matieresSpecifiques = planning.matieresSpecifiques.filter(
                        m => !(m.matiereLibelle === nomMatiere && m.filiereCode === codeFiliere)
                    );
                }
            }

            // 5. Enregistrer en local (via le moteur existant)
            const api = window.generationExamens;
            const resSauvegarde = await api.enregistrerCalendrier(clonerPlanning(planning));

            // 6. Synchroniser avec Firestore (calendriers + collection matieres)
     const { getFirestore, doc, updateDoc, collection, query, where, getDocs, deleteDoc } = await import(
                "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js"
            );

            const { app } = await import("../firebase-config.js");
            const db = getFirestore(app);

            if (resSauvegarde?.id) {
                const cache = JSON.parse(localStorage.getItem("calendriersFSGF") || "{}");
                const etaitPublie = etatCalendrier.published || cache[resSauvegarde.id]?.statut === "publie";

                if (etaitPublie) {
                    await api.publierCalendrier(resSauvegarde.id);
                    etatCalendrier.published = true;
                }

                // Nettoyer les éventuels undefined avant mise à jour Firestore
                const planningPropre = JSON.parse(JSON.stringify(planning));
                await updateDoc(doc(db, "calendriers", resSauvegarde.id), {
                    planning: planningPropre,
                    modifieLe: new Date().toISOString()
                });

                etatCalendrier.savedId = resSauvegarde.id;
                etatCalendrier.fingerprint = empreintePlanning();
                etatCalendrier.dirty = false;
            }

            // Supprimer également la matière dans la collection Firestore "matieres" et en mémoire
            const semestreActuel = document.getElementById("semestreCalendrierAdmin")?.value || "";
            const regimeActuel = document.getElementById("regimeCalendrierAdmin")?.value || "";

            const contraintes = [
                where("niveauCode", "==", planning.niveauCode),
                where("matiereLibelle", "==", nomMatiere)
            ];
            if (!estCommune) {
                contraintes.push(where("filiereCode", "==", codeFiliere));
            }

            const snapMat = await getDocs(query(collection(db, "matieres"), ...contraintes));
            for (const d of snapMat.docs) {
                const data = d.data();
                if ((!semestreActuel || data.semestreCode === semestreActuel) &&
                    (!regimeActuel || data.regimeCode === regimeActuel)) {
                    await deleteDoc(d.ref);
                }
            }

            // Mettre à jour la mémoire locale de generation.js
            const donneesMoteur = api.obtenirDonnees?.();
            if (donneesMoteur && Array.isArray(donneesMoteur.matieres)) {
                donneesMoteur.matieres = donneesMoteur.matieres.filter(m =>
                    !(
                        m.niveauCode === planning.niveauCode &&
                        m.matiereLibelle === nomMatiere &&
                        (estCommune || m.filiereCode === codeFiliere) &&
                        (!semestreActuel || m.semestreCode === semestreActuel) &&
                        (!regimeActuel || m.regimeCode === regimeActuel)
                    )
                );
            }

            // 7. Rafraîchir l'affichage du tableau
            window.planningCalendrierAdmin = planning;
            afficherPlanning(planning);
            actualiserActionsCalendrier();
            retourCalendrier(`✅ Matière "${nomMatiere}" supprimée et synchronisée (local + Firestore).`);

        } catch (erreur) {
            console.error("❌ Erreur lors de la suppression de la matière :", erreur);
            alert("❌ Erreur lors de la mise à jour : " + erreur.message);
        }
    });
})();
/* =====================================================
   MODE AJOUT DE MATIÈRE PAR DOUBLE-CLIC SUR LE CALENDRIER
   (Bouton bleu après Supprimer · Contrôle règles métier · Local + Firestore)
===================================================== */
(function installerModeAjoutMatiereDoubleClic() {
    let modeAjoutActif = false;

    // 1. Style visuel quand le mode ajout est activé (masqué à l'impression)
    const styleModeAjout = document.createElement("style");
    styleModeAjout.textContent = `
        body.mode-ajout-matiere #calendriers-admin .tableau-calendrier td.cellule-calendrier-modifiable:hover {
            background-color: #dbeafe !important;
            outline: 2px solid #1d4ed8 !important;
            cursor: cell !important;
        }
        @media print {
            #btnModeAjouterMatiere {
                display: none !important;
            }
        }
    `;
    document.head.appendChild(styleModeAjout);

    function desactiverModeAjout() {
        modeAjoutActif = false;
        document.body.classList.remove("mode-ajout-matiere");
        const btn = document.getElementById("btnModeAjouterMatiere");
        if (btn) {
            btn.textContent = "➕ Ajouter une matière";
            btn.style.background = "#1d4ed8";
        }
    }

    // 2. Créer et insérer le bouton bleu juste à droite de "Supprimer une matière"
    function creerBoutonAjout() {
        const btnPublier = document.getElementById("btnPublierCalendrierAdmin");
        const conteneurBoutons = btnPublier?.parentNode;
        if (!conteneurBoutons || document.getElementById("btnModeAjouterMatiere")) return;

        const btnSupprimer = document.getElementById("btnModeSupprimerMatiere");
        const boutonImprimer =
            document.getElementById("btnImprimerCalendrierAdmin") ||
            Array.from(conteneurBoutons.querySelectorAll("button")).find(b =>
                b.textContent.includes("Imprimer")
            );

        const cibleInsertion = btnSupprimer || boutonImprimer || btnPublier;

        const btn = document.createElement("button");
        btn.id = "btnModeAjouterMatiere";
        btn.type = "button";
        btn.textContent = "➕ Ajouter une matière";
        btn.style.cssText = "margin-left:8px; background:#1d4ed8; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; cursor:pointer; font-weight:600;";
        cibleInsertion.parentNode.insertBefore(btn, cibleInsertion.nextSibling);

        // Si l'utilisateur clique sur "Supprimer une matière", quitter le mode ajout
        if (btnSupprimer) {
            btnSupprimer.addEventListener("click", function () {
                if (modeAjoutActif) desactiverModeAjout();
            });
        }

        btn.addEventListener("click", function () {
            if (!window.planningCalendrierAdmin) {
                alert("⚠️ Veuillez d'abord afficher un calendrier avant d'activer l'ajout.");
                return;
            }

            // Si le mode suppression était actif, on le désactive proprement
            if (document.body.classList.contains("mode-suppression-matiere")) {
                document.getElementById("btnModeSupprimerMatiere")?.click();
            }

            modeAjoutActif = !modeAjoutActif;
            document.body.classList.toggle("mode-ajout-matiere", modeAjoutActif);

            if (modeAjoutActif) {
                btn.textContent = "✖ Quitter le mode ajout";
                btn.style.background = "#0f766e";
                retourCalendrier("➕ Mode ajout actif : DOUBLE-CLIQUEZ sur une case VIDE du tableau pour ajouter une matière.");
            } else {
                desactiverModeAjout();
                retourCalendrier("Mode ajout désactivé.");
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", creerBoutonAjout);
    } else {
        creerBoutonAjout();
    }

    // 3. Écouter le DOUBLE-CLIC sur une cellule vide du calendrier
    document.addEventListener("dblclick", async function (evenement) {
        if (!modeAjoutActif) return;

        const td = evenement.target.closest("#calendriers-admin .tableau-calendrier td.cellule-calendrier-modifiable");
        if (!td) return;

        evenement.preventDefault();
        evenement.stopPropagation();

        const planning = window.planningCalendrierAdmin;
        if (!planning || !Array.isArray(planning.filieres)) return;

        const codeFiliere = td.dataset.filiere;
        const indexCellule = Number(td.dataset.index);
        const filiere = planning.filieres.find(f => f.filiereCode === codeFiliere);
        const cellule = filiere?.cellules?.[indexCellule];

        if (!cellule) return;

        if (cellule.estOccupee) {
            alert("⛔ Cette case contient déjà la matière \"" + cellule.matiereLibelle + "\". Double-cliquez sur une case vide.");
            return;
        }

        const saisie = prompt(
            `➕ Ajouter une matière pour la filière "${codeFiliere}"\nDate : ${cellule.dateAffichage} | Créneau : ${cellule.heureDebutAffichage} - ${cellule.heureFinAffichage}\n\nEntrez le libellé exact de la matière :`
        );

        if (!saisie || !saisie.trim()) return;
        const nomMatiere = saisie.trim().replace(/\s+/g, " ");

        // Vérifier que la matière n'existe pas déjà dans cette filière
        const dejaDansFiliere = (filiere.cellules || []).some(
            c => c.estOccupee && String(c.matiereLibelle || "").trim().toLowerCase() === nomMatiere.toLowerCase()
        );
        if (dejaDansFiliere) {
            alert(`⛔ La matière "${nomMatiere}" existe déjà dans la filière "${codeFiliere}".`);
            return;
        }

        // Vérifier si cette matière existe déjà dans une autre filière du même niveau (matière commune)
        let placementCommune = null;
        planning.filieres.forEach(f => {
            if (f.filiereCode === codeFiliere) return;
            const cTrouvee = (f.cellules || []).find(
                c => c.estOccupee && String(c.matiereLibelle || "").trim().toLowerCase() === nomMatiere.toLowerCase()
            );
            if (cTrouvee) {
                placementCommune = {
                    libelleExact: cTrouvee.matiereLibelle,
                    dateAffichage: cTrouvee.dateAffichage,
                    creneauOrdre: cTrouvee.creneauOrdre
                };
            }
        });

        if (placementCommune && (placementCommune.dateAffichage !== cellule.dateAffichage || Number(placementCommune.creneauOrdre) !== Number(cellule.creneauOrdre))) {
            alert(
                `⛔ "${placementCommune.libelleExact}" est déjà programmée dans une autre filière du même niveau le ${placementCommune.dateAffichage} (Créneau ${placementCommune.creneauOrdre}).\n\nUne matière commune doit être placée au même jour et au même créneau.`
            );
            return;
        }

        // Vérifier les créneaux consécutifs le même jour
        const ordreCible = Number(cellule.creneauOrdre);
        const examenAdjacent = (filiere.cellules || []).some(
            c => c.estOccupee && c.dateAffichage === cellule.dateAffichage && Math.abs(Number(c.creneauOrdre) - ordreCible) === 1
        );

        if (examenAdjacent) {
            const forcer = confirm(
                `⚠️ Attention : la filière "${codeFiliere}" a déjà un examen dans un créneau consécutif le ${cellule.dateAffichage}.\n\nVoulez-vous ajouter "${nomMatiere}" malgré tout ?`
            );
            if (!forcer) return;
        }

        const libelleFinal = placementCommune ? placementCommune.libelleExact : nomMatiere;
        const estCommune = Boolean(placementCommune);

        try {
            const semestreActuel = document.getElementById("semestreCalendrierAdmin")?.value || "";
            const regimeActuel = document.getElementById("regimeCalendrierAdmin")?.value || "";

            // 4. Mettre à jour la cellule et les listes de matières du planning
            cellule.estOccupee = true;
            cellule.estCommune = estCommune;
            cellule.matiereLibelle = libelleFinal;
            cellule.regimeCode = regimeActuel;
            cellule.semestreCode = semestreActuel;
            cellule.filiereCode = codeFiliere;

            if (estCommune) {
                // Basculer les autres occurrences en estCommune = true et mettre à jour matieresCommunes
                planning.filieres.forEach(f => {
                    (f.cellules || []).forEach(c => {
                        if (c.estOccupee && c.matiereLibelle === libelleFinal) {
                            c.estCommune = true;
                        }
                    });
                });
                if (Array.isArray(planning.matieresSpecifiques)) {
                    planning.matieresSpecifiques = planning.matieresSpecifiques.filter(
                        m => m.matiereLibelle !== libelleFinal
                    );
                }
                if (Array.isArray(planning.matieresCommunes)) {
                    let mc = planning.matieresCommunes.find(m => m.matiereLibelle === libelleFinal);
                    if (!mc) {
                        const filieresConcern = planning.filieres
                            .filter(f => (f.cellules || []).some(c => c.estOccupee && c.matiereLibelle === libelleFinal))
                            .map(f => f.filiereCode);
                        planning.matieresCommunes.push({
                            matiereLibelle: libelleFinal,
                            filieres: filieresConcern,
                            regimeCode: regimeActuel,
                            semestreCode: semestreActuel
                        });
                    } else if (!mc.filieres.includes(codeFiliere)) {
                        mc.filieres.push(codeFiliere);
                    }
                }
            } else {
                if (Array.isArray(planning.matieresSpecifiques)) {
planning.matieresSpecifiques.push({
matiereLibelle: libelleFinal,
filiereCode: codeFiliere,
regimeCode: regimeActuel,
semestreCode: semestreActuel
});
}
}
// 5. Enregistrer en local
const api = window.generationExamens;
const resSauvegarde = await api.enregistrerCalendrier(clonerPlanning(planning));
// 6. Synchroniser avec Firestore (calendriers + collection matieres)
const { getFirestore, doc, updateDoc, collection, addDoc } = await import(
"https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js"
);
const { app } = await import("../firebase-config.js");
const db = getFirestore(app);
if (resSauvegarde?.id) {
const cache = JSON.parse(localStorage.getItem("calendriersFSGF") || "{}");
const etaitPublie = etatCalendrier.published || cache[resSauvegarde.id]?.statut === "publie";
if (etaitPublie) {
await api.publierCalendrier(resSauvegarde.id);
etatCalendrier.published = true;
}
const planningPropre = JSON.parse(JSON.stringify(planning));
await updateDoc(doc(db, "calendriers", resSauvegarde.id), {
planning: planningPropre,
modifieLe: new Date().toISOString()
});
etatCalendrier.savedId = resSauvegarde.id;
etatCalendrier.fingerprint = empreintePlanning();
etatCalendrier.dirty = false;
}
// Ajouter la matière dans Firestore "matieres" et en mémoire
const nouvelleMatiereDoc = {
niveauCode: planning.niveauCode,
filiereCode: codeFiliere,
matiereLibelle: libelleFinal,
regimeCode: regimeActuel,
semestreCode: semestreActuel
};
await addDoc(collection(db, "matieres"), nouvelleMatiereDoc);
const donneesMoteur = api.obtenirDonnees?.();
if (donneesMoteur && Array.isArray(donneesMoteur.matieres)) {
donneesMoteur.matieres.push(nouvelleMatiereDoc);
}
// 7. Rafraîchir l'affichage du tableau
window.planningCalendrierAdmin = planning;
afficherPlanning(planning);
actualiserActionsCalendrier();
retourCalendrier(`✅ Matière "${libelleFinal}" ajoutée à ${codeFiliere} et synchronisée (local + Firestore).`);
} catch (erreur) {
console.error("❌ Erreur lors de l'ajout de la matière :", erreur);
alert("❌ Erreur lors de l'ajout : " + erreur.message);
}
});
})();

/* =====================================================
   SUPPRESSION CIBLÉE DU CALENDRIER AFFICHÉ
   (Supprime uniquement la sélection active dans Firestore + localStorage)
===================================================== */
(function installerSuppressionCalendrierCible() {
    function lierBoutonSuppressionCalendrier() {
        const btnSupprimer = document.getElementById("btnSupprimerCeCalendrierAdmin");
        const selectNiveau = document.getElementById("niveauCalendrierAdmin");
        const selectSemestre = document.getElementById("semestreCalendrierAdmin");
        const selectRegime = document.getElementById("regimeCalendrierAdmin");
        const selectSession = document.getElementById("sessionCalendrierAdmin");

        if (!btnSupprimer || !selectNiveau || !selectSemestre || !selectRegime || !selectSession) {
            return;
        }

        function majEtatBoutonSupprimer() {
            const complet =
                Boolean(selectNiveau.value) &&
                Boolean(selectSemestre.value) &&
                Boolean(selectRegime.value) &&
                Boolean(selectSession.value);
            btnSupprimer.disabled = !complet;
        }

        [selectNiveau, selectSemestre, selectRegime, selectSession].forEach((sel) => {
            sel.addEventListener("change", majEtatBoutonSupprimer);
        });
        majEtatBoutonSupprimer();

        btnSupprimer.addEventListener("click", async function () {
            const niveau = selectNiveau.value.trim();
            const semestre = selectSemestre.value.trim();
            const regime = selectRegime.value.trim();
            const sessionCode = selectSession.value.trim();

            if (!niveau || !semestre || !regime || !sessionCode) {
                alert("⚠️ Veuillez sélectionner le niveau, le semestre, le régime et la session.");
                return;
            }

            const sessionObj = window.generationExamens?.obtenirSession?.(sessionCode);
            const annee =
                String(sessionObj?.anneeUniversitaire || "").trim() ||
                document.getElementById("anneeUniversitaireAdmin")?.textContent.trim() ||
                "";

            if (!annee) {
                alert("❌ Impossible de déterminer l'année universitaire.");
                return;
            }

            const idCalendrier = `calendrier_${annee}_${niveau}_${semestre}_${regime}_${sessionCode}`;

            const confirmer = confirm(
                `⚠️ SUPPRESSION CIBLÉE\n\n` +
                `Vous allez supprimer uniquement le calendrier :\n` +
                `• Niveau : ${niveau}\n` +
                `• Semestre : ${semestre} | Régime : ${regime}\n` +
                `• Session : ${sessionCode} (${annee})\n\n` +
                `Les autres sessions (ex. DS1) ne seront PAS touchées.\n\n` +
                `Voulez-vous continuer ?`
            );
            if (!confirmer) return;

            const texteOriginal = btnSupprimer.textContent;
            btnSupprimer.disabled = true;
            btnSupprimer.textContent = "⏳ Suppression...";

            try {
                const { getFirestore, doc, deleteDoc } = await import(
                   "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js"
                );
                const { app } = await import("../firebase-config.js");
                const db = getFirestore(app);

                               // 1. Supprimer le document ciblé dans Firestore
                await deleteDoc(doc(db, "calendriers", idCalendrier));

                // 2. Nettoyer toutes les entrées correspondantes dans localStorage
                try {
                    const cache = JSON.parse(localStorage.getItem("calendriersFSGF") || "{}");
                    Object.keys(cache).forEach((cle) => {
                        if (
                            cle === idCalendrier ||
                            (cle.includes(`_${niveau}_`) && cle.endsWith(`_${sessionCode}`))
                        ) {
                            delete cache[cle];
                        }
                    });
                    localStorage.setItem("calendriersFSGF", JSON.stringify(cache));
                } catch (_) { /* ignore */ }

                // 3. Réinitialiser l'affichage et l'état mémoire si ce calendrier était affiché
                window.planningCalendrierAdmin = null;
                etatCalendrier.selection = null;
                etatCalendrier.savedId = null;
                etatCalendrier.dirty = false;
                etatCalendrier.published = false;

                const zoneCalendrier = document.querySelector(".bloc-calendrier");
                if (zoneCalendrier) {
                    zoneCalendrier.innerHTML = `<p>Calendrier <strong>${niveau} — ${sessionCode}</strong> supprimé. Cliquez sur « Régénérer le calendrier » pour en créer un nouveau.</p>`;
                }

                actualiserActionsCalendrier();
                retourCalendrier(`✅ Calendrier "${niveau} — ${sessionCode}" supprimé (Firestore + local).`);
                alert(`✅ Le calendrier ${niveau} (${sessionCode}) a été supprimé avec succès.`);
            } catch (erreur) {
                console.error("❌ Erreur lors de la suppression ciblée :", erreur);
                alert("❌ Erreur lors de la suppression : " + erreur.message);
            } finally {
                btnSupprimer.textContent = texteOriginal;
                majEtatBoutonSupprimer();
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", lierBoutonSuppressionCalendrier);
    } else {
        lierBoutonSuppressionCalendrier();
    }
})();
/* =====================================================
   RECHERCHE DE LOCAL OU DE MATIÈRE DANS LE CALENDRIER AFFICHÉ
===================================================== */
(function installerRechercheCalendrierAdmin() {
    const styleRecherche = document.createElement("style");
    styleRecherche.textContent = `
        @media print {
            #zoneRechercheCalendrierAdmin,
            #resultatsRechercheCalendrierAdmin {
                display: none !important;
            }
        }
    `;
    document.head.appendChild(styleRecherche);

    function normaliserTexte(str) {
        return String(str || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .trim();
    }

    function initialiserZoneRecherche() {
        const btnSupprimerCal = document.getElementById("btnSupprimerCeCalendrierAdmin");
        if (!btnSupprimerCal || document.getElementById("zoneRechercheCalendrierAdmin")) {
            return;
        }

        const conteneurRecherche = document.createElement("span");
        conteneurRecherche.id = "zoneRechercheCalendrierAdmin";
        conteneurRecherche.style.cssText =
            "display: inline-flex; align-items: center; gap: 6px; margin-left: 10px; vertical-align: middle;";

        const inputRecherche = document.createElement("input");
        inputRecherche.type = "text";
        inputRecherche.id = "inputRechercheCalendrierAdmin";
        inputRecherche.placeholder = "🔍 Local ou matière...";
        inputRecherche.style.cssText =
            "padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 14px; min-width: 210px;";

        const btnRechercher = document.createElement("button");
        btnRechercher.type = "button";
        btnRechercher.id = "btnRechercherCalendrierAdmin";
        btnRechercher.textContent = "Rechercher";
        btnRechercher.style.cssText =
            "padding: 8px 14px; background-color: #0284c7; color: #ffffff; border: none; border-radius: 6px; cursor: pointer; font-weight: 600;";

        conteneurRecherche.appendChild(inputRecherche);
        conteneurRecherche.appendChild(btnRechercher);
        btnSupprimerCal.parentNode.insertBefore(conteneurRecherche, btnSupprimerCal.nextSibling);

        function executerRecherche() {
            const saisieBrute = inputRecherche.value.trim();
            const terme = normaliserTexte(saisieBrute);

            if (!terme) {
                alert("⚠️ Veuillez saisir un local (ex. Amphi 1) ou une partie du nom d'une matière.");
                inputRecherche.focus();
                return;
            }

            const planning = window.planningCalendrierAdmin;
            if (!planning || !Array.isArray(planning.filieres) || planning.filieres.length === 0) {
                alert("⚠️ Aucun calendrier n'est actuellement affiché. Sélectionnez les 4 filtres et cliquez sur « Afficher le calendrier ».");
                inputRecherche.value = "";
                return;
            }

            let zoneEtat = document.getElementById("etatCalendrierAdmin");
            if (!zoneEtat) {
                retourCalendrier("Sélectionnez les filtres du calendrier.");
                zoneEtat = document.getElementById("etatCalendrierAdmin");
            }

            let zoneResultats = document.getElementById("resultatsRechercheCalendrierAdmin");
            if (!zoneResultats) {
                zoneResultats = document.createElement("div");
                zoneResultats.id = "resultatsRechercheCalendrierAdmin";
                zoneResultats.style.marginTop = "14px";
                zoneEtat.parentNode.insertBefore(zoneResultats, zoneEtat.nextSibling);
            }

            const resultats = [];

            planning.filieres.forEach((filiere) => {
                const codeFiliere = filiere.filiereCode || "-";
                const listeAmphis = Array.isArray(filiere.amphis) ? filiere.amphis : [];
                const texteAmphis = listeAmphis.length > 0 ? listeAmphis.join(" || ") : "Non affecté";
                const correspondLocal = listeAmphis.some((a) => normaliserTexte(a).includes(terme));

                (filiere.cellules || []).forEach((cellule) => {
                    if (!cellule.estOccupee) return;

                    const libelleMatiere = cellule.matiereLibelle || "";
                    const correspondMatiere = normaliserTexte(libelleMatiere).includes(terme);

                    if (correspondLocal || correspondMatiere) {
                        const dateObj = normaliserDateCellule(cellule.dateAffichage || cellule.date);
                        const dateFormatee = dateObj ? formaterDateLongue(dateObj) : (cellule.dateAffichage || "-");
                        const horaire = `${cellule.heureDebutAffichage || ""} - ${cellule.heureFinAffichage || ""}`;

                        resultats.push({
                            filiere: codeFiliere,
                            amphis: texteAmphis,
                            date: dateFormatee,
                            creneau: horaire,
                            matiere: libelleMatiere
                        });
                    }
                });
            });

            if (resultats.length === 0) {
                zoneResultats.innerHTML = `
                    <div style="padding: 12px 16px; background: #fffbeb; color: #92400e; border: 1px solid #fde68a; border-radius: 8px; display: flex; justify-content: space-between; align-items: center;">
                        <span>Aucun résultat trouvé pour <strong>« ${saisieBrute} »</strong> dans le calendrier <strong>${planning.niveauCode || ""} (${planning.sessionCode || ""})</strong>.</span>
                        <button type="button" onclick="document.getElementById('resultatsRechercheCalendrierAdmin').remove()" style="background: none; border: none; font-weight: bold; cursor: pointer; color: #92400e;">✖</button>
                    </div>
                `;
            } else {
                const lignesHtml = resultats
                    .map(
                        (r) => `
                        <tr>
                            <td style="padding: 8px 10px; border: 1px solid #cbd5e1; font-weight: 600;">${r.filiere}</td>
                            <td style="padding: 8px 10px; border: 1px solid #cbd5e1; color: #0369a1; font-weight: 600;">${r.amphis}</td>
                            <td style="padding: 8px 10px; border: 1px solid #cbd5e1;">${r.date}</td>
                            <td style="padding: 8px 10px; border: 1px solid #cbd5e1; white-space: nowrap;">${r.creneau}</td>
                            <td style="padding: 8px 10px; border: 1px solid #cbd5e1;">${r.matiere}</td>
                        </tr>`
                    )
                    .join("");

                zoneResultats.innerHTML = `
                    <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                            <strong style="color: #0f172a; font-size: 15px;">
                                🔎 Résultats pour « <span style="color: #0284c7;">${saisieBrute}</span> » (${resultats.length} trouvé${resultats.length > 1 ? "s" : ""})
                            </strong>
                            <button type="button" onclick="document.getElementById('resultatsRechercheCalendrierAdmin').remove()" style="padding: 4px 10px; background: #e2e8f0; border: none; border-radius: 5px; cursor: pointer; font-weight: 600;">
                                Fermer ✖
                            </button>
                        </div>
                        <div style="overflow-x: auto;">
                            <table style="width: 100%; border-collapse: collapse; background: #ffffff; font-size: 14px;">
                                <thead>
                                    <tr style="background: #e0f2fe; text-align: left; color: #0c4a6e;">
                                        <th style="padding: 8px 10px; border: 1px solid #cbd5e1;">Filière</th>
                                        <th style="padding: 8px 10px; border: 1px solid #cbd5e1;">Local / Amphi</th>
                                        <th style="padding: 8px 10px; border: 1px solid #cbd5e1;">Date</th>
                                        <th style="padding: 8px 10px; border: 1px solid #cbd5e1;">Créneau</th>
                                        <th style="padding: 8px 10px; border: 1px solid #cbd5e1;">Matière</th>
                                    </tr>
                                </thead>
                                <tbody>${lignesHtml}</tbody>
                            </table>
                        </div>
                    </div>
                `;
            }

            // Nettoyage automatique de la zone de recherche
            inputRecherche.value = "";
            inputRecherche.focus();
        }

        btnRechercher.addEventListener("click", executerRecherche);
        inputRecherche.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                executerRecherche();
            }
        });

        // Nettoyage avec la touche Échap
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                inputRecherche.value = "";
                document.getElementById("resultatsRechercheCalendrierAdmin")?.remove();
            }
        });

        // Nettoyage lors d'un changement de filtre
        [
            "niveauCalendrierAdmin",
            "semestreCalendrierAdmin",
            "regimeCalendrierAdmin",
            "sessionCalendrierAdmin"
        ].forEach((id) => {
            document.getElementById(id)?.addEventListener("change", () => {
                inputRecherche.value = "";
document.getElementById("resultatsRechercheCalendrierAdmin")?.remove();
});
});
}
if (document.readyState === "loading") {
document.addEventListener("DOMContentLoaded", initialiserZoneRecherche);
} else {
initialiserZoneRecherche();
}
})();
