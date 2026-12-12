# TRAQUE — cache-cache grandeur nature

Application web (PWA) de cache-cache géolocalisé en temps réel, à jouer entre amis sur téléphone.
100 % gratuite, sans pub, sans compte.

> 🚧 En cours de développement. Le guide de déploiement sur le VPS sera ajouté à l'étape 9.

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

Prérequis : [Node.js 22](https://nodejs.org) et pnpm (`npm install -g pnpm`).

```bash
pnpm install      # installe les dépendances
pnpm dev          # lance le serveur (port 3100) et le site (port 5173)
```

Puis ouvre http://localhost:5173. Pour simuler plusieurs joueurs, ouvre plusieurs fenêtres
de navigation privée (chacune a son propre profil).

Pour tester depuis ton téléphone sur le même Wi-Fi, utilise l'adresse « Network » affichée par
`pnpm dev`. ⚠️ La géolocalisation exige HTTPS sur téléphone : ce sera géré au déploiement.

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
```

## Avancement

- [x] 1. Lobby, codes de partie, connexion WebSocket
- [x] 2. Carte, partage de position, visibilité côté serveur
- [x] 3. Minuteries : avance, pings, fin de manche
- [ ] 4. Zone, hors zone, rétrécissement
- [ ] 5. Prises, score, écran de fin
- [ ] 6. Radio d'équipe, alertes, Web Push
- [ ] 7. PWA : installation, mode cachette, wake lock
- [ ] 8. Démo contre des bots, tutoriel, classement, replay
- [ ] 9. Déploiement sur le VPS
