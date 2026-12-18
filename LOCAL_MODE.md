# Building Local Mode

Local mode is an isolated fallback for the building VLAN. It does not change the default Heroku/Supabase mode.

## Run the local server

On the Microsoft local server:

```powershell
$env:LOCAL_MODE='true'
$env:PORT='3000'
npm start
```

Requester URL:

```text
http://192.168.40.10:3000/?backend=local
```

Staff URL:

```text
http://192.168.40.10:3000/staff.html?backend=local
```

Local requests, workflow updates, and liquidation files are stored in the local SQLite database and `database/local-files/`.

## Provision local staff accounts

Run these only from the local server during initial setup, replacing the placeholders with real values:

```powershell
$body = @{name='Financial Secretary'; email='finsec@example.org'; password='<strong-password>'; role='FinSec'} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:3000/api/auth/register' -Method Post -ContentType 'application/json' -Body $body

$body = @{name='Treasurer'; email='treasurer@example.org'; password='<strong-password>'; role='Treasurer'} | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:3000/api/auth/register' -Method Post -ContentType 'application/json' -Body $body
```

## VLAN guidance

- VLAN 10 (Treasurer): `192.168.10.0/24`
- VLAN 20 (Financial Secretary): `192.168.20.0/24`
- VLAN 40 (Local Server): `192.168.40.0/24`
- Local server: `192.168.40.10`
- Allow VLAN 10 and VLAN 20 to reach the local app port.
- If a separate requester VLAN is added, allow it to reach only the local app port.
- Block staff VLANs from directly accessing each other's workstation networks.

The local-to-Supabase synchronization worker is intentionally separate and must use a server-side secret stored as an environment variable. Never put a Supabase service-role key in the browser or in the repository.
