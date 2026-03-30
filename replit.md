# Terrain Smimou - Sports Field Reservation System

## Overview
A Node.js/Express web application for managing sports field reservations at "Terrain de Proximité de Smimou". Supports multiple languages (French, Arabic, English).

## Architecture
- **Backend**: Node.js with Express.js
- **Database**: SQLite via better-sqlite3 (terrain.db)
- **Templates**: EJS with express-ejs-layouts
- **Sessions**: express-session + connect-flash
- **Auth**: bcryptjs for password hashing

## Project Structure
```
server.js           # Main Express application (routes, DB, server)
translations.js     # Multi-language translation data (fr, en, ar)
views/              # EJS templates
  layout.ejs        # Base layout (navbar, footer, flash messages)
  index.ejs
  reservation.ejs
  planning.ejs
  admin_login.ejs
  admin_dashboard.ejs
  admin_new_reservation.ejs
  admin_settings.ejs
public/             # Static assets
package.json        # Node.js dependencies
terrain.db          # SQLite database (auto-created)
```

## Key Features
- Public: view upcoming reservations, monthly planning calendar with booking modal
- Admin: dashboard with filtering, CRUD reservations, manage time slots
- Multi-language: French (default), Arabic (RTL), English via /set_language/:lang

## Configuration
- **Port**: 5000 (host: 0.0.0.0)
- **Database**: SQLite at `terrain.db`
- **Secret Key**: from `SECRET_KEY` env var
- **Admin credentials**: username `admin`, password `berserker2005@`

## Dependencies
- express, express-session, connect-flash
- ejs, express-ejs-layouts
- bcryptjs
- better-sqlite3

## Running
Workflow `Start application` runs `node server.js` on port 5000.
