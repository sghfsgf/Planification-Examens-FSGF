// =========================================================
// PLANIFICATION DES EXAMENS - FSGF
// APP.JS
// Navigation et gestion générale de l'interface
// =========================================================

import {
    getFirestore,
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";
import { app } from "../firebase-config.js";

const db = getFirestore(app);

function initialiserApplicationPublique() {

    // -----------------------------------------------------
    // Éléments principaux
    // -----------------------------------------------------

    const boutonsMenu = document.querySelectorAll(
        ".menu-principal button[data-section]"
    );

    const sections = document.querySelectorAll(
        ".section-app"
    );

    const anneeAffichee = document.getElementById(
        "anneeAffichee"
    );


    // =====================================================
    // 1. AFFICHER UNE SECTION
    // =====================================================

    function afficherSection(idSection) {
        sections.forEach(section => {
            section.classList.remove("active");
        });

        const section = document.getElementById(idSection);
        if (section) {
            section.classList.add("active");
        }

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });
    }


    // =====================================================
    // 2. GESTION DU MENU PRINCIPAL
    // =====================================================

    boutonsMenu.forEach(bouton => {
        bouton.addEventListener("click", () => {
            const idSection = bouton.dataset.section;
            if (!idSection) {
                return;
            }
            afficherSection(idSection);
        });
    });


    // =====================================================
    // 3. NIVEAU DU CALENDRIER
    // =====================================================

    const selectNiveau = document.getElementById("selectNiveau");
    const niveauCalendrier = document.getElementById("niveauCalendrier");
    const recapNiveau = document.getElementById("recapNiveau");

    function mettreAJourNiveau() {
        if (!selectNiveau) {
            return;
        }
        const niveau = selectNiveau.value;

        if (niveauCalendrier) {
            niveauCalendrier.textContent = niveau;
        }
        if (recapNiveau) {
            recapNiveau.textContent = niveau;
        }
    }

    if (selectNiveau) {
        selectNiveau.addEventListener("change", mettreAJourNiveau);
    }

    mettreAJourNiveau();


    // =====================================================
    // 4. BOUTON AFFICHER LE CALENDRIER
    // =====================================================

    const selectSemestre = document.getElementById("selectSemestre");
    const selectRegime = document.getElementById("selectRegime");
    const selectSession = document.getElementById("selectSession");
    const btnAfficherCalendrier = document.getElementById("btnAfficherCalendrier");

    if (btnAfficherCalendrier) {
        btnAfficherCalendrier.addEventListener("click", async function () {
            const niveau = selectNiveau ? selectNiveau.value : "";
            const semestre = selectSemestre ? selectSemestre.value : "";
            const regime = selectRegime ? selectRegime.value : "";
            const sessionCode = selectSession ? selectSession.value : "";

            console.log("📅 Demande d'affichage du calendrier :", {
                niveau,
                semestre,
                regime,
                sessionCode
            });

            if (!niveau || !semestre || !regime || !sessionCode) {
                console.warn("⚠️ Paramètres du calendrier incomplets.");
                return;
            }

            if (niveauCalendrier) {
                niveauCalendrier.textContent = niveau;
            }

            if (typeof window.construireCalendrier === "function") {
                await window.construireCalendrier();
            } else {
                console.error("❌ construireCalendrier() est introuvable.");
            }
        });
    }


    // =====================================================
    // 5. BOUTON CONSULTATION SMARTPHONE
    // =====================================================

    const btnConsultationMobile = document.getElementById("btnConsultationMobile");

    if (btnConsultationMobile) {
        btnConsultationMobile.addEventListener("click", () => {
            afficherSection("calendriers");
        });
    }


     // =====================================================
    // 6. FORMATAGE DES DATES (EXCEL SERIAL, FIRESTORE TIMESTAMP, ISO OU JJ/MM/AAAA)
    // =====================================================

    function formaterDateSession(val) {
        if (val === null || val === undefined || val === "") return "";

        // 1. Si c'est un Timestamp Firestore
        if (typeof val === "object" && typeof val.toDate === "function") {
            const d = val.toDate();
            return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
        }

        // 2. Si c'est un numéro de série Excel (ex: 46391) ou une chaîne numérique
        const num = Number(val);
        if (!Number.isNaN(num) && num > 20000 && num < 100000) {
            // Conversion standard Excel (base 30/12/1899 en UTC pour éviter tout décalage horaire)
            const dateUTC = new Date(Math.round((num - 25569) * 86400 * 1000));
            const j = String(dateUTC.getUTCDate()).padStart(2, "0");
            const m = String(dateUTC.getUTCMonth() + 1).padStart(2, "0");
            const a = dateUTC.getUTCFullYear();
            return `${j}/${m}/${a}`;
        }

        // 3. Si c'est une chaîne au format ISO (AAAA-MM-JJ)
        const str = String(val).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            const [a, m, j] = str.substring(0, 10).split("-");
            return `${j}/${m}/${a}`;
        }

        return str;
    }


    // =====================================================
    // 7. AFFICHER LES SESSIONS SUR L'ACCUEIL (FIRESTORE -> EXCEL)
    // =====================================================

    async function afficherSessionsAccueil() {
        const corpsTableau = document.getElementById("corpsTableauSessions");
        if (!corpsTableau) {
            return;
        }

        let sessions = [];

        // A. Chargement prioritaire depuis Firestore (collection "sessions")
        try {
            const snapshot = await getDocs(collection(db, "sessions"));
            if (!snapshot.empty) {
                sessions = snapshot.docs.map(doc => {
                    const d = doc.data();
                    return {
                        anneeUniversitaire: d.anneeUniversitaire || d.annee || "",
                        semestreCode: d.semestreCode || d.semestre || "",
                        regimeCode: d.regimeCode || d.regime || "",
                        sessionCode: d.sessionCode || d.code || doc.id,
                        sessionLibelle: d.sessionLibelle || d.libelle || d.intitule || "",
                        dateDebutAffichage: formaterDateSession(d.dateDebutAffichage || d.dateDebut),
                        dateFinAffichage: formaterDateSession(d.dateFinAffichage || d.dateFin)
                    };
                });
                console.log("🔥 Sessions chargées depuis Firestore :", sessions.length);
            }
        } catch (err) {
            console.warn("⚠️ Impossible de lire Firestore, repli sur Excel :", err);
        }

        // B. Repli sur le fichier Excel si Firestore est vide ou inaccessible
        if (sessions.length === 0 && window.donneesChargees) {
            const chargementOK = await window.donneesChargees;
            if (chargementOK && typeof window.obtenirSessions === "function") {
                sessions = window.obtenirSessions();
                console.log("📊 Sessions chargées depuis Excel :", sessions.length);
            }
        }

        // C. Filtrage sur l'année universitaire affichée en haut de page
        const anneeActive = anneeAffichee ? anneeAffichee.textContent.trim() : "";
        let sessionsFiltrees = sessions;

        if (anneeActive) {
            const parAnnee = sessions.filter(
                s => String(s.anneeUniversitaire).trim() === anneeActive
            );
            if (parAnnee.length > 0) {
                sessionsFiltrees = parAnnee;
            }
        }

        // D. Tri par semestre (S1, S2) puis par code de session
        sessionsFiltrees.sort((a, b) => {
            const compSem = String(a.semestreCode).localeCompare(String(b.semestreCode));
            if (compSem !== 0) return compSem;
            return String(a.sessionCode).localeCompare(String(b.sessionCode));
        });

        // E. Rendu dans le tableau HTML
        corpsTableau.innerHTML = "";

        if (!Array.isArray(sessionsFiltrees) || sessionsFiltrees.length === 0) {
            const ligne = document.createElement("tr");
            ligne.innerHTML = `
                <td colspan="7">
                    Aucune session disponible.
                </td>
            `;
            corpsTableau.appendChild(ligne);
            return;
        }

        sessionsFiltrees.forEach(function (session) {
            const ligne = document.createElement("tr");
            ligne.innerHTML = `
                <td>${session.anneeUniversitaire || ""}</td>
                <td>${session.semestreCode || ""}</td>
                <td>${session.regimeCode || ""}</td>
                <td>${session.sessionCode || ""}</td>
                <td>${session.sessionLibelle || ""}</td>
                <td>${session.dateDebutAffichage || ""}</td>
                <td>${session.dateFinAffichage || ""}</td>
            `;
            corpsTableau.appendChild(ligne);
        });

        console.log("📅 Sessions affichées sur l'accueil :", sessionsFiltrees.length);
    }


    // =====================================================
    // 8. INITIALISATION
    // =====================================================

    afficherSection("accueil");
    afficherSessionsAccueil();

    console.log("Planification des examens : application initialisée.");
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialiserApplicationPublique, { once: true });
} else {
    initialiserApplicationPublique();
}
