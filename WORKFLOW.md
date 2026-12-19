# Liquidation Flow Workflow

This document is the proof-of-workflow reference for the GitHub repository.
The cloud requester and local requester use the same Supabase project, so every
cash advance follows one shared approval chain.

## System and network workflow

```text
Local Requester (VLAN 30) ──┐
                            │  HTTP to local portal host
FinSec PC (VLAN 20) ────────┼── MikroTik inter-VLAN routing ──┐
Treasurer PC (VLAN 10/40) ──┘                                  │
Cloud Requester ───── Internet/HTTPS ──────────────────────────┤
                                                               v
                                                     Heroku portal
                                                               |
                                                               v
                                                     Supabase Auth
                                                     Supabase Database
                                                     Supabase Storage
```

The local portal is only an entry point. It uses `LOCAL_MODE=false`, so local
and cloud requesters write to the same Supabase records. The local server does
not maintain a second workflow database.

### Network path used in the tested setup

| Device/role | Address | Network purpose |
|---|---|---|
| MikroTik VLAN 20 gateway | `192.168.20.1/24` | Financial Secretary network |
| FinSec ASUS laptop | `192.168.20.254/24` | Opens the FinSec portal |
| MikroTik VLAN 30 gateway | `192.168.30.1/24` | Requester network |
| Local requester laptop | `192.168.30.253/24` | Opens the local requester portal |
| MikroTik VLAN 40 gateway | `192.168.40.1/24` | Local portal/server network |
| Local portal host | `192.168.40.11/24` | Runs the Node portal on TCP 3000 |

For the local path, the browser connects to
`http://192.168.40.11:3000`; the MikroTik must allow TCP 3000 from the required
VLAN to the portal host. The application still saves the request in Supabase.

## Role workflow

```text
Portal URL mode + Supabase login
              |
              v
        Read public.profiles.role
              |
       +------+-------+----------------+
       |              |                |
   requester        finsec          treasurer
       |              |                |
 Submit request   Approve/reject   Release funds
                  cash advance     and record voucher
```

The portal rejects a session when the account role does not match the link
mode. VLAN separation controls network reachability; Supabase role validation
controls application access.

## Portal mapping

| User | Network | Portal |
|---|---|---|
| Treasurer | VLAN 10 | `mode=treasurer` |
| Financial Secretary | VLAN 20 | `mode=finsec` |
| Local Requester | VLAN 30 | `mode=requester&portal=local-requester` |
| Cloud Requester | Internet/Heroku | `mode=requester&portal=cloud-requester` |

Each portal checks the authenticated user's `public.profiles.role` after login.
The role must match the portal mode before the dashboard is displayed.

## Cash advance sequence

```text
Requester submits cash advance
        |
        v
Supabase: pending_finsec_approval
        |
        v
FinSec approves or rejects
        |
        v
Supabase: approved_for_disbursement
        |
        v
Treasurer releases funds
        |
        v
Supabase: unliquidated_cash_advance
        |
        v
Requester uploads liquidation report and receipts
        |
        v
Supabase: for_liquidation_approval
        |
        v
FinSec approves liquidation
        |
        v
Treasurer records the completed voucher
        |
        v
Supabase: for_voucher_recorded / liquidated
```

## Shared-data rule

The local requester is only a local entry point. It must run with
`LOCAL_MODE=false` and must not use `backend=local`; otherwise it uses the
legacy SQLite fallback and its records will not appear in the cloud staff
portals.

## GitHub proof

Every push to `develop` runs the workflow in
[`.github/workflows/ci.yml`](.github/workflows/ci.yml). The check installs the
locked dependencies, validates the Node server syntax, and verifies the
required portal and workflow files are present.
