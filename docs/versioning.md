# Gestion des versions

## Numérotation

Versionnage sémantique `MAJEUR.MINEUR.CORRECTIF`, avec un tag Git `vX.Y.Z` par version publiée.

- **0.x.y** : prototype. Tout peut encore changer ; une version mineure peut casser la compatibilité.
- **MINEUR** (0.5.0 → 0.6.0) : nouvelles fonctionnalités, migrations de base.
- **CORRECTIF** (0.5.0 → 0.5.1) : corrections uniquement, sans nouvelle fonctionnalité ni migration destructive.
- **1.0.0** : première version installée pour un usage réel à la ferme.

Le numéro est le même partout : tag Git, `backend/pyproject.toml`, `frontend/package.json`
et `frontend/package-lock.json`. Chaque version est décrite dans `CHANGELOG.md`.

## Branches

| Branche | Rôle | Part de | Revient dans |
|---|---|---|---|
| `main` | Versions publiées uniquement, chacune taguée. Jamais de commit direct. | — | — |
| `develop` | Intégration : l'état courant du développement, toujours démarrable. | `main` | `main` (à la publication) |
| `feature/<sujet>` | Une fonctionnalité. | `develop` | `develop` |
| `fix/<sujet>` | Une correction non urgente. | `develop` | `develop` |
| `release/X.Y.0` | Stabilisation avant publication : corrections, version, changelog. | `develop` | `main` puis `develop` |
| `hotfix/X.Y.Z` | Correction urgente d'une version publiée. | `main` | `main` puis `develop` |

Noms en minuscules avec tirets : `feature/registre-vaccinations`, `fix/traduction-alertes`.

## Travail courant

```bash
git switch develop
git pull
git switch -c feature/mon-sujet
# … commits …
git push -u origin feature/mon-sujet
```

Puis une pull request vers `develop`. Avant de la fusionner, les vérifications de
`README.md` doivent passer : lint, types, tests et build du backend comme du frontend.

## Messages de commit

En français, préfixés selon la nature du changement (voir `CLAUDE.md`) :

- `feat:` nouvelle fonctionnalité
- `fix:` correction
- `refactor:` réorganisation sans changement de comportement
- `style:` apparence uniquement
- `docs:` documentation
- `chore:` outillage, dépendances, version

Un commit par préoccupation : le premier paragraphe dit *quoi*, le corps explique *pourquoi*.

## Publier une version

1. Depuis `develop` à jour : `git switch -c release/X.Y.0`.
2. Mettre le numéro à jour dans les trois fichiers ci-dessus et compléter `CHANGELOG.md`.
3. Lancer toutes les vérifications ; ne corriger que des défauts sur cette branche.
4. Fusionner dans `main` sans avance rapide, puis taguer :
   ```bash
   git switch main
   git merge --no-ff release/X.Y.0
   git tag -a vX.Y.0 -m "Version X.Y.0"
   git push origin main --tags
   ```
5. Refusionner dans `develop` (`git switch develop && git merge --no-ff release/X.Y.0`),
   puis supprimer la branche `release/X.Y.0`.

Une correction urgente suit le même chemin depuis `main` avec une branche `hotfix/X.Y.Z`.

## Ce qui ne doit jamais entrer dans Git

`.gitignore` exclut déjà ce qui suit ; vérifier `git status` avant chaque commit.

- **Secrets** : `.env` et toute variante (seul `.env.example` est suivi, avec des valeurs factices),
  clés (`*.pem`, `*.key`), jetons de synchronisation, mots de passe.
- **Données de la ferme** : sauvegardes de base (`backups/`, `*.dump`), documents déposés ou
  générés (`media/`). Une sauvegarde contient les comptes et leurs empreintes de mot de passe.
- **Fichiers générés** : `node_modules/`, environnements virtuels, caches `pip`/`npm`, `dist/`.

Si un secret est commité par erreur, le retirer du dépôt ne suffit pas : il reste dans
l'historique. Il faut d'abord **le changer** (nouveau mot de passe, nouvelle clé), puis
réécrire l'historique.

## Protection conseillée sur GitHub

Dans *Settings → Branches*, protéger `main` et `develop` : pull request obligatoire,
vérifications réussies avant fusion, pas de push forcé.
