const CACHE_NAME = 'examens-fsgf-v2';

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
    './admin/siad.js',

    // Dossier data (nom réel sur GitHub)
    './data/parametrage_examens.xlsx',
    './data/salles_amphis.xlsx'
];

// 1. Installation : mise en cache des fichiers
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS_TO_CACHE);
        })
    );
});

// 2. Activation : nettoyage des anciens caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            );
        })
    );
});

// 3. Interception des requêtes
self.addEventListener('fetch', (event) => {
    // Ignore les requêtes Firestore/Google APIs (gérées par le cache Firestore)
    if (event.request.method !== 'GET' || 
        event.request.url.includes('https://googleapis.com') || 
        event.request.url.includes('https://googleapis.com')) {
        return;
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response && response.status === 200) {
                    const responseClone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });
                }
                return response;
            })
            .catch(() => {
                return caches.match(event.request);
            })
    );
});
