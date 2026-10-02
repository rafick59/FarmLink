# Collier ESP32 → FarmLink (WiFi, HTTP)

Pour programmer le collier du prototype : ESP32 + IMU LSM6DS3, sur le WiFi de la ferme,
qui envoie ses données au PC serveur. Le collier **classe lui-même** le comportement de la
vache et envoie :

- **un rapport toutes les 15 minutes** ;
- **une alerte immédiate** quand quelque chose ne va pas (immobilité, chute…).

Le serveur garde **son heure de réception** : le collier n'a pas besoin d'horloge.

## 1. Avant de commencer

1. **Enregistrer le collier sur une vache** dans FarmPulse : *Animaux* → la vache →
   identifiant du collier (ex. `ESP32-COW-001`). Un collier inconnu est refusé (404).
2. **La clé des colliers** : la valeur de `COLLAR_INGEST_TOKEN` dans `backend/.env` du PC.
   La même clé pour tous les colliers ; elle va dans le firmware.
3. **L'adresse du PC** sur le WiFi (ex. `192.168.1.103`, voir `ipconfig`). Donnez-lui une
   **IP fixe** sur la box, sinon elle peut changer et les colliers ne trouveront plus le serveur.
4. Le **pare-feu Windows** doit laisser passer le port **8000**.

## 2. La requête

```
POST http://<IP du PC>:8000/api/v1/ingestion/collar
Content-Type: application/json
X-Collar-Token: <COLLAR_INGEST_TOKEN>
```

### Rapport de 15 minutes

Les durées sont comptées en **fenêtres de 10 secondes** : 15 minutes = **90 fenêtres**.
`lying + ruminating + eating + walking + standing` ne doit pas dépasser 90 (le reste =
« autre »).

```json
{
  "collar": "ESP32-COW-001",
  "type": "report",
  "seq": 17,
  "status": { "config_seq": 0, "low_battery": false, "imu_error": false, "reboot": false, "alert_sent": false },
  "lying": 54,
  "ruminating": 30,
  "eating": 0,
  "walking": 2,
  "standing": 4,
  "lie_bouts": 1,
  "steps": 35,
  "max_still": 40,
  "activity_peak": 22,
  "battery_mv": 3920,
  "rssi": -61
}
```

| Champ | Valeurs | Sens |
|---|---|---|
| `collar` | texte | identifiant enregistré dans FarmPulse |
| `seq` | 0–255 | compteur de messages, +1 à chaque envoi, repasse à 0 après 255 (rapports et alertes partagent le compteur) |
| `status` | facultatif | `config_seq` 0–15, pile faible, erreur IMU, redémarrage, alerte envoyée |
| `lying` | 0–90 | fenêtres couchée |
| `ruminating` | 0–90 ou `null` | fenêtres de rumination ; `null` = non mesuré |
| `eating` | 0–90 | fenêtres en train de manger |
| `walking` | 0–90 | fenêtres en marche |
| `standing` | 0–90 | fenêtres debout immobile |
| `lie_bouts` | 0–255 | nombre de fois où la vache s'est couchée |
| `steps` | 0–65535 | pas (podomètre du LSM6DS3) |
| `max_still` | 0–255 | plus longue immobilité, en fenêtres |
| `activity_peak` | 0–255 | pic d'activité |
| `battery_mv` | 2000–4550 | tension de la batterie en millivolts |
| `rssi` | -127–0, facultatif | force du signal WiFi (`WiFi.RSSI()`) |

### Alerte immédiate

```json
{ "collar": "ESP32-COW-001", "type": "alert", "seq": 18, "code": 2, "value": 34, "state": 1, "battery_mv": 3910 }
```

| `code` | Alerte | `value` | Gravité |
|---|---|---|---|
| 1 | Immobilité prolongée | minutes | critique |
| 2 | Choc ou chute | force en g × 10 (34 = 3,4 g) | critique |
| 3 | Agitation | 0–255 | à surveiller |
| 4 | Couchers répétés | nombre | à surveiller |
| 5 | Collier retiré ou mal placé | 0 | à surveiller |

Une alerte ouvre une alerte dans FarmPulse (page Alertes, tableau de bord). Tant qu'elle
n'est pas résolue, une nouvelle alerte du même type pour la même vache **n'en ouvre pas
une deuxième**.

### Réponses

| Code | Sens | Que faire |
|---|---|---|
| 200 `{"accepted": true, "duplicate": false}` | gardé | — |
| 200 `{"accepted": true, "duplicate": true}` | déjà reçu (même `seq` il y a moins de 6 h) | rien : c'est normal après un renvoi |
| 401 | clé absente ou fausse | vérifier `X-Collar-Token` |
| 404 | collier inconnu | l'enregistrer sur une vache |
| 422 | données hors limites | voir le message (ex. plus de 90 fenêtres) |
| 503 | clé non configurée sur le serveur | remplir `COLLAR_INGEST_TOKEN` dans `backend/.env` |

En cas d'échec réseau, le collier peut **renvoyer le même message (même `seq`)** : il ne
sera pas compté deux fois.

## 3. Tester sans collier

```powershell
curl.exe -X POST http://127.0.0.1:8000/api/v1/ingestion/collar `
  -H "Content-Type: application/json" -H "X-Collar-Token: <clé>" `
  -d '{\"collar\":\"ESP32-COW-001\",\"type\":\"report\",\"seq\":1,\"lying\":54,\"ruminating\":30,\"eating\":0,\"walking\":2,\"standing\":4,\"lie_bouts\":1,\"steps\":35,\"max_still\":40,\"activity_peak\":22,\"battery_mv\":3920}'
```

Ou le **simulateur** (`tools/collar-simulator/simulate.py`), qui envoie exactement ce
qu'enverra le collier :

```powershell
cd F:\FarmLink\tools\collar-simulator
# 7 jours d'un coup (serveur en développement), Atlas malade, une chute de Bella :
python simulate.py --collars ESP32-COW-001,ESP32-COW-002 --backfill-days 7 --sick ESP32-COW-002 --fall ESP32-COW-001
# puis un rapport toutes les 15 min (ou --interval 10 pour une démonstration rapide) :
python simulate.py --collars ESP32-COW-001,ESP32-COW-002 --live
```

Le simulateur lit la clé dans `backend/.env`. Les rapports datés du passé (`--backfill-days`)
ne sont acceptés que si le serveur est en développement (`APP_ENV=development`).

## 4. Exemple de firmware (Arduino, ESP32)

Bibliothèques : `WiFi`, `HTTPClient` (fournies avec l'ESP32) et **ArduinoJson** (v7).
La classification (couchée, rumine…) et le podomètre sont à brancher sur le LSM6DS3 :
ici, seules la connexion et l'envoi sont montrés.

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

const char* WIFI_SSID   = "MaBox";
const char* WIFI_PASS   = "motdepasse-wifi";
const char* SERVER_URL  = "http://192.168.1.103:8000/api/v1/ingestion/collar";
const char* COLLAR_KEY  = "la-valeur-de-COLLAR_INGEST_TOKEN";
const char* COLLAR_ID   = "ESP32-COW-001";

const uint32_t REPORT_EVERY_MS = 15UL * 60UL * 1000UL;
uint8_t seq = 0;

// Compteurs remplis par la classification du LSM6DS3 (une fenêtre toutes les 10 s).
struct Windows { uint8_t lying, ruminating, eating, walking, standing, lieBouts, maxStill, activityPeak; uint16_t steps; };
Windows current = {};

uint16_t batteryMillivolts() {
  // À adapter au pont diviseur de la carte (ex. 2 x 100 kΩ sur GPIO 35).
  return analogReadMilliVolts(35) * 2;
}

bool postJson(JsonDocument& doc) {
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.reconnect();
    return false;
  }
  HTTPClient http;
  http.begin(SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Collar-Token", COLLAR_KEY);
  String body;
  serializeJson(doc, body);
  int code = http.POST(body);
  http.end();
  return code == 200;  // 200 aussi pour un doublon : le message est bien chez le serveur
}

void sendReport() {
  JsonDocument doc;
  doc["collar"] = COLLAR_ID;
  doc["type"] = "report";
  doc["seq"] = seq;
  doc["lying"] = current.lying;
  doc["ruminating"] = current.ruminating;
  doc["eating"] = current.eating;
  doc["walking"] = current.walking;
  doc["standing"] = current.standing;
  doc["lie_bouts"] = current.lieBouts;
  doc["steps"] = current.steps;
  doc["max_still"] = current.maxStill;
  doc["activity_peak"] = current.activityPeak;
  doc["battery_mv"] = batteryMillivolts();
  doc["rssi"] = WiFi.RSSI();
  for (int attempt = 0; attempt < 3 && !postJson(doc); attempt++) delay(5000);  // même seq
  seq++;                 // uint8_t : repasse à 0 après 255
  current = {};          // nouvelle période de 15 min
}

void sendAlert(uint8_t code, uint8_t value) {
  JsonDocument doc;
  doc["collar"] = COLLAR_ID;
  doc["type"] = "alert";
  doc["seq"] = seq++;
  doc["code"] = code;    // 1 immobilité, 2 chute, 3 agitation, 4 couchers répétés, 5 collier retiré
  doc["value"] = value;
  doc["battery_mv"] = batteryMillivolts();
  postJson(doc);
}

void setup() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

void loop() {
  static uint32_t lastReport = millis();
  // ... lire le LSM6DS3, classer la fenêtre de 10 s, remplir `current`,
  //     et appeler sendAlert(2, force_g_x10) dès qu'un choc est détecté.
  if (millis() - lastReport >= REPORT_EVERY_MS) {
    lastReport += REPORT_EVERY_MS;
    sendReport();
  }
}
```

## 5. Où voir les données

- **Tableau de bord** → *Colliers du troupeau* : alertes du collier, puis activité (pas),
  repos et rumination de chaque vache, sur 24 h ou 7 jours (bouton), en courbes ou en tableau.
- **Alertes** : les alertes du collier, à marquer comme lues ou résolues.
