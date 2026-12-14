# TRAQUE — cache-cache grandeur nature

Application web (PWA) de cache-cache géolocalisé en temps réel, à jouer entre amis sur téléphone.
100 % gratuite, sans pub, sans compte.

> En ligne sur https://traque.matheopoyot.fr — voir « Mettre en ligne sur le VPS » plus bas.

## Organisation du projet

```
apps/web         → le site (Vite + React), ce que les joueurs ouvrent sur leur téléphone
apps/server      → le serveur (Node + Fastify + Socket.IO), qui fait autorité sur les règles
packages/shared  → le « contrat » commun : types et schémas Zod des messages WebSocket
```

- Le **nom de l'application** et ses couleurs se changent dans `apps/web/src/config.ts`.
- Tous les **textes** sont dans `apps/web/src/i18n/fr.json`.
- Les **valeurs par défaut et limites des réglages** sont dans `packages/shared/src/settings.ts`.

## Lancer en local (sur ton ordinateur)

Prérequis : [Node.js 22](https://nodejs.org) et pnpm (`npm install -g pnpm`). Rien d'autre :
pas besoin d'installer PostgreSQL en local (le serveur utilise une base embarquée).

```bash
git clone https://github.com/MatheoPoyot/traque.git
cd traque
git checkout developpement
pnpm install      # installe les dépendances
pnpm dev          # lance le serveur (port 3100) et le site (port 5173)
```

Puis ouvre http://localhost:5173. Pour simuler plusieurs joueurs, ouvre plusieurs fenêtres
de navigation privée (chacune a son propre profil). Dans Chrome, l'outil « Capteurs »
(F12 → ⋮ → More tools → Sensors) permet de donner une fausse position GPS à chaque fenêtre.

### Tester avec de vrais téléphones (même Wi-Fi)

Le GPS d'un téléphone ne marche qu'en HTTPS. Lance plutôt :

```bash
pnpm dev:telephone
```

1. Le terminal affiche une adresse « Network », par exemple `https://192.168.1.20:5173`.
2. Ouvre-la sur chaque téléphone (ils doivent être sur le **même Wi-Fi** que l'ordinateur).
3. Le téléphone prévient que le certificat n'est « pas sûr » : c'est normal (certificat de
   test). Choisis « Paramètres avancés » puis « Continuer vers le site » (Android) ou
   « Afficher les détails » puis « Consulter ce site web » (iPhone).
4. Autorise la position quand c'est demandé.

Limites de ce mode : l'installation sur l'écran d'accueil et les notifications ne
marchent pas (il faut un vrai certificat, ce sera le cas une fois en ligne). Et le jeu
ne marche que tant que les téléphones captent le Wi-Fi de la maison.

Si le pare-feu de l'ordinateur demande d'autoriser Node.js sur le réseau, accepte
(réseau privé).

## Tests

```bash
pnpm test         # tests automatiques (règles du jeu + serveur)
pnpm typecheck    # vérification des types TypeScript
pnpm e2e          # partie simulée à 4 joueurs dans de vrais navigateurs (faux GPS)
```

Pour `pnpm e2e`, installe une fois le navigateur de test : `pnpm exec playwright install chromium`.
Les tests de bout en bout lancent leur propre serveur en **temps accéléré** (1 minute de jeu = 2 secondes).

### Tester une partie en accéléré à la main

```bash
DEV_MINUTE_MS=2000 pnpm dev   # 1 minute de jeu = 2 secondes (jamais en production !)
# Sous Windows (PowerShell) : $env:DEV_MINUTE_MS=2000; pnpm dev
```

### Notifications (Web Push)

Les notifications préviennent un joueur dont l'appli est fermée ou l'écran éteint
(ping, zone qui rétrécit, prise à confirmer…). Elles ne contiennent **jamais** de position.

- Elles ne marchent que sur la version « construite » (`pnpm build`) servie en HTTPS
  (ou sur `localhost`), pas avec `pnpm dev`.
- Sur iPhone, il faut iOS 16.4 ou plus récent **et** l'appli installée sur l'écran d'accueil.
- Le serveur a besoin d'une paire de clés « VAPID ». Pour la créer (une seule fois) :

  ```bash
  pnpm --filter @traque/server exec web-push generate-vapid-keys
  ```

  Puis mets-les dans les variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et
  `VAPID_SUBJECT` (ex. `mailto:toi@exemple.fr`). Sans elles, le serveur crée des clés
  temporaires (les abonnements sont alors perdus à chaque redémarrage).

### Base de données

- En local, **rien à installer** : le serveur utilise PGlite, un PostgreSQL embarqué,
  rangé dans `apps/server/.data/pglite` (supprime ce dossier pour repartir de zéro).
- En production, le serveur utilise le vrai PostgreSQL du VPS via la variable
  `DATABASE_URL` (ex. `postgres://traque:motdepasse@127.0.0.1:5432/traque`).
- Les tables sont créées et mises à jour **automatiquement** au démarrage.
- Si tu modifies `apps/server/src/db/schema.ts`, crée la migration :
  `pnpm --filter @traque/server db:generate`.
- Ce qui est enregistré : groupes d'amis, résultats et points (classement), trajets
  pour le replay (**effacés au bout de 7 jours**), abonnements aux notifications.
  L'identifiant du téléphone n'est jamais stocké, seulement une empreinte (hachage).

### Démo, tutoriel, classement, replay

- **Démo** : une partie contre des bots, seul, autour de ta position. Les bots sont
  joués par le serveur et respectent les mêmes règles (un bot chasseur ne connaît
  ta position que par les pings). Rien n'est compté au classement.
- **Classement** : par groupe d'amis (choisi à la création de la partie, gardé quand
  on rejoue), au total ou pour le mois en cours.
- **Replay** : les trajets de la manche sur la carte, réservé aux joueurs de la partie.

### Appli installable (PWA)

- Au premier lancement, un écran « Bienvenue » demande la position, explique comment
  installer l'appli (Android et iPhone) et propose d'activer les notifications.
  On peut le revoir depuis l'accueil : « Installer l'appli et autorisations ».
- Pendant la manche, l'écran reste allumé (sinon le téléphone coupe le GPS).
- Mode cachette 🌙 : écran presque noir, le jeu continue. Appui long pour en sortir ;
  l'appli en sort toute seule si un chasseur annonce une prise ou si on sort de la zone.
- Hors ligne, l'appli s'ouvre quand même (la partie, elle, a besoin du réseau).
- Pour changer l'icône : modifie `apps/web/public/icons/icon.svg`, puis lance
  `node apps/web/scripts/make-icons.mjs`.

## Mettre en ligne sur le VPS

Le VPS fait tourner Node et PostgreSQL directement (pas de Docker). Nginx sert le site
construit (`apps/web/dist`) et transmet `/api` et `/socket.io` au serveur Node.

| Quoi | Où |
|------|----|
| Code | `/var/www/traque` (clone de la branche `developpement`) |
| Réglages | `/var/www/traque/.env` (lisible seulement par toi) |
| Serveur Node | service systemd `traque`, sur `127.0.0.1:3050` |
| Base | PostgreSQL du VPS, base et utilisateur `traque` |
| Nginx | `/etc/nginx/sites-available/traque`, HTTPS par certbot |

### Mettre à jour (le cas habituel)

```bash
ssh vps
cd /var/www/traque
git pull
npx pnpm@10.28.0 install --frozen-lockfile
npx pnpm@10.28.0 build
sudo systemctl restart traque   # inutile si seul apps/web a changé
```

Les migrations de la base s'appliquent toutes seules au redémarrage.
Pour suivre les journaux du serveur : `journalctl -u traque -f`.

### Première installation (déjà faite, à refaire sur un nouveau serveur)

1. **DNS** : un enregistrement `A` (et `AAAA` si besoin) `traque` vers l'IP du VPS.
2. **Base** :
   ```bash
   sudo -u postgres psql -c "CREATE ROLE traque LOGIN PASSWORD 'un-mot-de-passe-long';" -c "CREATE DATABASE traque OWNER traque;"
   ```
3. **Code** :
   ```bash
   cd /var/www
   git clone -b developpement https://github.com/MatheoPoyot/traque.git
   cd traque
   npx pnpm@10.28.0 install --frozen-lockfile
   npx pnpm@10.28.0 build
   ```
4. **Réglages** : crée `/var/www/traque/.env` (puis `chmod 600 .env`). Les clés VAPID se
   créent avec `apps/server/node_modules/.bin/web-push generate-vapid-keys`.
   ```ini
   NODE_ENV=production
   HOST=127.0.0.1
   PORT=3050
   PUBLIC_URL=https://traque.matheopoyot.fr
   DATABASE_URL=postgres://traque:un-mot-de-passe-long@127.0.0.1:5432/traque
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...
   VAPID_SUBJECT=https://traque.matheopoyot.fr
   ```
5. **Service** : `/etc/systemd/system/traque.service`, puis
   `sudo systemctl daemon-reload && sudo systemctl enable --now traque`.
   ```ini
   [Unit]
   Description=Traque
   After=network.target postgresql.service
   Wants=postgresql.service

   [Service]
   User=matheo
   WorkingDirectory=/var/www/traque/apps/server
   EnvironmentFile=/var/www/traque/.env
   ExecStart=/usr/bin/node dist/index.js
   Restart=always
   RestartSec=3
   MemoryMax=400M
   NoNewPrivileges=true

   [Install]
   WantedBy=multi-user.target
   ```
6. **Nginx** : `/etc/nginx/sites-available/traque`, lien dans `sites-enabled`, puis
   `sudo nginx -t && sudo systemctl reload nginx`.
   ```nginx
   server {
     listen 80;
     server_name traque.matheopoyot.fr;
     root /var/www/traque/apps/web/dist;

     location /api/ {
       proxy_pass http://127.0.0.1:3050;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
     location /socket.io/ {
       proxy_pass http://127.0.0.1:3050;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_read_timeout 1h;
     }
     location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
     location = /manifest.webmanifest { default_type application/manifest+json; }
     location = /sw.js { add_header Cache-Control "no-cache"; }
     location / { try_files $uri /index.html; add_header Cache-Control "no-cache"; }
   }
   ```
7. **HTTPS** (une fois le DNS actif) : `sudo certbot --nginx -d traque.matheopoyot.fr`.

## Avancement

- [x] 1. Lobby, codes de partie, connexion WebSocket
- [x] 2. Carte, partage de position, visibilité côté serveur
- [x] 3. Minuteries : avance, pings, fin de manche
- [x] 4. Zone, hors zone, rétrécissement
- [x] 5. Prises, score, écran de fin
- [x] 6. Radio d'équipe, alertes, Web Push
- [x] 7. PWA : installation, mode cachette, wake lock
- [x] 8. Démo contre des bots, tutoriel, classement, replay
- [x] 9. Déploiement sur le VPS
