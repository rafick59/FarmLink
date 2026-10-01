# FarmLink — description de l'application

> Vue d'ensemble de la plateforme : composants, technologies, architecture, liaisons
> (NATS, MediaMTX, données) et commandes de lancement.
> État au 01/10/2026 (FarmLink 0.5.1, service caméras 0.1.0).

---

## 1. En une phrase

FarmLink est une application de **suivi d'élevage bovin pour une ferme**, qui tourne sur le
réseau local de la ferme (PC portable aujourd'hui, Raspberry Pi 5 demain), **sans dépendre
d'internet**. Elle réunit la gestion du troupeau, les colliers connectés et les caméras
analysées par intelligence artificielle.

L'application est faite de **deux projets** :

| Projet | Dossier | Rôle |
|---|---|---|
| **FarmLink** (interface « FarmPulse ») | `F:\FarmLink` | utilisateurs, connexion, fermes, rôles, animaux, zones, secteurs, carte, santé, notifications, colliers (MQTT) |
| **farmlink-camera-service** | `F:\farmlink-camera-service` | caméras, vidéo en direct, lecture des images, détection IA, passages, notifications de passage |

Les deux projets **ne partagent pas de code**. Ils communiquent par :
- **NATS JetStream** (bus de messages) ;
- une **API interne HTTP** (`/internal/*`, protégée par un jeton de service) ;
- un **jeton de connexion commun** (JWT RS256 signé par FarmLink).

---

## 2. Technologies

### FarmLink

| Couche | Technologies |
|---|---|
| Backend | Python 3.12, **FastAPI**, Uvicorn, **SQLAlchemy 2** (async) + asyncpg, **Alembic** (migrations), Pydantic 2 / pydantic-settings |
| Base de données | **PostgreSQL 16 + PostGIS** (géométries des fermes et zones), base `farmlink` |
| Géographie | GeoAlchemy2, PostGIS |
| Sécurité | JWT **RS256** (python-jose), mots de passe pbkdf2 (passlib) |
| Messages | **NATS** (nats-py, JetStream) pour les services ; **MQTT** (Mosquitto + aiomqtt) pour les colliers |
| Cache | Redis 7 |
| Documents | WeasyPrint + Jinja2 (PDF), pypdfium2, Pillow (images, WebP) |
| Notifications téléphone | Web Push (pywebpush, clés VAPID) |
| Frontend | **React 18**, **TypeScript**, **Vite 5**, **Material UI 6**, TanStack React Query 5, Zustand, react-hook-form + zod, **i18next** (français / arabe) |
| Carte | **Leaflet** + react-leaflet, fond de carte hors ligne (image de la ferme calée en 4 points) |
| Tests / qualité | pytest, ruff, mypy ; Vitest, ESLint, `tsc` |

### Service caméras

| Composant | Technologies |
|---|---|
| Tous | Python 3.12, FastAPI + Uvicorn (point de santé), pydantic-settings, **nats-py** |
| camera-api | SQLAlchemy 2 async + asyncpg, Alembic, PostgreSQL (base `farmlink_cameras`), **PyJWT** (vérifie le jeton RS256 avec la clé publique seulement), **cryptography/Fernet** (chiffre les mots de passe RTSP), **ffmpeg / ffprobe** (test des flux, images) |
| reader | ffmpeg (lecture RTSP, réduction à 640 px, JPEG) |
| live | **MediaMTX 1.9.3** (passerelle vidéo **WebRTC**, protocole WHEP), httpx |
| processor | **Ultralytics YOLO26n** (détection) + **ByteTrack** (suivi), PyTorch (**CUDA** sur la carte graphique GTX 1050 Ti, sinon processeur), OpenCV, NumPy |
| notifier | nats-py (JetStream), tzdata (fuseau Africa/Tunis) |

### Infrastructure

Docker / Docker Compose, réseau Docker commun **`farmlink-net`**, Nginx (reverse proxy),
images compatibles arm64 pour le Raspberry Pi 5.

---

## 3. Architecture générale

```
                    Téléphones / navigateurs (WiFi de la ferme)
                                   │
                         ┌─────────▼──────────┐
                         │  Nginx  (:8080)    │  reverse proxy
                         └──┬────┬────┬────┬──┘
              /             │    │    │    │  /live/  (vidéo WebRTC)
   ┌──────────────────────┐ │    │    │    └────────────────────────┐
   │ Frontend FarmPulse   │◀┘    │    │ /api/cameras/               │
   │ React + Vite (:5173) │      │    └──────────────┐              │
   └──────────────────────┘      │ /api/  /ws/       │              │
                    ┌────────────▼─────────┐  ┌──────▼──────────┐ ┌─▼───────────────┐
 Colliers ──MQTT──▶ │ FarmLink backend     │  │ camera-api      │ │ live-gateway    │
 (Mosquitto :1883)  │ FastAPI (:8000)      │◀─┤ FastAPI (:8100) │ │ MediaMTX (:8889)│
                    │ ─ /internal/* ───────┼─▶│ /internal/*     │ └──▲───────┬──────┘
                    └───┬──────────┬───────┘  └──┬──────────▲───┘    │ /auth │ RTSP
                        │          │             │          │     ┌──┴───────▼────┐
                PostgreSQL     NATS JetStream ◀──┘          │     │ live (:8102)  │
                + PostGIS      (:4222) ◀──────────┬─────────┼─────┤ contrôleur    │
                (:5433)            ▲   ▲          │         │     └───────────────┘
                farmlink           │   │     ┌────┴──────┐  │
                farmlink_cameras   │   │     │ reader    │──┘ (adresse RTSP, interne)
                                   │   │     │ (:8101)   │◀──RTSP── Caméras IP
                                   │   │     └────┬──────┘
                                   │   │   frames │ (JPEG)
                                   │   │     ┌────▼──────────┐
                                   │   └─────┤ processor     │  YOLO26n + ByteTrack (GPU)
                                   │ passages│ (:8103)       │
                                   │         └───────────────┘
                              ┌────┴────────┐
                              │ notifier    │  passage → notification
                              │ (:8104)     │
                              └─────────────┘
```

### Qui possède quoi
- **FarmLink possède** : utilisateurs, connexion, fermes, rôles, **zones** de la carte,
  **secteurs**, animaux, notifications livrées aux personnes.
- **Le service caméras possède** : caméras, tests RTSP, aperçus, images de référence,
  dessins (places et lignes), passages détectés, audit des caméras.
- **Aucun secret RTSP** (adresse avec mot de passe) ne passe dans NATS, dans les logs ou
  vers le navigateur. Seuls le reader et le service live le reçoivent, par l'API interne.

---

## 4. Les composants en détail

### 4.1 FarmLink — backend (`backend/`, port 8000)
- **API publique** `/api/v1/*` : connexion (`auth`), utilisateurs, invitations, fermes,
  zones, secteurs, animaux, production, santé et vétérinaire, tâches, calendrier, documents
  PDF, carte (`map_backgrounds`), notifications (`me/notifications`), télémétrie IoT.
- **API interne** `/internal/*` (jeton `INTERNAL_SERVICE_TOKEN`, jamais exposée par Nginx) :
  secteurs et zones d'une ferme, utilisés par le service caméras pour vérifier les dessins.
- **WebSocket** `/ws/v1/events` : événements en temps réel vers l'interface.
- **Tâches de fond** : client MQTT (colliers), `camera_notification_worker` (lit les
  notifications de passage sur NATS et les livre : cloche, écran, Web Push),
  `reminder_worker` (rappels), synchronisation.
- **Connexion** : jetons signés en **RS256** avec `JWT_PRIVATE_KEY` ; ils contiennent
  `platform_admin` et `farms: [{farm_id, role}]`. Les autres services n'ont que la clé publique.
- Organisation : `api/routes` (HTTP) → `services` (règles métier) → `repositories` (requêtes)
  → `models` (tables).

### 4.2 FarmLink — frontend « FarmPulse » (`frontend/`, port 5173)
- Écrans (`src/features/`) : connexion, fermes (carte, zones, secteurs, fond de carte),
  animaux, registres, tâches, calendrier, documents, utilisateurs, notifications, recherche,
  **caméras** (liste par secteur, test du flux, direct, éditeur de dessins, analyse en direct).
- Appels API dans `src/api/`, textes centralisés dans `src/i18n/` (français, prêt pour l'arabe),
  thème central dans `src/theme/`.
- Vidéo en direct : demande un **ticket** à camera-api, puis ouvre
  `/live/cam-{id}/whep?ticket=…` en WebRTC.

### 4.3 camera-api (port 8100)
- API publique `/api/cameras/*` : ajouter, modifier, tester, activer, désactiver, supprimer
  une caméra ; aperçu ; image de référence ; dessins ; emplacement sur la carte ; ticket
  de direct ; passages (`…/passages`) ; analyse en direct (`…/vision/stream`, Server-Sent Events).
- Droits : administrateur et propriétaire modifient, les autres membres regardent.
- **Outbox** : chaque changement est écrit dans la table `outbox` dans la même transaction,
  puis publié sur NATS (tout de suite, puis toutes les 5 s). Un NATS arrêté ne perd rien.

### 4.4 reader (port 8101)
Lit les caméras **activées, au statut « ok » et en analyse**. ffmpeg réduit l'image à 640 px
et en garde `READER_FPS` par seconde (5 sur le PC). Chaque image est publiée en JPEG sur
NATS. Reconnexion automatique (2 s → 60 s).

### 4.5 live + live-gateway (ports 8102 et 8889)
- **live-gateway = MediaMTX** : relaie la vidéo H.264 de la caméra en **WebRTC** vers le
  navigateur, sans la réencoder (léger pour le Pi). Il ne lit une caméra **que si quelqu'un
  regarde**. RTSP, RTMP et HLS sont fermés : personne ne peut publier.
- **live** (contrôleur Python) : tient à jour la liste des caméras dans MediaMTX
  (API `:9997`) et **vérifie chaque spectateur** : MediaMTX lui envoie chaque demande
  (`POST /auth`) avec le ticket signé (HMAC-SHA256, `LIVE_TICKET_SECRET`, valable 60 s).

### 4.6 processor (port 8103)
YOLO26n détecte, ByteTrack suit chaque objet d'une image à l'autre. Le processor ne garde
que la **dernière image** par caméra (jamais de retard). Un **passage** est compté quand le
« point pieds » (bas de la boîte) franchit une ligne dessinée et reste 3 images de l'autre
côté (anti-rebond 2 s). Zone A → zone B = `entree`, l'inverse = `sortie`.

### 4.7 notifier (port 8104)
Transforme chaque passage en **une notification** (caméra, ligne, sens, quoi, zones, image)
destinée au propriétaire et au gérant. Les passages de plus de 30 min sont ignorés.

---

## 5. Les liaisons

### 5.1 NATS JetStream (le bus entre les services)

Serveur `nats:2.10-alpine` (Docker, port **4222**, supervision `127.0.0.1:8222`), avec
utilisateur et mot de passe (`NATS_USER` / `NATS_PASSWORD`). Données gardées dans le volume
`nats-data`. Les contrats des messages sont dans `farmlink-camera-service/shared/schemas/`
(JSON Schema).

| Nom | Type | Sujet | Publié par | Lu par | Contenu |
|---|---|---|---|---|---|
| `camera_config` | **KV** (clé = id caméra) | — | camera-api | reader, live, processor, notifier | état voulu de la caméra **sans secret** : activée, analyse, dessins, taille de l'image |
| `CAMERA_EVENTS` | Stream (7 j) | `cameras.events.{ferme}.{caméra}.{type}` | camera-api | — (historique) | créée, modifiée, statut, analyse lancée/arrêtée, supprimée |
| — | NATS simple (sans stockage) | `frames.{ferme}.{caméra}` | reader | processor | une image **JPEG** 640 px + en-têtes |
| — | NATS simple | `reader.status.{ferme}.{caméra}` | reader | camera-api | état de la lecture (affiché dans FarmPulse) |
| — | NATS simple | `vision.detections.{ferme}.{caméra}` | processor | camera-api | ce qui est vu (boîtes) → « Vérifier en direct » |
| `VISION_EVENTS` | Stream (30 j, dédoublonné) | `vision.events.{ferme}.{caméra}.passage` | processor | camera-api (enregistre), notifier | un passage (entrée / sortie) |
| `NOTIFICATIONS` | Stream (7 j, dédoublonné) | `notifications.{ferme}.camera_passage` | notifier | **FarmLink** backend | notification à livrer |

**Chaîne d'un événement de passage :**
```
Caméra ─RTSP─▶ reader ─frames─▶ processor ─vision.events─▶ camera-api (table des passages)
                                                         └─▶ notifier ─notifications─▶ FarmLink
                                                                  └─▶ cloche + écran + Web Push (téléphone)
```

### 5.2 MediaMTX (vidéo)

Deux MediaMTX différents :

| | `live-gateway` (production) | `mediamtx` (profil `dev`) |
|---|---|---|
| Rôle | relais WebRTC des caméras vers FarmPulse | **fausse caméra** pour tester sans matériel |
| Ports | 8889 (WHEP), 8189 UDP/TCP (vidéo), 127.0.0.1:9997 (API) | 8554 (RTSP) |
| Config | `live/mediamtx.yml` : seulement WebRTC, contrôle d'accès par `live` | `dev/mediamtx.yml` |
| Flux | `cam-{id}`, lu à la demande | `rtsp://localhost:8554/test` (mire), `/secure` (fermier / camera-dev), `/samples` (`samples/porte.mp4` en boucle) |

**Chaîne du direct :**
```
FarmPulse ─(1) POST …/live─▶ camera-api ─▶ ticket 60 s
FarmPulse ─(2) WHEP /live/cam-{id}?ticket─▶ MediaMTX ─(3) POST /auth─▶ live (vérifie le ticket)
MediaMTX ─(4) RTSP─▶ caméra   (adresse fournie par live, venue de camera-api /internal/live)
MediaMTX ─(5) WebRTC─▶ navigateur
```

### 5.3 Données (bases, fichiers, modèle)

| Donnée | Où | Contenu |
|---|---|---|
| Base **`farmlink`** | PostgreSQL 16 + PostGIS (service Windows `postgresql-x64-16`, port **5433**) | utilisateurs, fermes, membres, zones (polygones), secteurs, animaux, santé, tâches, documents, notifications, fonds de carte… (Alembic, `backend/alembic/versions`) |
| Base **`farmlink_cameras`** | même serveur PostgreSQL | caméras (mot de passe RTSP **chiffré**), dessins, passages, audit, outbox (Alembic, `camera-api/migrations`) |
| Fichiers FarmLink | `backend` (volume `backend-media` dans Docker) | images de fond de carte (WebP, 5 versions), documents |
| Fichiers caméras | `camera-api/media/`, `media/passages/` | aperçus, images de référence, images des passages (gardées 7 jours) |
| Flux NATS | volume `nats-data` | KV `camera_config` et streams ci-dessus |
| **Modèle IA** | `processor/models/yolo26n.pt` | YOLO26 nano d'Ultralytics, **pré-entraîné sur le jeu de données COCO** (personnes, vaches, moutons, chiens, véhicules…). **Pas de jeu de données propre à la ferme pour l'instant**. ⚠️ Licence AGPL-3.0 à trancher avant toute vente |
| Vidéo d'essai | `samples/porte.mp4` | rejouée par la fausse caméra (`/samples`) ou `processor.replay` |

### 5.4 Ports

| Port | Service |
|---|---|
| 5173 | Frontend FarmPulse (Vite) |
| 8000 | FarmLink backend |
| 8080 | Nginx (tout derrière une seule adresse, en Docker) |
| 8100 / 8101 / 8102 / 8103 / 8104 | camera-api / reader / live / processor / notifier |
| 8889, 8189 UDP+TCP, 127.0.0.1:9997 | MediaMTX live-gateway |
| 8554 | Fausse caméra RTSP (dev) |
| 5433 | PostgreSQL local |
| 4222, 127.0.0.1:8222 | NATS |
| 1883 | Mosquitto (MQTT, colliers) |
| 6379 | Redis |

---

## 6. Lancer l'application (PC Windows, développement)

### 6.0 Prérequis (une seule fois)
- Docker Desktop, Python 3.12, Node 22, ffmpeg (`choco install ffmpeg`), PostgreSQL 16 +
  PostGIS en service Windows (port 5433), pilote NVIDIA (pour la détection sur GPU).
- Les fichiers `.env` remplis : `F:\FarmLink\.env`, `F:\FarmLink\backend\.env`, et un `.env`
  dans chaque dossier du service caméras (copier les `.env.example`).
- Les environnements Python : dans chaque dossier Python,
  `python -m venv .venv` puis `.\.venv\Scripts\python -m pip install -e ".[dev]"`
  (pour `processor` : `python -m venv --system-site-packages .venv`, qui réutilise le PyTorch CUDA).
- Frontend : `cd F:\FarmLink\frontend; npm ci`.

### 6.1 Démarrer l'infrastructure (Docker)
Démarrer **Docker Desktop**, puis dans PowerShell :
```powershell
cd F:\FarmLink
docker compose up -d redis mosquitto nats

cd F:\farmlink-camera-service
$env:LIVE_AUTH_URL="http://host.docker.internal:8102/auth"
$env:LIVE_PUBLIC_HOSTS="192.168.1.103,127.0.0.1"   # IP du PC sur le WiFi + 127.0.0.1
docker compose up -d live-gateway
docker compose --profile dev up -d mediamtx           # fausse caméra (facultatif)
```

### 6.2 Migrations (après une mise à jour)
```powershell
cd F:\FarmLink\backend;                   .\.venv\Scripts\python -m alembic upgrade head
cd F:\farmlink-camera-service\camera-api; .\.venv\Scripts\python -m alembic upgrade head
```

### 6.3 Démarrer les services (une fenêtre PowerShell par ligne)
```powershell
# FarmLink
cd F:\FarmLink\backend;  .\.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
cd F:\FarmLink\frontend; npx vite --host 0.0.0.0

# Service caméras
cd F:\farmlink-camera-service\camera-api; .\.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8100
cd F:\farmlink-camera-service\live;       .\.venv\Scripts\python -m live
cd F:\farmlink-camera-service\reader;     .\.venv\Scripts\python -m reader
cd F:\farmlink-camera-service\processor;  .\.venv\Scripts\python -m processor
cd F:\farmlink-camera-service\notifier;   .\.venv\Scripts\python -m notifier
```

> ⚠️ **Windows** :
> - Garder `--reload` sur le backend FarmLink : sans lui, Uvicorn utilise une boucle asyncio
>   incompatible avec le client MQTT.
> - Lancer le frontend avec `npx vite --host 0.0.0.0`. Dans Windows PowerShell 5.1,
>   `npm run dev -- --host 0.0.0.0` perd le `--` et Vite répond 404.

### 6.4 Vérifier
| Adresse | Attendu |
|---|---|
| http://localhost:5173 | écran de connexion FarmPulse |
| http://localhost:8000/api/v1/health | `"status": "ok"` |
| http://localhost:8100/api/cameras/health | `database` et `nats` à `ok` |
| http://localhost:8101/reader/health · 8102/live/health · 8103/processor/health · 8104/notifier/health | `"status": "ok"` (le processor indique `"device": "cuda:0"` avec la carte graphique) |

Depuis un téléphone sur le WiFi : `http://<IP du PC>:5173`. L'IP du PC doit aussi figurer
dans `CORS_ORIGINS` (`backend/.env`), et les ports 5173, 8000, 8100, 8889 et 8189 doivent être
autorisés dans le pare-feu Windows.

### 6.5 Arrêter
- **Services** : `Ctrl+C` dans chaque fenêtre.
- **Docker** : `docker compose stop` dans `F:\FarmLink` et dans `F:\farmlink-camera-service`.
  Les données sont conservées.

### 6.6 Tout en Docker (PC ou Raspberry Pi 5)
```bash
cd F:/FarmLink && docker compose up -d --build                    # crée le réseau farmlink-net
cd F:/farmlink-camera-service && docker compose up -d --build     # camera-service, reader, live, live-gateway, processor, notifier
```
Puis ouvrir `http://<IP>:8080` (Nginx). Le processor demande le NVIDIA Container Toolkit
pour la carte graphique. Sur le Pi, la détection tourne sur le processeur, donc plus lentement.

---

## 7. Tester une caméra, un dessin et un événement

1. Se connecter avec un compte **propriétaire ou gérant** de la ferme : ce sont eux qui
   reçoivent les notifications de passage.
2. **Caméras** → ajouter ou choisir une caméra → **Activer** → **Tester** (statut « ok »).
3. **Dessiner** → **Prendre une image** → **Ligne** : tracer la ligne au sol, en travers du
   passage → **Terminer** → choisir la zone A et la zone B, ce qu'on compte (vaches, personnes…)
   → **Enregistrer**.
4. **Lancer l'analyse**.
5. **Vérifier en direct** : les boîtes de détection et le tableau « Passages du jour ».
   Chaque passage donne aussi une **notification** dans la cloche.
6. Après le test : **Arrêter l'analyse**. Une vidéo d'essai en boucle crée sinon des passages
   en continu.

Sans caméra : utiliser `rtsp://localhost:8554/samples` (vidéo `porte.mp4` en boucle).
