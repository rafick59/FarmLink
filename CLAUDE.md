# CLAUDE.md — Référence du projet FarmLink

> Référence permanente pour toutes les sessions. Réponds toujours en français.
> Voir aussi `AGENTS.md`, `backend/AGENTS.md`, `frontend/AGENTS.md` (règles existantes, toujours valides).

---

## 1. CONTEXTE PRODUIT

Système de suivi de bovins pour **une seule ferme** (prototype, pas de cloud) :
- **Colliers ESP32** : accéléromètre LSM6DS3 (gyroscope coupé) + podomètre, radio LoRa.
  Le collier classe lui-même le comportement et envoie un rapport toutes les 15 min,
  plus une alerte immédiate en cas d'anomalie.
- **Caméras IP** analysées par un Jetson (plus tard) : état de la vache, boiterie, zone.
- **Serveur** : aujourd'hui **le PC portable** (backend + frontend + DB + MQTT).
  Plus tard un **Raspberry Pi 5 (arm64)** : le code doit tourner sur les deux sans modification.
- **Utilisateurs** : éleveur et vétérinaire, souvent sur téléphone, dehors, en plein soleil,
  connectés au WiFi local de la ferme (pas forcément d'internet).

---

## 2. ARCHITECTURE LOGICIELLE CIBLE (prototype sur PC portable)

```
 COLLIERS ESP32 ──LoRa──▶ [pont USB : ESP32+RFM95W] ──série──▶ lora-bridge ─┐
 (ancien proto WiFi) ──HTTP JSON──▶ POST /api/ingestion/collar ─────────────┤
 collar-simulator (dev) ──────────────────────────────────────────MQTT─────┤
 JETSON (plus tard) ─────────────────────────────────────────────MQTT─────┤
                                                                           ▼
 ┌──────────────────────── PC PORTABLE (Docker Compose) ───────────────────────┐
 │  mosquitto (MQTT)  ──▶  ingestor (même code que le backend)                 │
 │                              │                                              │
 │                              ▼                                              │
 │  backend FastAPI ── services ── repositories ──▶ PostgreSQL + TimescaleDB   │
 │     ├ APScheduler : règles santé, colliers silencieux, agrégats, backup     │
 │     ├ event bus interne : nouvelle alerte → WebSocket + notifications       │
 │     └ /media : fichiers sur disque (chemin configurable)                    │
 │                                                                             │
 │  nginx (reverse proxy) :  /  → frontend (build statique)                    │
 │                           /api → backend    /ws → WebSocket                 │
 └─────────────────────────────────────────────────────────────────────────────┘
                     ▲  WiFi local (IP fixe du PC)
            Téléphones / navigateurs (éleveur, vétérinaire)
```

**Principes :**
1. **Une seule couche d'ingestion, plusieurs adaptateurs** (MQTT, HTTP legacy, série).
   Tous appellent le même `IngestionService`. Le reste du backend ignore la source.
2. **Monolithe modulaire** : pas de microservices. Les services séparés (mosquitto, ingestor,
   lora-bridge, simulator) le sont parce qu'ils sont des processus d'infrastructure.
3. **Portabilité PC → Pi** : Docker Compose, config via `.env`, images compatibles arm64,
   aucun chemin absolu en dur, serveur en écoute sur `0.0.0.0`.
4. **Offline-first** : rien ne dépend d'internet (pas de CDN, polices et libs embarquées).
5. **`farm_id` présent dans le schéma** même avec une seule ferme (futur multi-fermes).

### Services Docker Compose
| Service | Rôle | Profil |
|---|---|---|
| `db` | PostgreSQL + TimescaleDB, volume persistant | toujours |
| `mqtt` | Mosquitto | toujours |
| `backend` | API FastAPI + APScheduler | toujours |
| `ingestor` | abonné MQTT → IngestionService (même image que backend) | toujours |
| `frontend` / `nginx` | build statique + reverse proxy | toujours |
| `lora-bridge` | lit le port série USB, décode, publie sur MQTT | `lora` |
| `collar-simulator` | N colliers virtuels réalistes → MQTT | `dev` |

### Structure de dossiers cible
```
farmlink/
├── backend/
│   ├── app/
│   │   ├── main.py                 # création app, routers, scheduler, lifespan
│   │   ├── core/                   # config (pydantic-settings), sécurité JWT, logging, erreurs
│   │   ├── db/                     # session async, base, hypertables
│   │   ├── events.py               # bus d'événements interne (in-process)
│   │   ├── scheduler.py            # APScheduler
│   │   ├── ingestion/
│   │   │   ├── service.py          # IngestionService (point d'entrée unique)
│   │   │   ├── adapters/           # mqtt.py, http.py (legacy), serial.py
│   │   │   └── payload.py          # décodeur trame LoRa v1 (voir §3)
│   │   └── modules/
│   │       ├── auth/  farms/  animals/  collars/  cameras/
│   │       ├── telemetry/          # rapports collier + événements vision (Timescale)
│   │       ├── health/             # règles santé, moyennes 7 jours
│   │       ├── alerts/             # création, acquittement, WebSocket
│   │       ├── media/  notifications/
│   │       # chaque module : router.py, schemas.py, models.py, service.py, repository.py
│   ├── migrations/                 # Alembic
│   ├── tests/
│   └── pyproject.toml
├── frontend/                       # framework EXISTANT conservé
├── shared/lora-payload/            # SPEC.md + test-vectors.json (source de vérité)
├── tools/collar-simulator/  tools/lora-bridge/
├── infra/ (docker-compose.yml, nginx.conf, mosquitto.conf, .env.example)
└── docs/
```

### Modèle de données (minimum)
- `farms`, `users` (rôle : eleveur | veterinaire | admin)
- `animals` (numéro, nom, race, date de naissance, photo, statut)
- `collars` (collar_id u16, animal_id, batterie, last_seen_at, last_seq, config_seq, état)
- `collar_reports` — **hypertable** (time, collar_id, animal_id, lying, ruminating, eating,
  walking, standing, lie_bouts, steps, max_still, activity_peak, battery_mv, rssi, snr)
- `collar_events` — alertes immédiates brutes du collier
- `vision_events` — **hypertable** (plus tard, schéma prêt)
- `alerts` (animal_id, type, sévérité, statut : ouverte | acquittée | résolue, source, détails)
- `cameras` (position sur la carte, zone surveillée, lignes de franchissement en GeoJSON)
- `zones` (farm_id, nom, type : pâturage | étable | auge | abreuvoir | couloir | repos,
  polygone GeoJSON, couleur)
- `zone_events` — **hypertable** (time, animal_id, from_zone_id, to_zone_id, source :
  camera | manuel | simulateur | gps_legacy)
- `animals.current_zone_id` + `current_zone_since` (dernière zone connue, mise à jour à chaque événement)
- `gps_positions` — **hypertable legacy** (time, collar_id, lat, lon), uniquement si l'ancien
  prototype envoie du GPS (voir §2 bis)
- Agrégats continus TimescaleDB : totaux quotidiens par animal (rumination, repos, pas…)

### API (minimum)
- `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST/PATCH /api/animals`, `GET /api/animals/{id}`
- `GET /api/animals/{id}/summary?days=7` → valeurs du jour vs moyenne 7 jours, état
- `GET /api/animals/{id}/telemetry?from&to&bucket=15m|1h|1d`
- `GET/POST/PATCH /api/collars`, association collier ↔ animal
- `GET /api/alerts?status=`, `POST /api/alerts/{id}/ack`
- `GET /api/herd/overview` → une ligne par animal avec son état (alimente la vue troupeau)
- `POST /api/ingestion/collar` (legacy HTTP, pour l'ancien prototype WiFi)
- `WS /ws` → nouvelles alertes et mises à jour d'état en temps réel
- `GET /api/health` → santé du système (DB, MQTT, dernier message reçu)
- `GET/POST/PATCH/DELETE /api/zones` (GeoJSON)
- `GET /api/map/overview` → zones (GeoJSON) + nombre d'animaux et pire état par zone
  + liste des animaux par zone + caméras
- `GET /api/animals/{id}/zones?days=7` → historique des zones (temps passé par zone)
- `POST /api/animals/{id}/zone` → changement de zone manuel (prototype, avant le Jetson)

---

## 2 ter. SERVICES SÉPARÉS (décision du 27/09/2026)

- **Caméras** : elles vivent dans le projet séparé `farmlink-camera-service`
  (dossier `F:\farmlink-camera-service`, son propre dépôt), pas dans FarmLink.
  FarmLink ne crée pas de table caméras. **Un dossier par micro-service** dans ce dépôt :
  `camera-api/` (caméras, :8100), `reader/` (images pour l'IA sur NATS), `live/`
  (vidéo en direct WebRTC via MediaMTX, routée par nginx sous `/live/`), plus tard `processor/`.
- **FarmLink possède** : utilisateurs, connexion, fermes, rôles, **secteurs**
  (`sectors`, indépendants des zones de la carte ; gérés par le propriétaire).
- **Connexion unique** : FarmLink signe les jetons en **RS256** (`JWT_PRIVATE_KEY`) avec
  `platform_admin` et `farms: [{farm_id, role}]` ; les autres services n'ont que
  `JWT_PUBLIC_KEY`.
- **API interne** `/internal/*` (jeton `INTERNAL_SERVICE_TOKEN`), jamais exposée par nginx.
  Un secteur contenant des caméras (ou si le service caméras ne répond pas) n'est pas supprimé.
- **Bus** entre services : **NATS JetStream** (service `nats` du docker-compose, réseau
  `farmlink-net`). Mosquitto (MQTT) reste pour les colliers.

## 2 bis. CARTE LEAFLET — adaptation obligatoire (NE PAS SUPPRIMER)

Le projet contient déjà une carte Leaflet qui affiche la position des vaches / colliers.
**Le GPS a été retiré du collier** (autonomie de la pile). La position vient désormais des
**caméras** : détection du franchissement de lignes aux passages entre zones → chaque vache a
une **« dernière zone connue »**, pas des coordonnées précises.

La carte doit donc évoluer d'une carte de **points GPS** vers une carte de **zones** :
- **Fond de carte hors-ligne** : pas de tuiles OpenStreetMap en ligne (pas d'internet garanti).
  Au choix : image du plan / vue aérienne de la ferme en `ImageOverlay` (CRS.Simple ou calée
  sur des coordonnées), ou tuiles pré-téléchargées servies par nginx. Demander à l'utilisateur lequel.
  **Décision (30/09/2026)** : image de la ferme (plan / photo de drone verticale) envoyée par le
  propriétaire ou l'admin, ré-encodée en WebP, calée par 4 points (homographie), 5 versions
  gardées (`map_backgrounds`, `/api/v1/farms/{ferme}/map/…`, image `/api/v1/map/bg/{hash}.webp`).
  Les tuiles viendront plus tard comme nouveau type de `MapBackground` (`features/mapBackground`).
- **Zones** en polygones colorés par type, avec un badge : nombre de vaches + pire état
  présent (normal / à surveiller / alerte).
- **Vaches** : marqueurs regroupés à l'intérieur de leur zone (jamais présentés comme une
  position exacte). Couleur = état. Clic → mini-fiche + lien vers la fiche vache.
- Clic sur une zone → liste des vaches présentes, depuis quand.
- **Caméras** et **lignes de franchissement** affichées (calque activable).
- **Édition des zones** (rôle admin) : dessiner / modifier / supprimer les polygones
  (Leaflet-Geoman ou Leaflet.draw), enregistrement en GeoJSON via l'API.
- Mise à jour temps réel via WebSocket quand une vache change de zone.
- Filtres : par état, par zone ; recherche d'une vache → la carte centre sa zone.
- **Compatibilité legacy** : si l'ancien prototype envoie du GPS, garder un calque
  « positions GPS (prototype) » désactivable, alimenté par `gps_positions`. Le mode zones
  est le mode par défaut.
- Tant que le Jetson n'est pas en place, les changements de zone viennent du **simulateur**
  et du **changement manuel** dans la fiche vache.
- Règles santé futures liées aux zones (à préparer, pas à activer) : vache isolée seule dans
  une zone, pas passée à l'abreuvoir depuis X heures.

---

## 3. CONTRAT COLLIER — trame LoRa v1 (little-endian)

**Rapport** (msg_type = 1), toutes les 15 min, 16 octets :
| Octet | Champ | Détail |
|---|---|---|
| 0 | header | 4 bits version + 4 bits msg_type |
| 1–2 | collar_id | u16 |
| 3 | seq | u8, boucle à 255 |
| 4 | status | bits 0–3 config_seq, 4 pile faible, 5 erreur IMU, 6 reboot, 7 alerte envoyée |
| 5 | lying | fenêtres de 10 s (0–90) |
| 6 | ruminating | idem, 0xFF = non mesuré |
| 7 | eating | idem |
| 8 | walking | idem |
| 9 | standing | idem ; « autre » = 90 − somme |
| 10 | lie_bouts | u8 |
| 11–12 | steps | u16 |
| 13 | max_still | fenêtres |
| 14 | activity_peak | 0–255 |
| 15 | battery | (mV − 2000) / 10 |

**Alerte immédiate** (msg_type = 4), 8 octets :
header, collar_id (u16), seq, anomaly_code, value, state, battery.
Codes : 1 immobilité prolongée (value = minutes), 2 choc/chute (g×10), 3 agitation (0–255),
4 couchers répétés (nb), 5 collier retiré/mal positionné.

Horodatage = heure de réception côté serveur. Doublons détectés par (collar_id, seq).
Trames perdues = trous dans seq → indicateur de qualité radio par collier.

---

## 4. RÈGLES SANTÉ (backend/health)

- Toujours comparer chaque vache à **sa propre moyenne glissante sur 7 jours**.
- Règles à seuils explicables, **seuils configurables** (pas de ML côté backend) :
  - Rumination 24 h < 80 % de la moyenne → « à surveiller » ; < 60 % → « alerte »
  - Temps couché 24 h hors de la plage habituelle de l'animal → « à surveiller »
  - Pas / activité > +80 % de la moyenne → « chaleurs possibles »
  - Collier silencieux > 45 min (3 rapports manqués) → « hors ligne »
  - Batterie faible → alerte de maintenance
  - Alerte immédiate du collier → alerte directe, sévérité selon le code
- Pas d'alerte pendant les 7 premiers jours d'un animal (moyenne pas encore fiable) :
  afficher « calibration en cours ».
- Anti-doublon : une alerte ouverte du même type pour le même animal n'est pas recréée.

---

## 5. DESIGN UI

**Cible** : téléphone en plein soleil, utilisateur pressé, parfois avec des gants.
- Mobile-first, puis tablette/desktop. Texte ≥ 16 px, zones tactiles ≥ 44 px.
- Fort contraste (WCAG AA minimum). Mode clair par défaut, mode sombre supporté.
- **4 états, identiques partout**, toujours couleur + icône + libellé (jamais la couleur seule) :
  `normal` · `à surveiller` · `alerte` · `hors ligne / calibration`
- **Design system centralisé** : tokens (couleurs, typo, espacements, rayons, ombres)
  dans un seul fichier ; aucune couleur ou taille en dur dans les composants.
- Composants de base : Button, Card, Badge d'état, StatTile (valeur + écart vs moyenne),
  Sparkline 7 jours, Table/List responsive, Empty state, Skeleton de chargement,
  Toast, Dialog de confirmation, barre de navigation basse sur mobile.
- Chaque écran gère explicitement : chargement, vide, erreur, hors connexion.
- Interface en français ; textes centralisés (prêt pour l'arabe / RTL plus tard).
- Heures au fuseau Africa/Tunis, format 24 h, dates en jj/mm.

**Écrans, par priorité :**
1. **Troupeau** : grille de cartes vache (numéro, nom, état, rumination du jour vs moyenne,
   dernière activité), triées alertes d'abord, filtre par état, recherche.
2. **Fiche vache** : en-tête avec état, tuiles rumination / repos / activité / couchers
   (jour vs moyenne 7 j), graphiques 7 jours, historique des alertes, collier associé.
3. **Alertes** : liste par sévérité, acquittement en un geste, lien vers la fiche.
4. **Carte** : carte Leaflet des zones (voir §2 bis), plein écran sur mobile.
5. **Colliers** : batterie, dernier contact, qualité radio, association à une vache.
6. **Système** : état DB / MQTT / dernier message reçu.
7. **Connexion**.

---

## 6. RÈGLES DE TRAVAIL (obligatoires)

- **Conserver le framework frontend et les choix existants** qui fonctionnent. Si la stack
  réelle diffère de la cible (ex. backend non-FastAPI), **le signaler et demander** avant de migrer.
- **Ne supprimer aucune fonctionnalité existante** sans demander.
- Migrations Alembic réversibles ; ne jamais perdre de données existantes.
- Aucun secret en dur : tout dans `.env` (fournir `.env.example`).
- Petites modifications, une préoccupation à la fois. Pas de réécriture massive non demandée.
- Après chaque tâche : lancer lint, type-check, tests et build ; corriger avant de continuer.
- Un commit git par tâche terminée, message clair en français (`fix:`, `feat:`, `refactor:`, `style:`).
- En cas de doute : poser la question plutôt que de supposer.
- **Travail phase par phase** : à la fin de chaque phase, s'arrêter, résumer (fichiers modifiés,
  commandes lancées, résultats), lister ce qui reste et attendre le « OK » de l'utilisateur.
  Au début de chaque phase de modification : présenter le plan et attendre l'accord.
- Phases : 1 Audit → 2 Infra/portabilité → 3 Backend P0 → 4 Backend structure/données →
  5 Ingestion → 6 Santé/alertes → 7 Design system → 8 Écrans → 9 Vérification finale.
