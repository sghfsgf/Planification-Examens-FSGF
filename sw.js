const CACHE_NAME = 'examens-fsgf-v3';

const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './style.css',
    './firebase-config.js',
    
    // Dossier js
    './js/app.js',
    './js/calendriers.js',
    './js/data.js',
    './js/jspdf.umd.min.js',
    './js/jspdf.plugin.autotable.min.js',

    // Dossier admin
    './admin/',
    './admin/index.html',
    './admin/style-admin.css',
    './admin/affectation-salles.js',
    './admin/auth-admin.js',
    './admin/calendriers.js',
    './admin/controle.js',
    './admin/generation.js',
    './admin/import-donnees.js',
    './admin/impression-calendrier.js',
    './admin/recap.js',
    './admin/siad.js'
];

// 1. Installation : mise en cache des fichiers statiques uniquement
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
});

// 2. Activation : suppression immédiate des anciens caches (v1, v2...)
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

// 3. Interception des requêtes
self.addEventListener('fetch', (event) => {
    const url = event.request.url;

    // Ne JAMAIS mettre en cache Firestore, Google APIs ou les fichiers Excel (.xlsx)
    if (
        event.request.method !== 'GET' ||
        url.includes('googleapis.com') ||
        url.includes('gstatic.com') ||
        url.includes('firebase') ||
        url.includes('.xlsx')
    ) {
        return;
    }

    // Stratégie Network-First pour le code de l'application
    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response && response.status === 200 && response.type === 'basic') {
                    const responseClone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });
                }
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});
