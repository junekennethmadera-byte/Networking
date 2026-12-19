# Liquidation Flow

Cash advance and liquidation workflow for Requesters, Financial Secretary, and Treasurer.

See [WORKFLOW.md](WORKFLOW.md) for the role mapping, approval sequence, and
GitHub proof workflow.

## Cloud mode (recommended for VLAN 10 and VLAN 20)

The cloud deployment uses Heroku for the web application and Supabase for authentication, database, and document storage. The Treasurer and Financial Secretary work from the same staff portal; their Supabase roles determine which workflow actions are available.

Financial Secretary portal (VLAN 20):

```text
https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=finsec
```

Treasurer portal:

```text
https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=treasurer
```

Requester portal:

```text
https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=requester&portal=cloud-requester
```

Local requester portal (VLAN 30):

```text
http://192.168.30.253:3000/cash_advance_supabase.html?mode=requester&portal=local-requester
```

The FinSec link accepts only profiles with role `finsec`, the Treasurer link
accepts only `treasurer`, and the Requester link accepts only `requester`.

## Roles

- Financial Secretary: approve or reject cash advances and review liquidations.
- Treasurer: release approved funds and mark completed transactions as recorded.
- Requester: submit cash advances and liquidations.

Accounts are created in Supabase Authentication. Their roles are assigned in `public.profiles` as `finsec`, `treasurer`, or `requester`.

## Current network architecture

There are two requester entry points: a cloud requester on Heroku and a local
requester served from the requester laptop. Both use the same Supabase project,
so FinSec and Treasurer see both sets of requests. The local requester must not
use `backend=local`, because that selects a separate SQLite database. There is
no required VLAN 40 or `192.168.40.11` central server. See
[NETWORK_ARCHITECTURE.md](NETWORK_ARCHITECTURE.md) for the saved topology,
URLs, and workflow.

## Development

```powershell
npm run dev
```

The application uses the Supabase project configured in `public/cash_advance_supabase.html`. Never place a Supabase service-role key in the browser or commit one to GitHub.

