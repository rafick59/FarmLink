# Database and Spatial Topology

The foundation creates:

- `users`
- `roles`
- `user_roles`
- `farms`
- `user_farms`
- `audit_logs`

The spatial topology adds:

- `farm_zones`, whose polygon must be fully covered by its farm polygon;
- `lora_gateways`, each assigned to exactly one farm;
- `raspberry_pi_gateways`, each assigned to exactly one LoRa gateway.

PostGIS stores farm and zone boundaries as WGS 84 `POLYGON` geometries with
GiST indexes. Deferred database constraints enforce that every farm retains at
least one LoRa gateway and that every LoRa gateway retains at least one
  LoRa gateway. Creating a farm therefore creates its first polygon, zones, and
  one or more physical LoRa gateways in one transaction.

Each farm server has its own local PostGIS database. `sync_outbox` stores
farm-to-cloud events in the same transaction as operational changes.
`cloud_sync_events` deduplicates events received by the cloud hub.

Farm access is modeled separately from global roles so a user can have different
permissions per farm. Global `SYSTEM_ADMIN` users can access every farm. Every
other user needs a `user_farms` assignment with `can_view=true`; this same row
stores the farm role and capabilities.

| Farm role | Access |
| --- | --- |
| `FARM_OWNER` | Assigned-farm oversight, animal records and health records; can add employees |
| `FARM_MANAGER` | All employee capabilities plus farm management and the ability to add employees |
| `FARM_WORKER` (Employee) | Can consult the assigned farm and record routine animal information; cannot add users |
| `VETERINARIAN` | Can consult the assigned farm and record animal health information |
| `READ_ONLY` | Consultation only for the assigned farm |

`SYSTEM_ADMIN` is a global role: it manages users, farms, boundaries, zones,
LoRa, Raspberry Pi and ESP32 devices, and can access every farm. Only this role
can create, change, or delete zones. Farm-level role assignments never grant
technical-infrastructure or zone-write privileges.
