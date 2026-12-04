import { app } from "../firebase-config.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.7.0/auth-admin.js";

const auth = getAuth(app);

const ecranConnexion = document.getElementById("ecranConnexionAdmin");
const formConnexion  = document.getElementById("formConnexionAdmin");
const champLogin     = document.getElementById("loginAdmin");
const champMdp       = document.getElementById("mdpAdmin");
const msgErreur      = document.getElementById("erreurConnexionAdmin");
const btnConnexion   = document.getElementById("btnSoumettreConnexionAdmin");
const btnDeconnexion = document.getElementById("btnDeconnexionAdmin");

// 1. Surveiller l'état de connexion à l'ouverture et à chaque changement
onAuthStateChanged(auth, (utilisateur) => {
    if (ecranConnexion) {
        ecranConnexion.style.display = utilisateur ? "none" : "flex";
    }
    if (btnDeconnexion) {
        btnDeconnexion.style.display = utilisateur ? "inline-flex" : "none";
    }
});

// 2. Gérer la connexion via la fenêtre Admin + Login
if (formConnexion) {
    formConnexion.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (msgErreur) msgErreur.textContent = "";

        const saisie = String(champLogin?.value ?? "").trim();
        // Permet de taper simplement "admin" au lieu de "admin@fsgf.local"
        const email  = saisie.includes("@") ? saisie : `${saisie}@fsgf.local`;
        const mdp    = champMdp?.value ?? "";

        if (btnConnexion) {
            btnConnexion.disabled = true;
            btnConnexion.textContent = "⏳ Vérification...";
        }

        try {
            await signInWithEmailAndPassword(auth, email, mdp);
            formConnexion.reset();
        } catch (erreur) {
            if (msgErreur) {
                msgErreur.textContent = "❌ Identifiant ou mot de passe incorrect.";
            }
        } finally {
            if (btnConnexion) {
                btnConnexion.disabled = false;
                btnConnexion.textContent = "Se connecter";
            }
        }
    });
}

// 3. Gérer la déconnexion
if (btnDeconnexion) {
    btnDeconnexion.addEventListener("click", async () => {
        await signOut(auth);
    });
}
