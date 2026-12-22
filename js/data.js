// =====================================================
// PLANIFICATION DES EXAMENS FSGF
// DATA.JS
// Chargement et préparation des fichiers Excel
// Compatible SITE PUBLIC + ADMIN
// =====================================================


// =====================================================
// 1. DONNÉES GLOBALES
// =====================================================

let donneesExamens = {
    matieres: [],
    sessions: [],
    creneaux: []
};

let donneesRessources = {
    sallesAmphis: [],
    effectifs: []
};


// =====================================================
// 2. ÉTAT DU CHARGEMENT
// =====================================================

let chargementTermine = false;
let chargementReussi = false;

let resolveDonneesChargees;
const donneesChargees = new Promise(function (resolve) {
    resolveDonneesChargees = resolve;
});


// =====================================================
// 3. DÉTERMINER LE CHEMIN DU DOSSIER DATA
// =====================================================

function obtenirCheminData() {
    const cheminActuel = window.location.pathname;
    if (cheminActuel.includes("/admin/")) {
        return "../data/";
    }
    return "data/";
}


// =====================================================
// 4. LECTURE D'UN FICHIER EXCEL
// =====================================================

async function lireFichierExcel(url) {
    const urlSansCache = url + (url.includes("?") ? "&" : "?") + "v=" + Date.now();

    const reponse = await fetch(urlSansCache, {
        cache: "no-store"
    });

    if (!reponse.ok) {
        throw new Error(
            `Impossible de charger le fichier Excel : ${url} (HTTP ${reponse.status})`
        );
    }

    const tableau = await reponse.arrayBuffer();
    return XLSX.read(tableau, { type: "array" });
}


// =====================================================
// 5. CONVERSION D'UNE FEUILLE EXCEL
// =====================================================

function lireFeuille(classeur, nomFeuille) {
    if (!classeur.Sheets[nomFeuille]) {
        throw new Error(`La feuille "${nomFeuille}" est introuvable.`);
    }

    const donnees = XLSX.utils.sheet_to_json(
        classeur.Sheets[nomFeuille],
        { defval: "" }
    );

    console.log(`Feuille "${nomFeuille}" :`, donnees.length, "ligne(s)");
    return donnees;
}


// =====================================================
// 5 BIS. CONVERSION DES DATES ET HORAIRES EXCEL
// =====================================================

function convertirDateExcel(valeur) {
    if (valeur === "" || valeur === null || valeur === undefined) {
        return null;
    }

    // Support des dates déjà écrites en texte (JJ/MM/AAAA ou AAAA-MM-JJ)
    if (typeof valeur === "string") {
        const str = valeur.trim();
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
            const [j, m, a] = str.split("/");
            return new Date(Number(a), Number(m) - 1, Number(j));
        }
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            return new Date(str);
        }
    }

    const nombre = Number(valeur);
    if (Number.isNaN(nombre)) {
        return null;
    }

    const dateExcel = XLSX.SSF.parse_date_code(nombre);
    if (!dateExcel) {
        return null;
    }

    return new Date(dateExcel.y, dateExcel.m - 1, dateExcel.d);
}

function formaterDate(valeur) {
    if (typeof valeur === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(valeur.trim())) {
        return valeur.trim();
    }

    const date = convertirDateExcel(valeur);
    if (!date || Number.isNaN(date.getTime())) {
        return String(valeur || "");
    }

    const jour = String(date.getDate()).padStart(2, "0");
    const mois = String(date.getMonth() + 1).padStart(2, "0");
    const annee = date.getFullYear();

    return `${jour}/${mois}/${annee}`;
}

function convertirHeureExcel(valeur) {
    if (valeur === "" || valeur === null || valeur === undefined) {
        return "";
    }

    if (typeof valeur === "string" && valeur.includes("h")) {
        return valeur.trim();
    }

    const fraction = Number(valeur);
    if (Number.isNaN(fraction)) {
        return String(valeur);
    }

    const totalMinutes = Math.round(fraction * 24 * 60);
    const heures = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    return String(heures).padStart(2, "0") + "h" + String(minutes).padStart(2, "0");
}


// =====================================================
// 6. CHARGEMENT DU FICHIER PARAMÉTRAGE
// =====================================================

async function chargerParametrageExamens() {
    const url = obtenirCheminData() + "parametrage_examens.xlsx";
    console.log("Chargement :", url);

    const classeur = await lireFichierExcel(url);

    // Matières
    donneesExamens.matieres = lireFeuille(classeur, "matieres");

    // Sessions
    donneesExamens.sessions = lireFeuille(classeur, "sessions").map(function (session) {
        return {
            ...session,
            dateDebutAffichage: formaterDate(session.dateDebut),
            dateFinAffichage: formaterDate(session.dateFin)
        };
    });

    // Créneaux
    donneesExamens.creneaux = lireFeuille(classeur, "creneaux").map(function (creneau) {
        return {
            ...creneau,
            heureDebutAffichage: convertirHeureExcel(creneau.heureDebut),
            heureFinAffichage: convertirHeureExcel(creneau.heureFin)
        };
    });

    console.log("✓ parametrage_examens.xlsx chargé");
}


// =====================================================
// 7. CHARGEMENT DES SALLES ET AMPHIS
// =====================================================

async function chargerSallesAmphis() {
    const url = obtenirCheminData() + "salles_amphis.xlsx";
    console.log("Chargement :", url);

    const classeur = await lireFichierExcel(url);
    donneesRessources.sallesAmphis = lireFeuille(classeur, "salles_amphis");

    console.log("✓ salles_amphis.xlsx chargé");
}


// =====================================================
// 8. CHARGEMENT GLOBAL
// =====================================================

async function chargerToutesLesDonnees() {
    try {
        chargementTermine = false;
        chargementReussi = false;

        await chargerParametrageExamens();
        await chargerSallesAmphis();

        chargementTermine = true;
        chargementReussi = true;

        console.log("✓ TOUTES LES DONNÉES EXCEL SONT CHARGÉES");
        resolveDonneesChargees(true);
        return true;

    } catch (erreur) {
        chargementTermine = true;
        chargementReussi = false;

        console.error("❌ ERREUR DE CHARGEMENT DES DONNÉES :", erreur);
        resolveDonneesChargees(false);
        return false;
    }
}


// =====================================================
// 9. ACCÈS AUX DONNÉES & API GLOBALE
// =====================================================

function obtenirMatieres() { return donneesExamens.matieres; }
function obtenirSessions() { return donneesExamens.sessions; }
function obtenirCreneaux() { return donneesExamens.creneaux; }
function obtenirSallesAmphis() { return donneesRessources.sallesAmphis; }

window.obtenirMatieres = obtenirMatieres;
window.obtenirSessions = obtenirSessions;
window.obtenirCreneaux = obtenirCreneaux;
window.obtenirSallesAmphis = obtenirSallesAmphis;
window.donneesChargees = donneesChargees;


// =====================================================
// 10. ÉTAT DU CHARGEMENT
// =====================================================

function donneesSontChargees() { return chargementTermine; }
function donneesSontDisponibles() { return chargementTermine && chargementReussi; }


// =====================================================
// 11. INITIALISATION SÉCURISÉE
// =====================================================

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", chargerToutesLesDonnees, { once: true });
} else {
    chargerToutesLesDonnees();
}
