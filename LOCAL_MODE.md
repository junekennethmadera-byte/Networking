# Local requester mode (shared Supabase)

The local requester is a second requester entry point. It may be served from
the requester laptop itself; it is not a central database server. The page must
use the shared Supabase backend so FinSec and Treasurer can see its records.
Do not append `backend=local`: that selects the separate SQLite fallback.

Start the portal on the local requester laptop from the project folder:

```powershell
$env:LOCAL_MODE='false'
$env:PORT='3000'
npm.cmd start
```

Then open this on the local requester laptop:

```text
http://localhost:3000/cash_advance_supabase.html?mode=requester&portal=local-requester
```

Other requester devices on the same allowed network can use:

```text
http://<local-requester-ip>:3000/cash_advance_supabase.html?mode=requester&portal=local-requester
```

FinSec and Treasurer continue using the Heroku staff URL. All three entry
points use the same Supabase project. See [NETWORK_ARCHITECTURE.md](NETWORK_ARCHITECTURE.md)
for the complete topology.

The browser uses the Supabase publishable key already configured in the app. Never put a Supabase service-role key in the browser or in the repository.
