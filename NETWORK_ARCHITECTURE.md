# Current Network Architecture

## Approved design: two requester entry points, one shared database

May dalawang requester entry point:

1. **Cloud requester** — Heroku URL.
2. **Local requester** — local URL served from the requester laptop or another
   available LAN host.

Magkaiba ang URL ng dalawang requester, pero parehong gumagamit ng Supabase
Auth, Database, at Storage. Hindi dapat gumamit ang local requester ng SQLite
`backend=local`, dahil magiging hiwalay ang records at hindi makikita ng FinSec
at Treasurer.

```text
Treasurer PC (VLAN 10) ───────┐
FinSec PC    (VLAN 20) ───────┼─ MikroTik ─ Internet ─ Heroku ─┐
Cloud requester ──────────────┤                                ├─ Supabase
Local requester (VLAN 30) ────┘  local HTTP host ─ Internet ───┘
```

## VLAN assignments

| VLAN | Role | Example network | Access |
|---|---|---|---|
| 10 | Treasurer | `192.168.10.0/24` | Treasurer Heroku portal over HTTPS |
| 20 | Financial Secretary | `192.168.20.0/24` | FinSec Heroku portal over HTTPS |
| 30 | Local requester | `192.168.30.0/24` | Local requester host, shared Supabase |

VLAN 40 and the planned `192.168.40.11` central server are **not required**.
The local requester may temporarily serve the static portal from its own laptop;
that laptop is not a shared central database server. The TP-Link switch is
optional; the MikroTik can route the VLANs directly when there is no switch.

## Portal URLs

- Cloud requester: `https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=requester&portal=cloud-requester`
- FinSec: `https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=finsec`
- Treasurer: `https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=treasurer`
- Local requester: `http://192.168.30.253:3000/cash_advance_supabase.html?mode=requester&portal=local-requester`

The portal checks the Supabase profile role after login. A `requester` account
cannot open either staff link; a `finsec` account cannot open the Treasurer
link; and a `treasurer` account cannot open the FinSec link.

The local requester URL uses port `3000` only for serving the page. It must not
append `backend=local`; without that parameter the page writes to the same
Supabase project as the cloud requester and staff portal. `192.168.40.11` is
not a required address.

## Cash-advance flow

1. The requester signs in and submits a cash advance.
2. The request is saved in the shared Supabase database.
3. FinSec signs in to the staff URL and approves or rejects the request.
4. Treasurer signs in to the same staff URL and handles disbursement.
5. The requester submits the liquidation report and receipts.
6. FinSec reviews the liquidation; the completed record remains in Supabase.

The VLANs separate the roles and can be restricted by the MikroTik firewall,
but the application data is shared through Supabase—not through a local server.

## Network policy

- Allow outbound HTTPS (TCP 443) from VLANs 10, 20, and 30 to the cloud portal.
- Block unnecessary direct inter-VLAN access by default.
- Allow VLAN 30 to reach the local requester host on TCP 3000 only if other
  requester devices need to open its local URL.
- No port-forwarding to the Internet is needed.
- GitHub/Heroku deployment is an administrator/developer task; staff and
  requesters do not need VS Code, Node.js, npm, or GitHub on their laptops.

## Future option

A local server may be added later as a separate project, but it must not be
mixed with this cloud-only configuration unless the application is deliberately
changed to use a local backend and the server is available 24/7.
