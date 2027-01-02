# Knight Hacks Dev Team Application

This is my application to the 2026–2027 Knight Hacks Dev Team. I’m Leonel Hernandez, and I built this interactive desktop as a public page in Blade using Next.js, React, TypeScript, and CSS Modules.

Select a planet to read about me, explore my projects, see my experience, or find out my reason for wanting to join Knight Hacks. The **Start** menu opens the same selections and the taskbar has links to my github, resume, and 

Try clicking the observatory in the lower right to close the roof and turn off the lights. Click it again to reopen it.

## Run the page locally

Use Node.js 24.22.1 or a newer 24.x release and pnpm 9.12.1. Run the commands from the **Forge repository root** with this PR checked out.

1. Install the workspace dependencies with `pnpm install`.
2. If you already have [Blade’s local environment](../../../../../docs/GETTING-STARTED.md) configured, run `pnpm dev:blade`. Otherwise, use the [PowerShell preview](#preview-without-a-blade-env-file) below.
3. Open [http://localhost:3000/leonel-hernandez](http://localhost:3000/leonel-hernandez) directly. You should see four planets orbiting the sun with all windows closed.
4. Select any of the **planets** to learn more about me.

Keep the terminal open while editing. Save changes to `solar-system.tsx` or `space.module.css` to see them in the browser. Press **Ctrl+C** to stop the server.

## Preview without a Blade .env file

Blade’s shared providers validate environment variables even on this public page. For a page-only preview, open a fresh PowerShell terminal at the repository root after installing dependencies. These placeholders last for the terminal session and do not provide access to live services.

```powershell
$env:BLADE_URL = "http://localhost:3000"
$env:NEXT_PUBLIC_BLADE_URL = "http://localhost:3000"
$env:DATABASE_URL = "postgresql://127.0.0.1:1/unused"
$env:MINIO_ENDPOINT = "127.0.0.1"
$env:MINIO_ACCESS_KEY = "unused"
$env:MINIO_SECRET_KEY = "unused"
$env:DISCORD_CLIENT_ID = "unused"
$env:DISCORD_CLIENT_SECRET = "unused"
$env:STRIPE_SECRET_WEBHOOK_KEY = "unused"
$env:NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = "pk_test_unused"

Set-Location apps/blade
node ../../node_modules/next/dist/bin/next dev --hostname localhost --port 3000
```

Go directly to [the application page](http://localhost:3000/leonel-hernandez). The Blade homepage at `/` loads additional services and can report **Invalid environment variables** with these placeholders. For the full app, follow [Forge’s setup guide](../../../../../docs/GETTING-STARTED.md).
