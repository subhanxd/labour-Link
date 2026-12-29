# Labour Link

A website where customers in Pakistan can find, book and review local labourers.

- **Pages:** HTML, CSS and JavaScript (`public` folder)
- **Server:** Node.js with Express (`server.js` and `routes` folder)
- **Database:** PostgreSQL (`database/schema.sql`)

## How to run it

1. Install Node.js (version 22.2 or newer) from https://nodejs.org
2. Open a terminal in this `labour-link` folder.
3. The first time only, run `npm install`
4. Run `npm start`
5. Open http://localhost:3000 in your browser.

Press `Ctrl+C` in the terminal to stop it. Your data is saved for next time.

## Demo accounts

| Role | Email |
|---|---|
| Customer | customer@labourlink.test |
| Labourer | labourer@labourlink.test |
| Admin | admin@labourlink.test |

They all use the password written at the top of `seed.js` (`DEMO_PASSWORD`).

## The database

The project uses PGlite, which is PostgreSQL packaged so that it installs with
`npm install`. The data is stored in the `data` folder.

### Adding data

Use the website. Each action saves to a table:

| What you do | Table |
|---|---|
| Sign up | `users` (and `labourer_profiles`) |
| Book a worker | `bookings` |
| Send a price | `quotations` |
| Send a message | `messages` |
| Leave a review | `reviews` |
| Set working days | `availability` |
| Upload a document | `verification_requests` |
| Make a complaint | `complaints` |
| Add a service (admin) | `services` |

`notifications` and `sessions` are filled in automatically.

### Looking at the data

Log in as admin and open the **Database** tab.

### Using SQL

Stop the server first, then run for example:

```
npm run sql -- "SELECT full_name, role FROM users"
npm run sql -- "INSERT INTO services (name) VALUES ('Tiler')"
```

### Starting again with fresh demo data

Stop the server, then run `npm run reset`. This deletes everything you added.
It is a good idea to do this shortly before a presentation, so the demo dates are current.

### Using a separate PostgreSQL server (optional)

Create an empty database, then in PowerShell:

```
$env:DATABASE_URL = "postgres://USER:PASSWORD@localhost:5432/labourlink"
npm start
```

The tables are created automatically. This option has not been tested on a real PostgreSQL server.

## Sharing the project

Stop the server, then zip the folder without `node_modules`, `data` and `data.lock` (if it is there). The other person runs
`npm install` and then `npm start`, and gets fresh demo data.

## Putting it on the internet with Vercel

1. **GitHub** (https://github.com): create a private repository and upload everything in this
   folder except `node_modules`, `data` and `data.lock`.
2. **Vercel** (https://vercel.com): sign up with GitHub, choose Add New > Project and import
   the repository. Press Deploy. The pages open, but show an error until step 5.
3. **Database:** in the Vercel project open Storage, create a Neon database (free plan) and
   connect it to the project. Then open Settings > Environment Variables and check that
   `DATABASE_URL` is in the list.
4. On the same page add:
   - `ADMIN_EMAIL`: the email you want to log in with as admin
   - `ADMIN_PASSWORD`: a new password of at least 12 characters
5. Open Deployments and redeploy the latest one, so it uses the new settings.

Online, the demo logins do not work: the admin uses your own email and password, and the
sample workers and customers are only there to look at. The admin login is set the first
time the site opens with an empty database.

Render (https://render.com) also works: choose New > Blueprint. It uses `render.yaml` and
needs the same three settings.

## Tests

`npm test` checks the server using a temporary database, so your data is not touched.
