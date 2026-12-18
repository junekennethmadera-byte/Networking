# Liquidation Flow

Cash advance and liquidation workflow for Requesters, Financial Secretary, and Treasurer.

## Cloud mode (recommended for VLAN 10 and VLAN 20)

The cloud deployment uses Heroku for the web application and Supabase for authentication, database, and document storage. The Treasurer and Financial Secretary work from the same staff portal; their Supabase roles determine which workflow actions are available.

Staff portal:

```text
https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=staff
```

Requester portal:

```text
https://liquidation-requester-jm-747aceb76ba7.herokuapp.com/cash_advance_supabase.html?mode=requester
```

## Run from GitHub on a Treasurer PC

Requires Node.js 22.5 or newer.

```powershell
git clone https://github.com/junekennethmadera-byte/Networking.git
cd Networking
npm install
$env:PORTAL_MODE='staff'
$env:LOCAL_MODE='false'
npm start
```

Open:

```text
http://localhost:3000/cash_advance_supabase.html?mode=staff
```

Log in with the Treasurer's Supabase account. Do not create a second database on the Treasurer PC when using cloud mode; the browser continues to use the shared Supabase project.

## Roles

- Financial Secretary: approve or reject cash advances and review liquidations.
- Treasurer: release approved funds and mark completed transactions as recorded.
- Requester: submit cash advances and liquidations.

Accounts are created in Supabase Authentication. Their roles are assigned in `public.profiles` as `finsec`, `treasurer`, or `requester`.

## Local network portal

The local server is a LAN host for the same Supabase-backed portal. Use the local server IP with `mode=requester` or `mode=staff`, without `backend=local`, so all roles see the same Supabase records.

See [LOCAL_MODE.md](LOCAL_MODE.md) for the local server and VLAN instructions.

## Development

```powershell
npm run dev
```

The application uses the Supabase project configured in `public/cash_advance_supabase.html`. Never place a Supabase service-role key in the browser or commit one to GitHub.
