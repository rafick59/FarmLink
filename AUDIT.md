# AUDIT — FarmLink (code actuellement nommé « FarmPulse »)

> Phase 1. Date : 25/09/2026. Commit audité : `4279394`.
> **Aucun code n'a été modifié.** Seuls ont été créés `CLAUDE.md`, `AUDIT.md`,
> `backend/.venv/` et `frontend/node_modules/` (tous deux ignorés par git).

---

## Résumé

Le projet est une base solide et propre sur la forme (FastAPI + services/repositories,
React + MUI + React Query, Alembic, lint et tests qui passent), mais il a été conçu pour un
**autre produit** : une plateforme **multi-fermes** avec synchronisation cloud,
**suivi GPS** des animaux et passerelles LoRa gérées comme des équipements, où la
télémétrie est **générique** (clé/valeur). Presque rien du contrat collier (§3), des
règles santé (§4) et de l'UI cible (§5) n'existe encore.

Points bloquants principaux :
1. **Le backend ne démarre plus sur une installation neuve** (dépendances non épinglées :
   SQLAlchemy 2.1 sans `greenlet`, et le plugin mypy a disparu).
2. **PostgreSQL, Redis et MQTT sont exposés sur toutes les interfaces du PC**, avec les mots de
   passe par défaut `change-me` et un MQTT anonyme. Sur le WiFi de la ferme, n'importe quel
   téléphone y a accès.
3. **Image `postgis/postgis` : amd64 uniquement**, donc bloquante sur le Pi 5. Pas de TimescaleDB.
4. **Carte dépendante d'internet** : tuiles Esri en ligne et recherche d'adresse SerpAPI (Google Maps).
5. **Le frontend n'utilise pas le WebSocket** : aucune mise à jour en temps réel.
6. **Interface entièrement en anglais**, pas de mode sombre, pas de navigation basse sur mobile,
   couleurs d'état qui ne respectent pas le contraste AA.

---

## 1. Stack réelle et écarts avec la cible

| Élément | Réel | Cible | Écart |
|---|---|---|---|
| Langage backend | Python 3.12 (Docker), `requires-python >=3.10` | Python | OK |
| Framework backend | FastAPI (non épinglé, installé : 0.141.1) | FastAPI | OK |
| ORM / migrations | SQLAlchemy 2.x async (installé : **2.1.0**), Alembic 1.20, GeoAlchemy2 0.20 | idem | Versions non épinglées ⚠️ |
| Base de données | **PostgreSQL 16 + PostGIS 3.4** (`postgis/postgis:16-3.4`) | PostgreSQL + **TimescaleDB** | Pas de Timescale ; PostGIS en plus (utile pour les zones) |
| Cache | **Redis 7**, quasiment inutilisé (`get_redis()` n'est jamais appelé) | absent | Service en trop |
| MQTT | Mosquitto 2 + `aiomqtt` **dans le processus API** | service `ingestor` séparé | Pas de processus d'ingestion dédié |
| Planificateur | aucun (seulement une boucle asyncio de synchro cloud) | APScheduler | Manquant |
| Auth | JWT HS256 (python-jose), pbkdf2_sha256 (passlib), access + refresh | JWT | OK (voir §4 sécurité) |
| Frontend | React 18.3, TypeScript 5.9, **Vite 5.4**, **MUI 6**, React Query 5, Zustand 5, react-hook-form + zod, Leaflet 1.9 / react-leaflet 4 | framework existant conservé | OK, conservé |
| Tests | pytest 9 (13 tests unitaires), Vitest 2.1 (5 tests) | — | Couverture très faible |
| Lint / types | ruff, mypy ; ESLint 9, `tsc -b` | — | OK |
| Gestionnaires de paquets | pip + `pyproject.toml` (**sans lockfile**) ; npm + `package-lock.json` | — | Backend non reproductible |
| Conteneurs | Docker Compose, 7 services (postgis, redis, mosquitto, backend, frontend, nginx) | voir §2 CLAUDE.md | Frontend en **serveur de dev Vite**, pas en build statique |
| Nom du produit | « FarmPulse » partout (code, DB `farmpulse`, localStorage `farmpulse-auth`, topics MQTT `farmpulse/…`) | FarmLink | À décider (question 1) |

**Écarts de conception majeurs par rapport à la cible :**
- **Multi-fermes et multi-sites** : rôles par ferme (`user_farms` avec 8 permissions booléennes),
  règle « une ferme par utilisateur », création de fermes avec contour dessiné, **outbox de
  synchronisation vers le cloud** (`sync_outbox`, `cloud_sync_events`, `DEPLOYMENT_ROLE=farm|cloud`).
  La cible est une **seule ferme, sans cloud**.
- **Rôles** : `SYSTEM_ADMIN`, `FARM_OWNER`, `FARM_MANAGER`, `VETERINARIAN`, `FARM_WORKER`,
  `READ_ONLY` au lieu de `eleveur | veterinaire | admin`.
- **Télémétrie générique** : table `sensor_measurements` de type clé/valeur (`measurement_type`,
  `numeric_value`) au lieu de `collar_reports` avec des colonnes typées.
- **Position par GPS** alors que le collier n'a plus de GPS.

---

## 2. Arborescence actuelle vs cible

```
actuel                                     cible
backend/app/api/routes/*.py (13)      →    backend/app/modules/<module>/router.py
backend/app/services/*.py (12)        →    modules/<module>/service.py
backend/app/repositories/*.py (10)    →    modules/<module>/repository.py
backend/app/models/*.py (11)          →    modules/<module>/models.py
backend/app/schemas/*.py (12)         →    modules/<module>/schemas.py
backend/app/database/                 →    backend/app/db/
backend/app/mqtt/                     →    backend/app/ingestion/adapters/mqtt.py
backend/app/websocket/                →    modules/alerts (+ app/events.py)
backend/alembic/                      →    backend/migrations/   (renommage optionnel)
infrastructure/{nginx,mosquitto,postgres}  →  infra/
docker-compose.yml, .env.example (racine)  →  infra/ (ou garder à la racine, voir question 7)
(absent)                              →    app/events.py, app/scheduler.py, app/ingestion/,
                                           shared/lora-payload/, tools/collar-simulator/,
                                           tools/lora-bridge/
```

**Code mort / inutilisé**
- `backend/app/core/cache.py` : `get_redis()` n'est jamais appelé ; les paramètres
  `IOT_MESSAGE_DEDUPLICATION_TTL_SECONDS` sont donc inutilisés.
- Paramètres de `config.py` inutilisés : `ESP32_OFFLINE_TIMEOUT_SECONDS`,
  `RASPBERRY_OFFLINE_TIMEOUT_SECONDS`, `LORA_NODE_OFFLINE_TIMEOUT_SECONDS`, `POOR_RSSI_THRESHOLD`,
  `POOR_SNR_THRESHOLD`, `ROUTE_SWITCH_ALERT_THRESHOLD`, `ROUTE_SWITCH_WINDOW_MINUTES`.
- `backend/app/models/infrastructure.py::InfrastructureDevice` + enum `DeviceType` : restes de la
  passerelle Raspberry supprimée par la migration 0008.
- `backend/app/mqtt/topics.py` : constantes jamais importées.
- Abonnement MQTT `gofarm/#` (ancien nom ?) dans `mqtt/client.py:30`.
- `frontend/src/api/endpoints.ts` : ne couvre que 4 URL ; toutes les autres sont écrites en dur
  dans les fichiers `*Api.ts`.
- `VITE_WS_BASE_URL` est défini mais **jamais lu** par le frontend.
- `frontend/src/api/operationsApi.ts` appelle `/operations/permissions` alors que l'onglet
  « Permissions » a été retiré (voir `xx.txt`).

**Doublons**
- Deux routes de listing des zones : `GET /farms/{id}/zones` et `GET /zones`.
- Deux listes de fermes : `GET /farms` et `GET /operations/farms`.
- `MapContainer` + `SatelliteMapLayers` + `FitBounds` + `PointCollector` + `DraftVertices`
  réécrits dans 4 composants de carte différents.
- `.env.example` (racine) et `frontend/.env.example` se recouvrent ; les valeurs sont **aussi**
  recopiées en dur dans `docker-compose.yml`.

**Fichiers mal placés ou à ne pas versionner**
- `backups/*.dump` (3 dumps PostgreSQL, 250 Ko) **versionnés dans git** : ils contiennent
  probablement les comptes et les empreintes de mots de passe.
- `utils/` : ~30 fichiers business (docx, pptx, xlsx, pdf, zip en double, STL/SCAD du boîtier)
  versionnés avec le code. Ils seraient mieux dans `docs/business/` et `hardware/`, ou hors du dépôt.
- `xx.txt` : notes de travail à la racine (demandes précédentes : noms de villes sur la carte,
  zones modifiables, position manuelle de la passerelle, couleurs de zone, âge à l'arrivée,
  auteur de la création, retrait de l'onglet permissions, thème). La plupart semblent faites
  (migrations 0009 et 0010).
- `backend/app/**/__pycache__` présent sur le disque (ignoré par git, pas de problème).

---

## 3. Installation et exécution : résultats

Commandes lancées (Windows 11, Python 3.12.2, Node 22.14, npm 11.2) :

| Commande | Résultat |
|---|---|
| `python -m venv .venv && pip install -e ".[dev]"` | ✅ installé (réseau requis hors sandbox) |
| `ruff check .` | ❌ **14 erreurs** (voir ci-dessous) |
| `mypy app` | ❌ **plantage** : `pyproject.toml:1: Error importing plugin "sqlalchemy.ext.mypy.plugin": No module named 'sqlalchemy.ext.mypy'` |
| `mypy app` sans le plugin | ✅ 0 erreur sur 84 fichiers |
| `pytest` | ✅ 13 tests OK (unitaires uniquement, aucun test d'API ni de DB) |
| `compileall app` | ✅ |
| `python -c "import app.main"` | ❌ **`ImportError: The SQLAlchemy asyncio module requires that the Python 'greenlet' library is installed`** : le backend **ne démarre pas** |
| `alembic heads` / `history` | ✅ chaîne linéaire de 14 migrations, une seule tête `20260804_0014` |
| `alembic upgrade head` (après démarrage de Docker Desktop) | ✅ les 14 migrations passent sur une base vide |
| Lancement de l'API + login admin + `/auth/me` | ✅ (après `pip install greenlet`) |
| **MQTT sous Windows sans `--reload`** | ❌ `NotImplementedError` dans `add_reader`/`add_writer` : `aiomqtt` exige une `SelectorEventLoop`, or uvicorn choisit `ProactorEventLoop` sous Windows sans `--reload`, donc l'ingestion MQTT est silencieusement désactivée. OK avec `--reload`, ou avec `uvicorn.run(..., loop="asyncio:SelectorEventLoop")`. Sans effet dans Docker (Linux) |
| `npm ci` | ✅ (réseau requis hors sandbox) ; **9 vulnérabilités** (1 critique, 3 hautes, 5 modérées : `react-router` open redirect, `nanoid`, `js-yaml`…) |
| `npm run lint` | ✅ 0 erreur |
| `npm run test` | ✅ 5 tests OK (+ avertissements React Router « future flags » v7) |
| `npm run build` | ✅ avec avertissement : bundle JS unique de **842 ko** (255 ko gzip) > 500 ko ; image de connexion PNG de **2,4 Mo** |

**Détail des erreurs ruff**
```
alembic/env.py:1:1                                         I001 imports non triés
alembic/versions/20260802_0001_phase1_foundation.py:8:1    I001
alembic/versions/20260802_0001_phase1_foundation.py:22     E501 ligne trop longue (106 > 100)
alembic/versions/20260802_0001_phase1_foundation.py:23     E501 (106)
alembic/versions/20260802_0001_phase1_foundation.py:110    E501 (104)
alembic/versions/20260802_0001_phase1_foundation.py:135    E501 (106)
alembic/versions/20260803_0006_require_zones_and_link_lora.py:85   E501 (104)
alembic/versions/20260803_0008_lora_as_gateway.py:8:1      I001
alembic/versions/20260803_0010_lora_gateways_are_farm_scoped.py:8:1  I001
alembic/versions/20260804_0013_farm_site_scope.py:8:1      I001
alembic/versions/20260804_0013_farm_site_scope.py:28,31    E501 (101)
app/services/farm_service.py:15:5                          F401 FARM_WORKER importé mais inutilisé
tests/unit/test_permissions.py:1:1                         I001
```

**Cause racine des deux échecs bloquants** : `pyproject.toml` utilise uniquement des `>=` et
n'a pas de lockfile. Une image Docker reconstruite aujourd'hui aurait le même problème.
Correctifs : `sqlalchemy[asyncio]` et un épinglage des versions (plus un lockfile), et retirer
le plugin mypy (obsolète en 2.1).

---

## 4. Backend

### 4.1 Endpoints (préfixe réel : `/api/v1`)

Légende : ✅ OK à la lecture · 🐞 bug · ⚠️ incomplet ou hors cible. Aucun endpoint n'a pu être
appelé en réel (pas de DB, voir §3).

| Méthode | Route | État | Remarques |
|---|---|---|---|
| GET | `/health` | ⚠️ | Renvoie un `ok` statique, sans vérifier la DB, le MQTT ni le dernier message |
| POST | `/auth/login` | ✅ | Pas de limitation de tentatives |
| POST | `/auth/refresh` | ✅ | |
| GET | `/auth/me` | ✅ | |
| GET/POST | `/users` | ✅ | admin |
| PATCH | `/users/{id}/password` | ✅ | |
| DELETE | `/users/{id}` | ✅ | |
| GET/POST | `/farms` | ✅ | Multi-fermes (hors cible) |
| GET | `/farms/geojson` | ✅ | |
| GET/PATCH | `/farms/{id}` | ✅ | |
| GET | `/farms/{id}/map` | ✅ | |
| PUT | `/farms/{id}/boundary` | ✅ | |
| GET/POST | `/farms/{id}/zones` | ✅ | Doublon de `/zones` |
| GET/PUT | `/farms/{id}/members` | ✅ | |
| POST | `/farms/{id}/employees` | ✅ | |
| PATCH/DELETE | `/farms/{id}/members/{user_id}` (+ `/password`) | ✅ | |
| GET | `/zones`, `/zones/{id}` | ✅ | |
| PATCH/DELETE | `/zones/{id}` | ✅ | Pas de POST sur `/zones` (création uniquement via `/farms/{id}/zones`) |
| GET/POST | `/animals` | ✅ | |
| GET/PATCH | `/animals/{id}` | ✅ | |
| GET | `/animals/by-device/{esp32_identifier}` | ✅ | |
| GET | `/animals/{id}/current-location` | ⚠️ | GPS, obsolète |
| GET | `/animals/{id}/location-history` | ⚠️ | GPS, obsolète |
| GET | `/animals/{id}/network-route-history` | ✅ | |
| GET | `/animals/{id}/measurements` | ⚠️ | Mesures génériques ; pas de bucket ni de from/to |
| GET/POST | `/esp32-devices` | ✅ | identifiant texte, pas de `collar_id` u16 |
| GET/PATCH | `/esp32-devices/{id}` | ✅ | |
| POST | `/esp32-devices/{id}/assign-animal`, `/unassign-animal` | ✅ | |
| GET | `/esp32-devices/{id}/route-history`, `/receptions` | ✅ | |
| GET/POST | `/lora-nodes`, GET/PATCH `/lora-nodes/{id}` | ✅ | |
| POST | `/weights`, `/health`, `/reproduction`, `/milk` | ⚠️ | Montés **à la racine** : `POST /health` (dossier santé) contre `GET /health` (healthcheck), ambigu |
| GET | `/alerts` | ⚠️ | Pas de filtre `?status=` |
| PATCH | `/alerts/{id}` | ⚠️ | Statuts `ACTIVE/READ/IN_PROGRESS/RESOLVED/DISMISSED` ; pas de `POST /ack` |
| POST | `/iot/messages` | 🐞/⚠️ | Ingestion HTTP **réservée au JWT admin** : un ESP32 ne peut pas s'en servir |
| GET | `/maps/search` | ⚠️ | SerpAPI / Google Maps : **nécessite internet et une clé payante** |
| GET | `/operations/dashboard`, `/farms`, `/infrastructure`, `/permissions` | ✅ | |
| GET/PUT | `/site` | ✅ | |
| GET | `/sync/status` | ✅ | Synchro cloud (hors cible) |
| POST | `/sync/events` | ✅ | Actif seulement si `DEPLOYMENT_ROLE=cloud` + jeton |
| WS | `/ws/v1/events?token=` | 🐞 | Voir ci-dessous |

**Bugs relevés à la lecture**
- `websocket/manager.py` : `broadcast_farm` n'isole pas les erreurs. Un client déconnecté
  « salement » lève une exception dans `send_json`. Comme c'est appelé **après** le `commit` de
  l'ingestion, la requête HTTP renvoie 500 alors que les données sont enregistrées, et la
  diffusion aux autres clients s'arrête. `websocket/routes.py` ne retire la connexion que sur
  `WebSocketDisconnect`.
- `mqtt/client.py` : **pas de reconnexion**. Si Mosquitto n'est pas prêt au démarrage (ce qui est
  courant, car `depends_on: service_started`), l'ingestion MQTT reste désactivée jusqu'au
  redémarrage du backend, avec un simple warning. Même chose si le broker redémarre.
- `mqtt/client.py` : toute la consommation MQTT tourne dans le processus API, donc un traitement
  lent ralentit l'API.
- `telemetry_service.ingest` : `farm_id` doit être fourni par le collier. Le collier ne connaît
  pas l'UUID de la ferme (le contrat §3 ne le prévoit pas).
- `_record_location` : alerte `FARM_BOUNDARY_EXIT` recréée **à chaque message** hors contour
  (aucun anti-doublon). Même chose pour `RESTRICTED_ZONE_ENTRY`.
- `ZoneEvent` : `latitude`, `longitude` et `source_lora_gateway_id` sont **NOT NULL**, donc
  impossible d'enregistrer un changement de zone venant d'une caméra, manuel ou du simulateur.
- `User.last_login_at` est déclaré sans `DateTime(timezone=True)` (naïf), contrairement au reste.
- Horodatage : `measured_at = data.timestamp` vient de l'appareil ; la cible impose l'heure de
  réception serveur.

### 4.2 Modèles et migrations
- Tables : `farms`, `user_farms`, `users`, `roles`, `user_roles`, `audit_logs`, `farm_zones`,
  `lora_gateways`, `infrastructure_devices`, `animals`, `esp32_devices`, `gateway_receptions`,
  `processed_iot_messages`, `device_route_history`, `current_animal_locations`,
  `animal_location_history`, `zone_events`, `sensor_measurements`, `animal_weights`,
  `health_records`, `reproduction_events`, `milk_productions`, `alerts`, `farm_sites`,
  `sync_outbox`, `cloud_sync_events`.
- Migrations : 14, chaîne linéaire. **Non réversibles** : `0008` et `0010` lèvent
  `RuntimeError` au downgrade ; `0003` et `0007` ont un `downgrade` vide (`pass`). Il y a aussi des
  triggers PL/pgSQL de topologie (zones contenues dans la ferme, etc.).
- `farm_id` est présent partout ✅.
- `animals.age_months` et `created_by` sont présents (migration 0009) ✅ ; `current_zone_id`
  est présent, **`current_zone_since` manque**.

### 4.3 Validation, erreurs, auth
- Validation Pydantic correcte (Literal, bornes lat/lon, normalisation des identifiants).
- Les erreurs métier sont traduites en HTTP **dans chaque route** avec des `try/except`
  répétés, au lieu de gestionnaires d'exceptions globaux.
- Permissions fines par ferme (8 capacités) avec tests unitaires ✅.
- Aucune limitation de tentatives de connexion. Jeton stocké en `localStorage` (acceptable en
  réseau local).

### 4.4 Secrets en dur
| Emplacement | Valeur |
|---|---|
| `backend/app/core/config.py` | `SECRET_KEY="change-me"`, `MQTT_PASSWORD="change-me"`, `DATABASE_URL` avec `change-me`, `DEVELOPMENT_ADMIN_PASSWORD="FarmPulse123!"` en valeurs par défaut |
| `docker-compose.yml` | mêmes valeurs par défaut via `${VAR:-change-me}` ; `CORS_ORIGINS` et `APP_ENV=development` / `DEBUG=true` **forcés** |
| `README.md` | identifiants admin en clair |
| `infrastructure/mosquitto/config/mosquitto.conf` | `allow_anonymous true` (le mot de passe MQTT ne sert à rien) |
| `backups/*.dump` | dumps de base versionnés |

Aucun garde-fou ne refuse de démarrer avec `SECRET_KEY=change-me` hors développement.

### 4.5 Manques par rapport à §2 à §4 de CLAUDE.md
- **Absent** : `collars` (u16, `last_seq`, `config_seq`), `collar_reports`, `collar_events`,
  `vision_events`, `cameras`, `gps_positions`, hypertables et agrégats continus Timescale,
  `current_zone_since`, décodeur de trame LoRa v1, `IngestionService` unique,
  adaptateurs série et HTTP legacy, dédoublonnage `(collar_id, seq)`, détection des trous de
  `seq`, APScheduler, bus d'événements interne, module santé (moyennes 7 j, calibration,
  seuils configurables), `herd/overview`, `animals/{id}/summary`, `telemetry?bucket=`,
  `alerts/{id}/ack`, `map/overview`, `animals/{id}/zones`, `POST animals/{id}/zone`,
  `/media`, sauvegarde automatique, simulateur, pont LoRa.
- **Présent mais à adapter** : zones (PostGIS, types en anglais différents de la cible :
  `PASTURE, BARN, GRAZING_AREA, MILKING_AREA, FEEDING_AREA, QUARANTINE, VETERINARY_AREA,
  RESTRICTED, OTHER`, **pas de couleur stockée**), alertes (statuts), rôles, health endpoint.

---

## 5. Arrivée des données collier aujourd'hui

- **Aucun décodage binaire LoRa.** Le backend attend du **JSON déjà décodé** :
  ```json
  { "message_id": "…", "farm_id": "<uuid>", "lora_node_id": "gw-01", "device_id": "ESP32-…",
    "timestamp": "…", "message_type": "telemetry|location|status",
    "radio": {"rssi": -90, "snr": 7}, "measurements": {"activity": 42, "rumination": 30},
    "location": {"latitude": 36.8, "longitude": 10.1}, "battery": 87 }
  ```
- **Via MQTT** : topics `farmpulse/{farm_id}/gateways/{lora_id}/devices/{device_id}/{type}`
  (les segments complètent le JSON) et `gofarm/#`. La passerelle LoRa est censée publier
  elle-même en MQTT JSON (`communication_protocol: "MQTT"`).
- **Via HTTP** : `POST /api/v1/iot/messages`, même JSON, **JWT admin obligatoire**.
- **Série** : rien.
- Dédoublonnage par `(message_id, esp32_device_id)` en base, avec choix de la « meilleure »
  réception multi-passerelles (SNR puis RSSI). C'est bien pensé pour plusieurs passerelles, mais
  ça ne correspond pas au `(collar_id, seq)` de la cible.
- La batterie est en `%` (0–100), alors que la trame v1 donne des `mV`.

---

## 5 bis. Carte Leaflet existante

| Fichier | Rôle | Utilisé dans |
|---|---|---|
| `components/map/SatelliteMapLayers.tsx` | 2 `TileLayer` **Esri World Imagery + Boundaries/Places en ligne** (`server.arcgisonline.com`), `errorTileUrl` → `/offline-map-tile.svg` | toutes les cartes |
| `components/map/FarmBoundariesMap.tsx` | Contours de toutes les fermes (GeoJSON) + infobulle | `OperationsSectionPage` (Fermes) |
| `components/map/FarmBoundaryEditor.tsx` (+ `.css`) | **Éditeur maison** : clic pour ajouter des sommets, sommets déplaçables, poignées « + » au milieu des arêtes, zones multiples, position des passerelles LoRa | `FarmCreatePage` |
| `components/map/FarmZoneMap.tsx` | Contour de la ferme + zones + passerelles, dessin d'une nouvelle zone | `FarmDetailPage` |
| `components/map/AnimalTrackingMap.tsx` | **Point GPS courant + tracé de l'historique** | `AnimalDetailPage` |
| `components/map/polygonValidation.ts` (+ test) | Validation de polygone (auto-intersection…) | éditeurs |
| `theme/mapStyles.ts` | Palette de 6 couleurs de zone **par index**, pas par type | cartes |

- **Source des positions** : GPS uniquement (champ `location` des messages IoT), qui alimente
  `current_animal_locations` et `animal_location_history`. La zone est calculée côté serveur par
  PostGIS (point dans le polygone). Aucune position en dur, sauf les **contours de démo** du seed
  (`development_seed.py`) et les centres par défaut `[36.79, 10.16]` (région de Tunis) codés en
  dur dans 3 composants.
- **Fond de carte** : **en ligne** (Esri). Hors connexion, chaque tuile est remplacée par une
  tuile SVG neutre, donc la carte est vide. La recherche d'adresse passe par **SerpAPI**
  (internet et clé nécessaires).
- **Fonctionnalités présentes** : contours de ferme, zones colorées, édition de sommets,
  passerelles LoRa positionnées, suppression et modification des zones (API), tracé GPS d'un animal.
- **Bugs / limites** :
  - Aucune carte « troupeau » : on ne voit **jamais toutes les vaches** sur une carte.
  - Pas de temps réel (WebSocket non consommé).
  - Couleurs en dur dans les composants (`AnimalTrackingMap` 2, `FarmBoundariesMap` 1,
    `FarmBoundaryEditor` 1, `.css` 12).
  - Hauteurs fixes (360 à 470 px), pas de plein écran mobile.
  - L'édition se fait par clics sur de petits marqueurs de 18 px, **impossible avec des gants**.
- **Écart avec §2 bis** : il manque tout le mode « zones » : badges nombre et pire état, vaches
  regroupées dans leur zone, clic zone → liste, caméras et lignes de franchissement, filtres et
  recherche, temps réel, fond hors ligne, calque GPS legacy désactivable. L'éditeur maison peut
  être **conservé** (il marche et il est testé) ou remplacé par Leaflet-Geoman (question 3).

---

## 6. Portabilité vers le Raspberry Pi 5 (arm64)

| Élément | Statut |
|---|---|
| `postgis/postgis:16-3.4` | ❌ **aucune image arm64 officielle**, bloquant. À remplacer par `timescale/timescaledb-ha:pg16` (multi-arch, inclut PostGIS **et** TimescaleDB) |
| `redis:7-alpine`, `eclipse-mosquitto:2`, `nginx:1.27-alpine`, `python:3.12-slim`, `node:22-alpine` | ✅ multi-arch |
| Dépendances Python natives (`asyncpg`, `psycopg[binary]`, `cryptography`, `greenlet`) | ✅ wheels aarch64 disponibles |
| Frontend servi par `vite dev` dans le conteneur | ⚠️ lourd pour un Pi (RAM/CPU) ; il faut un build statique servi par nginx |
| `pip install ".[dev]"` dans l'image de prod | ⚠️ outils de dev inutiles dans l'image |
| Code source monté en volume (`./backend/app:/app/app`) | ⚠️ mode dev, à séparer en `docker-compose.override.yml` |
| Chemins absolus en dur | ✅ aucun trouvé |
| Écoute `0.0.0.0` | ✅ uvicorn et vite |
| Ports DB/Redis/MQTT publiés sur l'hôte | ⚠️ sécurité (voir P0) |
| Pas de `restart: unless-stopped` | ⚠️ ne redémarre pas après une coupure de courant |
| Pas de volume pour les données Mosquitto (`persistence true` sans volume) | ⚠️ |
| Internet requis (tuiles Esri, SerpAPI, `npm install` au build) | ⚠️ le build doit se faire avec réseau, puis tout doit tourner hors ligne |
| **Port série USB dans Docker sur Windows** | ⚠️ Docker Desktop (WSL2) **ne voit pas les ports COM** sans `usbipd-win`. Pour le prototype PC, `lora-bridge` devra probablement tourner **hors Docker** sous Windows. Sur le Pi (Linux), `devices: /dev/ttyUSB0` fonctionne directement |

---

## 7. Frontend

### 7.1 Écrans

| Route | Écran | État | Appels API | Remarques |
|---|---|---|---|---|
| `/login` | `LoginPage` | ✅ | `POST /auth/login`, `GET /auth/me` | Image de fond PNG de 2,4 Mo |
| `/dashboard` | `DashboardPage` | ✅ | `/operations/dashboard`, `/sync/status`, `/site`, `/operations/farms` | Indicateurs orientés multi-fermes et synchro cloud |
| `/farms` | `OperationsSectionPage` (farms) | ✅ | `/operations/farms` | Carte des contours |
| `/farms/new` | `FarmCreatePage` | ✅ | `POST /farms`, `/maps/search` | Éditeur de contour, zones et passerelles |
| `/farms/:id` | `FarmDetailPage` | ✅ | `/farms/{id}`, `/members`, `/zones`, PATCH/DELETE `/zones` | Édition de zones |
| `/animals` | `AnimalsPage` | ✅ | `/animals`, `/operations/farms`, `/farms/{id}` | Liste + formulaire animal et ESP32 ; **pas de grille d'état** |
| `/animals/:id` | `AnimalDetailPage` | ⚠️ | 6 requêtes (animal, position GPS, historique, routes, mesures, réceptions) | Axé GPS et radio ; pas de tuiles jour vs moyenne, pas de graphique |
| `/records` | `RecordsPage` | ✅ | `/animals`, POST `/weights`, `/milk`, `/health`, `/reproduction` | Saisie manuelle |
| `/infrastructure` | `OperationsSectionPage` (infra) | ✅ | `/operations/infrastructure`, `/lora-nodes` | Passerelles LoRa |
| `/users` | `UserManagementPage` (649 lignes) | ✅ | `/users`, `/farms/{id}/members`… | Écran le plus gros |
| `/alerts` | `AlertsPage` | ⚠️ | `/alerts`, PATCH `/alerts/{id}` | **Aucun état de chargement** ; pas de tri par sévérité ; pas de lien vers la fiche ; pas de temps réel |

Écrans cibles **absents** : Troupeau (grille d'état), Carte des zones, Colliers (batterie,
qualité radio), Système.

### 7.2 Bugs et données en dur
- WebSocket jamais ouvert, donc aucune mise à jour en temps réel.
- Dates avec `toLocaleString()`, qui dépend de la langue du navigateur, sans fuseau `Africa/Tunis`
  forcé ni format jj/mm 24 h.
- Contrôles de rôle recopiés dans chaque page (`["SYSTEM_ADMIN","FARM_OWNER",…].includes`) ;
  `AlertsPage` n'autorise pas le vétérinaire à traiter une alerte.
- Centres de carte par défaut `[36.79, 10.16]` en dur, alors que `VITE_MAP_DEFAULT_*` existe.
- `apiBaseUrl` a pour repli `http://localhost:8000/api/v1` : si la variable manque au build,
  **un téléphone du réseau appellerait son propre localhost**.
- Aucune gestion « hors connexion » (pas de détection `navigator.onLine`, pas de message).
- Mutations sans retour visuel (pas de toast de succès ou d'erreur) dans `AlertsPage`.

### 7.3 Design par rapport à §5
| Critère | État |
|---|---|
| Langue | ❌ **tout en anglais**, textes en dur dans le JSX (pas de fichier i18n) |
| Mobile-first | ⚠️ tiroir latéral sur mobile, **pas de barre de navigation basse** ; grilles MUI responsives |
| Texte ≥ 16 px | ⚠️ nombreux `variant="body2"`/`caption` (14 et 12 px) pour des informations utiles |
| Zones tactiles ≥ 44 px | ❌ `Button` 40 px, `size="small"` **34 px**, `IconButton` 40 px, sommets de carte 18 px |
| Contraste AA | ❌ `success #22C55E` ≈ 2,3:1 et `warning #F59E0B` ≈ 2,1:1 sur blanc (texte des Chips) |
| 4 états unifiés (couleur + icône + libellé) | ❌ inexistant ; Chips couleur + texte brut (`ACTIVE`, `CRITICAL`) |
| Design system centralisé | ⚠️ `theme/theme.ts` existe (bonne base, MUI) mais les couleurs de carte sont dans `mapStyles.ts` et dans les composants, sans tokens d'espacement ni d'ombre dédiés |
| Mode sombre | ❌ |
| Composants de base (StatTile, Sparkline, EmptyState, Skeleton, Toast, ConfirmDialog, BottomNav) | ❌ aucun ; `Stat` local dans `AnimalDetailPage` |
| États chargement / vide / erreur / hors connexion | ⚠️ partiels (spinner pleine page ou rien) ; pas de squelettes |
| Styles en dur | Peu dans les pages (MUI `sx` avec les tokens du thème ✅), concentrés dans les cartes |
| Code | Beaucoup de JSX sur **une seule ligne très longue**, difficile à maintenir |
| Polices | ✅ pas de CDN (Inter demandée mais **non embarquée** : repli sur la police système) |

---

## 8. Plan priorisé

### P0 — bloquant / sécurité
| # | Tâche | Fichiers | Effort |
|---|---|---|---|
| P0-1 | Réparer le démarrage : `sqlalchemy[asyncio]`, épingler les versions (bornes hautes) + lockfile, retirer le plugin mypy obsolète | `backend/pyproject.toml` (+ `requirements.lock`) | S |
| P0-2 | Ne plus publier 5432/6379/1883 sur toutes les interfaces (réseau Docker interne ; 1883 seulement si besoin, avec authentification) | `docker-compose.yml`, `mosquitto.conf` (+ `passwd`) | S |
| P0-3 | Mosquitto : `allow_anonymous false` + fichier de mots de passe généré depuis `.env` | `infrastructure/mosquitto/` | S |
| P0-4 | Refuser de démarrer avec `SECRET_KEY` ou mots de passe par défaut hors `development` ; retirer les valeurs forcées `APP_ENV`/`DEBUG`/`CORS` de compose | `core/config.py`, `docker-compose.yml` | S |
| P0-5 | Sortir `backups/*.dump` de git (`.gitignore`) ; l'historique garde une copie, voir question 8 | `.gitignore`, `backups/` | S |
| P0-6 | WebSocket : envoi robuste (isoler les erreurs, retirer les clients morts, diffuser hors transaction) | `websocket/manager.py`, `routes.py` | S |
| P0-7 | MQTT : boucle de reconnexion avec backoff | `mqtt/client.py` (puis `ingestion/adapters/mqtt.py`) | S |
| P0-8 | Image DB multi-arch avec PostGIS + TimescaleDB (`timescale/timescaledb-ha:pg16`) ; migration Alembic `CREATE EXTENSION timescaledb` | compose, `alembic/versions/` | M |
| P0-9 | `npm audit fix` (sans `--force`) : react-router, nanoid, js-yaml | `package-lock.json` | S |

### P1 — fonctionnel
| # | Tâche | Fichiers | Effort |
|---|---|---|---|
| P1-1 | Infra (phase 2) : services `db`, `mqtt`, `backend`, `ingestor`, `nginx` avec build statique, profils `lora`/`dev`, `restart`, volumes, une seule commande, README | `infra/`, Dockerfiles | M |
| P1-2 | Réorganiser en `app/modules/*` sans changer les routes utilisées par le frontend | `backend/app/**` | L |
| P1-3 | Schéma cible : `collars`, `collar_reports` (hypertable), `collar_events`, `cameras`, `vision_events`, `gps_positions`, `zone_events` v2 (source, from/to, colonnes GPS nullables), `animals.current_zone_since`, `zones.color` + types FR, agrégats continus quotidiens | `models/`, migrations | L |
| P1-4 | `shared/lora-payload/SPEC.md` + `test-vectors.json` + décodeur Python testé | `shared/`, `app/ingestion/payload.py` | M |
| P1-5 | `IngestionService` unique + adaptateurs MQTT, HTTP legacy (auth par jeton d'appareil, pas JWT admin) et série ; dédoublonnage `(collar_id, seq)` ; trous de `seq` | `app/ingestion/` | L |
| P1-6 | Processus `ingestor` séparé (même image) | compose, `app/ingestion/__main__.py` | S |
| P1-7 | `collar-simulator` (jour/nuit, malade, chaleurs, décrochage, zones) et `lora-bridge` | `tools/` | M |
| P1-8 | Module santé + APScheduler + bus d'événements + anti-doublon + calibration 7 j | `modules/health`, `scheduler.py`, `events.py` | L |
| P1-9 | Nouveaux endpoints : `herd/overview`, `animals/{id}/summary`, `/telemetry?bucket`, `/zones` POST, `map/overview`, `animals/{id}/zones`, `POST animals/{id}/zone`, `alerts?status`, `alerts/{id}/ack`, `/health` réel | modules | M |
| P1-10 | Carte hors ligne (image du plan ou tuiles locales) et retrait de la dépendance SerpAPI (ou désactivation si hors ligne) | `SatelliteMapLayers.tsx`, `FarmCreatePage` | M |
| P1-11 | Client WebSocket frontend (reconnexion, invalidation React Query) | `src/api/ws.ts` | S |

### P2 — design / ergonomie
| # | Tâche | Fichiers | Effort |
|---|---|---|---|
| P2-1 | Tokens et thème clair/sombre, 4 états (couleur + icône + libellé), contraste AA, cibles ≥ 44 px, texte ≥ 16 px | `theme/` | M |
| P2-2 | Composants de base (StatusBadge, StatTile, Sparkline, EmptyState, Skeleton, Toast, ConfirmDialog, BottomNav) + page démo | `src/components/ui/` | M |
| P2-3 | Textes en français centralisés (`src/i18n/fr.ts`, prêt pour le RTL) ; dates Africa/Tunis jj/mm 24 h | `src/i18n/`, `src/utils/format.ts` | M |
| P2-4 | Écrans Troupeau, Fiche vache, Alertes, Carte des zones, Colliers, Système, Connexion | `pages/` | L |
| P2-5 | Couleurs des cartes → tokens ; hauteur plein écran mobile | `components/map/`, `mapStyles.ts` | S |
| P2-6 | Image de connexion compressée (WebP, < 300 ko) ; embarquer la police Inter | `assets/` | S |

### P3 — qualité
| # | Tâche | Fichiers | Effort |
|---|---|---|---|
| P3-1 | Corriger les 14 erreurs ruff | migrations, `farm_service.py`, tests | S |
| P3-2 | Gestionnaires d'exceptions globaux au lieu des `try/except` recopiés dans les routes | `core/exceptions.py`, `main.py`, routes | M |
| P3-3 | Tests d'API et de DB (pytest + Postgres de test) ; e2e simulateur → API | `backend/tests/` | M |
| P3-4 | Découpage du bundle (lazy routes, Leaflet à part) | `App.tsx`, `vite.config.ts` | S |
| P3-5 | Nettoyage du code mort (Redis, `InfrastructureDevice`, `topics.py`, réglages inutilisés, `gofarm/#`) **après accord** | divers | S |
| P3-6 | Reformater le JSX sur une ligne (Prettier) | `src/**` | S |
| P3-7 | Centraliser les contrôles de rôle frontend (`usePermissions`) | `src/store/`, pages | S |
| P3-8 | Rendre réversibles les futures migrations ; documenter les 4 anciennes irréversibles | `alembic/` | S |
| P3-9 | Ranger `utils/`, `xx.txt` | racine | S |

---

## 9. Questions

1. **Nom** : faut-il renommer « FarmPulse » en « FarmLink » partout (UI, README, nom de DB,
   clé localStorage, topics MQTT) ? Renommer la DB ou les topics a des conséquences sur les données
   existantes. Je propose de renommer **l'interface et la doc**, et de garder les identifiants techniques.
2. **Multi-fermes et synchro cloud** : la cible est une ferme unique sans cloud. Faut-il
   **conserver** la gestion multi-fermes, les rôles par ferme et l'outbox cloud (en les laissant
   inactifs), ou les retirer ? (Règle : ne rien supprimer sans ton accord.)
3. **Carte hors ligne** : **image du plan / vue aérienne** en `ImageOverlay` (calée sur des
   coordonnées GPS pour garder les contours PostGIS existants), ou **tuiles pré-téléchargées**
   servies par nginx ? Et pour l'édition : garder **l'éditeur maison** existant ou passer à
   **Leaflet-Geoman** ?
4. **Rôles** : faire correspondre les rôles existants aux 3 rôles cibles
   (`SYSTEM_ADMIN→admin`, `FARM_OWNER/FARM_MANAGER→eleveur`, `VETERINARIAN→veterinaire`,
   `FARM_WORKER/READ_ONLY→ ?`), ou garder le système actuel plus fin ?
5. **Préfixe d'API** : le frontend utilise `/api/v1/...` et la cible dit `/api/...`. Je propose de
   **garder `/api/v1`** et de considérer la liste de CLAUDE.md comme relative à ce préfixe. D'accord ?
6. **Redis** : il n'est pas utilisé. Faut-il le retirer de la stack (un service de moins sur le Pi),
   ou le garder pour plus tard ?
7. **Emplacement de l'infra** : déplacer `docker-compose.yml` dans `infra/` (il faudra alors
   lancer `docker compose -f infra/docker-compose.yml up`), ou garder compose à la racine
   (`docker compose up`) et ne déplacer que les configs ? Je recommande **compose à la racine**.
8. **Dumps `backups/`** : les sortir du suivi git suffit-il, ou faut-il aussi **réécrire
   l'historique** (ils y resteront sinon) ? Contiennent-ils de vraies données ?
9. **Données existantes** : y a-t-il une base en service avec de vraies données à migrer
   (animaux, zones, ESP32) ? Cela conditionne la migration PostGIS → TimescaleDB (dump/restore).
10. **Ancien prototype WiFi** : envoie-t-il encore du GPS, et dans quel format JSON exact ?
    (Il sert au calque legacy `gps_positions` et à `POST /api/ingestion/collar`.)
11. **Mesures manuelles** (poids, lait, reproduction, dossier santé) et **passerelles LoRa multiples
    avec routes radio** : je les conserve telles quelles ?
12. **Docker Desktop** : peux-tu le démarrer (ou m'autoriser à le faire) pour que je vérifie
    `alembic upgrade head` et l'API en réel avant la phase 2 ?
