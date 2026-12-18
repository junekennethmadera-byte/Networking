# Local network portal (Supabase)

The local server hosts the portal for the building VLAN, but Requesters, Financial Secretary, and Treasurer all use the shared Supabase project. Do not add `backend=local`; that switches the browser to the separate SQLite fallback.

## Run the local server

On the server with IP `192.168.40.11`:

```powershell
$env:LOCAL_MODE='false'
$env:PORT='3000'
npm.cmd start
```

Requester URL:

```text
http://192.168.40.11:3000/cash_advance_supabase.html?mode=requester
```

Staff URL:

```text
http://192.168.40.11:3000/cash_advance_supabase.html?mode=staff
```

Requests and workflow updates are stored in Supabase. The SQLite backend is an optional legacy fallback only and must be requested explicitly with `backend=local`.

## VLAN guidance

- VLAN 10 (Treasurer): `192.168.10.0/24`
- VLAN 20 (Financial Secretary): `192.168.20.0/24`
- VLAN 40 (Local Server): `192.168.40.0/24`
- Local server: `192.168.40.11`
- Allow VLAN 10 and VLAN 20 to reach the local app port.
- If a separate requester VLAN is added, allow it to reach only the local app port.
- Block staff VLANs from directly accessing each other's workstation networks.

The browser uses the Supabase publishable key already configured in the app. Never put a Supabase service-role key in the browser or in the repository.
