# Journal des versions

Format : une section par version, la plus récente en haut. Voir `docs/versioning.md`.

## [0.5.0] — 2026-09-27

### Ajouté
- Écran **Registres** : fiche complète de chaque animal en onglets (fiche, santé,
  registres de santé, documents, saisie rapide), adresse `/records/:id`.
- Diagnostics et six registres de santé (vaccinations, vermifuges, dépistages, examens
  cliniques, mammites, boiteries) **ajoutables et modifiables** depuis l'interface.
- Écran **Animaux** : boutons « Ajouter un animal et son collier » et « Associer un
  collier » qui déplient leur formulaire ; liste recherchable par attribut, triable,
  en cartes, liste ou tableau.
- Animations au changement de langue et de thème ; bouton d'apparence en cycle
  (clair → sombre → automatique).
- Titres et messages des alertes traduits en français et en arabe.
- Stratégie de gestion des versions (`docs/versioning.md`).

### Modifié
- L'administrateur et le propriétaire peuvent saisir un diagnostic ; il reste
  « à confirmer par le vétérinaire » tant qu'un vétérinaire ne l'a pas validé.
  Une entrée validée par un vétérinaire n'est modifiable que par un vétérinaire.
- `/animals/:id` redirige vers le registre de l'animal.
- Le vétérinaire accède à l'écran Registres.

### Corrigé
- Le backend ne démarrait plus : `greenlet` manquant avec SQLAlchemy 2.1.
- La génération de PDF échouait dans Docker : bibliothèques Pango absentes de l'image.
- Les documents de plus de 1 Mo étaient refusés par nginx.
- Les documents déposés étaient perdus à chaque recréation du conteneur backend.
- Le rechargement à chaud de Vite ne voyait pas les modifications sous Windows.
- Le type-check (mypy) ne pouvait plus démarrer.

### Base de données
- Migration `20260927_0027` : auteur et validation vétérinaire des diagnostics.

### Sécurité
- Les sauvegardes de base (comptes et empreintes de mots de passe) ne sont plus suivies par Git.
