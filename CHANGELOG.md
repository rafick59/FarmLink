# Journal des versions

Format : une section par version, la plus récente en haut. Voir `docs/versioning.md`.

## [0.5.1] — 2026-09-27

### Ajouté
- Journal des modifications : qui a changé quoi, et quand.
- Calendrier d'activité par jour et par mois, avec les rappels prévus.
- Tâches de la ferme (propriétaire → gérant / employé, gérant → employé).
- Notifications : cloche, page « Tâches », réglages, interrupteurs de l'administrateur ;
  application installable et notifications du téléphone (locales et Web Push).
- Actes du vétérinaire avec photos et documents, saisis depuis le calendrier ;
  page « Actes ».
- Barre de recherche commune (sans accents, majuscules ni voyelles courtes arabes).
- Liste des utilisateurs : ferme et rôle de chaque compte.
- Téléphone facultatif à la création d'un compte ou d'un employé.

### Modifié
- L'écran Registres remplace l'écran Animaux : création d'un animal et de son collier,
  association d'un collier, déclaration de naissance et liste du troupeau au même endroit ;
  `/animals` redirige vers Registres.
- Administrateur : le mot de passe d'un compte se change dans le dialogue « Modifier ».
- « Donner une tâche » devient « Créer une tâche ».

### Sécurité
- L'infrastructure (colliers, passerelles) est cachée aux employés, dans l'interface et
  sur le serveur.
- `.gitignore` exclut toutes les variantes de `.env`, les certificats, les clés et les
  fichiers d'identifiants ; `.env.example` ne contient plus de mot de passe.

### Base de données
- Migrations `20260926_0027` à `20260927_0032` (journal, tâches, notifications,
  abonnements Web Push, documents des actes, fusion avec la migration du diagnostic).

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
