# SETUP — lancer FarmLink et le service caméras à la main (Windows)

Ce guide lance **toute l'application** sur un PC Windows, avec des commandes manuelles :
FarmLink (`F:\FarmLink`) et le service caméras (`F:\farmlink-camera-service`, dépôt séparé).

- L'**infrastructure** (NATS, Redis, Mosquitto, passerelle vidéo) tourne dans **Docker**.
- Les **applications** (backend, interface, services caméras) tournent **directement sur le PC**,
  chacune dans son propre terminal PowerShell.
- La **base de données** est le PostgreSQL installé sur le PC (port **5433**).

---

## 1. Ce qui tourne, et où

| Partie | Rôle | Où | Port |
|---|---|---|---|
| PostgreSQL 16 + PostGIS | bases `farmlink` et `farmlink_cameras` | PC (service Windows) | 5433 |
| Redis | cache | Docker | 6379 |
| Mosquitto | MQTT des colliers | Docker | 1883 |
| NATS JetStream | bus entre les services | Docker | 4222 |
| live-gateway (MediaMTX) | vidéo en direct (WebRTC) | Docker | 8889, 8189 |
| mediamtx (profil dev) | fausse caméra de test | Docker | 8554 |
| **backend** FarmLink | API FastAPI | PC | 8000 |
| **frontend** FarmPulse | interface (Vite) | PC | 5173 |
| **camera-api** | caméras | PC | 8100 |
| **reader** | images des caméras → NATS | PC | 8101 |
| **live** | contrôle du direct | PC | 8102 |
| **processor** | détection YOLO + passages | PC | 8103 |
| **notifier** | passages → notifications | PC | 8104 |

---

## 2. Prérequis (à installer une fois)

| Outil | Version | Vérifier |
|---|---|---|
| Git | récent | `git --version` |
| Python | 3.12 | `py -3.12 --version` |
| Node.js | 22 | `node -v` |
| Docker Desktop | récent | `docker info` |
| PostgreSQL | 16, avec **PostGIS** (Stack Builder) | `& "C:\Program Files\PostgreSQL\16\bin\psql.exe" --version` |
| ffmpeg | récent (`choco install ffmpeg`) | `ffmpeg -version` |
| Carte NVIDIA + pilote | facultatif (processor plus rapide) | `nvidia-smi` |

> PostgreSQL doit écouter sur le port **5433** (sinon, adapter `DATABASE_URL` partout).

---

## 3. Installation (une seule fois)

### 3.1 Récupérer le code

```powershell
cd F:\
git clone https://github.com/rafick59/FarmLink.git FarmLink
# Le service caméras est un dépôt séparé : le placer dans F:\farmlink-camera-service
```

### 3.2 Créer les bases de données

```powershell
$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
& $psql -U postgres -p 5433 -c "CREATE DATABASE farmlink;"
& $psql -U postgres -p 5433 -c "CREATE DATABASE farmlink_cameras;"
# Base jetable pour les tests d'intégration (facultatif)
& $psql -U postgres -p 5433 -c "CREATE DATABASE farmlink_test;"
```

Les migrations créent elles-mêmes les extensions `postgis` et `pgcrypto`
(l'utilisateur `postgres` en a le droit).

### 3.3 Backend FarmLink

```powershell
cd F:\FarmLink\backend
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item ..\.env.example .env
```

Ouvrir `backend\.env` et régler au minimum :

```ini
APP_ENV=development
SECRET_KEY=<une longue valeur aléatoire>
DATABASE_URL=postgresql+asyncpg://postgres:<mot de passe postgres>@localhost:5433/farmlink
REDIS_URL=redis://localhost:6379/0
MQTT_HOST=localhost
NATS_URL=nats://localhost:4222
NATS_USER=farmlink
NATS_PASSWORD=<même valeur que dans F:\FarmLink\.env>
CAMERA_SERVICE_URL=http://localhost:8100
INTERNAL_SERVICE_TOKEN=<jeton A — voir 3.6>
COLLAR_INGEST_TOKEN=<jeton des colliers>
DEVELOPMENT_ADMIN_EMAIL=admin@farmpulse.dev
DEVELOPMENT_ADMIN_PASSWORD=<mot de passe du compte admin de dev>
```

Générer les clés de session RS256 (écrit `JWT_PRIVATE_KEY` et `JWT_PUBLIC_KEY` dans `.env`) :

```powershell
.\.venv\Scripts\python.exe -m app.core.jwt_keys --write-env .env
```

Créer les tables :

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
```

### 3.4 Frontend FarmPulse

```powershell
cd F:\FarmLink\frontend
npm install
```

Aucun `.env` n'est nécessaire sur le PC : par défaut l'interface appelle
`http://localhost:8000/api/v1` et `http://localhost:8100/api/cameras`
(voir la section 6 pour un téléphone).

### 3.5 Fichier `.env` de Docker (racine de FarmLink)

`F:\FarmLink\.env` sert à `docker compose` (identifiants NATS) :

```ini
NATS_USER=farmlink
NATS_PASSWORD=<mot de passe NATS, le même dans tous les services>
```

### 3.6 Service caméras (5 services)

Pour **chacun** des dossiers `camera-api`, `reader`, `live`, `processor`, `notifier` :

```powershell
cd F:\farmlink-camera-service\<dossier>
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
Copy-Item .env.example .env
```

Puis la base du service caméras :

```powershell
cd F:\farmlink-camera-service\camera-api
# dans camera-api\.env :
# DATABASE_URL=postgresql+asyncpg://postgres:<mot de passe>@localhost:5433/farmlink_cameras
.\.venv\Scripts\python.exe -m alembic upgrade head
```

Le **processor** a besoin du modèle `processor\models\yolo26n.pt` (voir `processor\.env.example`).

#### Valeurs qui doivent être identiques entre les fichiers `.env`

Générer chaque jeton avec :
`py -c "import secrets; print(secrets.token_urlsafe(32))"`

| Valeur | Fichiers où elle doit être **identique** |
|---|---|
| `NATS_USER` / `NATS_PASSWORD` | `F:\FarmLink\.env`, `backend\.env`, et les 5 `.env` du service caméras |
| `JWT_PUBLIC_KEY` | `backend\.env` → recopier dans `camera-api\.env` |
| `INTERNAL_SERVICE_TOKEN` (jeton A) | `backend\.env`, `camera-api\.env` |
| `READER_SERVICE_TOKEN` | `camera-api\.env`, `reader\.env` |
| `LIVE_SERVICE_TOKEN` | `camera-api\.env`, `live\.env` |
| `LIVE_TICKET_SECRET` | `camera-api\.env`, `live\.env` |

`CAMERA_SECRET_KEY` (dans `camera-api\.env`) chiffre les mots de passe des caméras :
le générer une fois et **ne plus le changer** (sinon les mots de passe enregistrés sont perdus).

---

## 4. Lancement (chaque jour)

Respecter l'ordre : infrastructure → backend → camera-api → le reste.
**Un terminal PowerShell par application.**

### Étape 1 — Docker Desktop

Démarrer Docker Desktop et attendre que `docker info` réponde.

### Étape 2 — Infrastructure FarmLink (crée aussi le réseau `farmlink-net`)

```powershell
cd F:\FarmLink
docker compose up -d redis mosquitto nats
```

> Ne pas lancer le service `postgis` de ce compose : la base est celle du PC (port 5433).

### Étape 3 — Vidéo en direct et fausse caméra

```powershell
cd F:\farmlink-camera-service
$ip = "<IP du PC sur le WiFi, ex. 192.168.1.20>"
$env:LIVE_AUTH_URL = "http://host.docker.internal:8102/auth"
$env:LIVE_PUBLIC_HOSTS = "$ip,127.0.0.1"
docker compose up -d live-gateway
docker compose --profile dev up -d mediamtx      # mire : rtsp://localhost:8554/test
```

L'IP du PC : `ipconfig` → « Adresse IPv4 » de la carte WiFi.

### Étape 4 — Backend FarmLink (terminal 1)

```powershell
cd F:\FarmLink\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

> **`--reload` est obligatoire sous Windows** : sans lui, MQTT (les colliers) ne marche pas
> (`NotImplementedError` dans `add_reader`). Voir la section 8.

### Étape 5 — API caméras (terminal 2)

```powershell
cd F:\farmlink-camera-service\camera-api
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8100
```

### Étape 6 — Services caméras (terminaux 3 à 6)

```powershell
cd F:\farmlink-camera-service\reader;    .\.venv\Scripts\python.exe -m reader
```
```powershell
cd F:\farmlink-camera-service\live;      .\.venv\Scripts\python.exe -m live
```
```powershell
cd F:\farmlink-camera-service\processor; .\.venv\Scripts\python.exe -m processor
```
```powershell
cd F:\farmlink-camera-service\notifier;  .\.venv\Scripts\python.exe -m notifier
```

### Étape 7 — Interface FarmPulse (terminal 7)

```powershell
cd F:\FarmLink\frontend
npm run dev
```

Ouvrir **http://localhost:5173** et se connecter avec `DEVELOPMENT_ADMIN_EMAIL` /
`DEVELOPMENT_ADMIN_PASSWORD` de `backend\.env` (compte créé au démarrage du backend,
seulement quand `APP_ENV=development`).

### Facultatif — simulateur de colliers

```powershell
cd F:\FarmLink
.\backend\.venv\Scripts\python.exe tools\collar-simulator\simulate.py --help
```

---

## 5. Vérifier que tout marche

```powershell
foreach ($u in "8000/api/v1/health","8100/api/cameras/health","8101/reader/health",
                "8102/live/health","8103/processor/health","8104/notifier/health") {
  try { "{0} -> {1}" -f $u, (Invoke-RestMethod "http://localhost:$u" | ConvertTo-Json -Compress) }
  catch { "{0} -> ERREUR {1}" -f $u, $_.Exception.Message }
}
docker ps --format "{{.Names}}  {{.Status}}"
```

Attendu : `"status":"ok"` partout ; pour camera-api, `"database":"ok"` et `"nats":"ok"` ;
pour le processor, `"device":"cuda:0"` avec une carte NVIDIA (sinon `cpu`).

---

## 6. Ouvrir l'application sur un téléphone (WiFi de la ferme)

Sans réglage, l'interface appelle `localhost`, ce qui ne marche que sur le PC lui-même.
Pour un téléphone :

1. Créer `F:\FarmLink\frontend\.env` (remplacer l'IP) :

   ```ini
   VITE_API_BASE_URL=http://192.168.1.20:8000/api/v1
   VITE_WS_BASE_URL=ws://192.168.1.20:8000/ws/v1/events
   VITE_CAMERAS_API_URL=http://192.168.1.20:8100/api/cameras
   ```

2. Ajouter `http://192.168.1.20:5173` à `CORS_ORIGINS` dans `backend\.env` **et**
   `camera-api\.env`, puis relancer ces deux services et `npm run dev`.
3. Autoriser les ports dans le pare-feu Windows (PowerShell **administrateur**) :

   ```powershell
   New-NetFirewallRule -DisplayName "FarmLink" -Direction Inbound -Protocol TCP -LocalPort 5173,8000,8100,8889,8189 -Action Allow
   New-NetFirewallRule -DisplayName "FarmLink video UDP" -Direction Inbound -Protocol UDP -LocalPort 8189 -Action Allow
   ```

4. Sur le téléphone : `http://192.168.1.20:5173`.

---

## 7. Arrêter

- Applications : `Ctrl+C` dans chaque terminal.
- Docker :

  ```powershell
  cd F:\farmlink-camera-service; docker compose --profile dev stop
  cd F:\FarmLink;                docker compose stop
  ```

`stop` garde les données (NATS, Redis) ; `down` supprime les conteneurs, pas les volumes.

---

## 8. Problèmes fréquents

| Symptôme | Cause | Solution |
|---|---|---|
| Backend : `NotImplementedError` dans `add_reader` / `add_writer`, MQTT indisponible | Windows + uvicorn sans `--reload` | Lancer le backend avec `--reload` |
| `docker compose` du service caméras : réseau `farmlink-net` introuvable | l'infrastructure FarmLink n'est pas lancée | Étape 2 d'abord |
| camera-api : `"nats":"error"` | NATS arrêté ou mot de passe différent | `docker compose up -d nats` ; vérifier `NATS_PASSWORD` partout |
| Connexion refusée sur la page caméras (401) | `JWT_PUBLIC_KEY` différente entre backend et camera-api | Recopier la clé publique du backend |
| Suppression d'un secteur refusée | camera-api ne répond pas, ou `INTERNAL_SERVICE_TOKEN` différent | Lancer camera-api ; mêmes jetons |
| Direct vidéo noir sur le téléphone | IP absente de `LIVE_PUBLIC_HOSTS` ou pare-feu | Étape 3 avec la bonne IP ; section 6 |
| Port déjà utilisé | une ancienne instance tourne encore | `Get-NetTCPConnection -LocalPort 8000 -State Listen` puis arrêter le processus |
| `alembic upgrade head` échoue sur PostGIS | PostGIS non installé dans PostgreSQL | L'installer avec Stack Builder |

---

## 9. Contrôles avant un commit

```powershell
# Backend
cd F:\FarmLink\backend
.\.venv\Scripts\python.exe -m ruff check app tests
.\.venv\Scripts\python.exe -m mypy app
$env:TEST_DATABASE_URL = "postgresql+asyncpg://postgres:<mot de passe>@localhost:5433/farmlink_test"
.\.venv\Scripts\python.exe -m pytest -q

# Frontend
cd F:\FarmLink\frontend
npm run lint
npm test
npm run build
```

Sans `TEST_DATABASE_URL`, les tests d'intégration sont ignorés (jamais la vraie base `farmlink`).
