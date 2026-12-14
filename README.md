# AI IMPOSTER — Spot The Imposter

A real-time multiplayer event quiz arena built for live audiences (~30+ concurrent players on phones/laptops) with a separate **Big Screen Display**, **Admin Control Console**, and **Participant Platform**.

## Features & Game Flow

- **3 Dedicated Screens**:
  1. **Participant Platform (`/`)** — Mobile-first profile creation (Agent Name + Emblem), live synced answer buttons, streak tracking, qualification alerts, and Finale spectator mode.
  2. **Big Screen Projector Display (`/screen`)** — 16:9 stage view with QR code & LAN URL for instant joining, high-res visual frames, countdown timer ring, vote breakdown reveals, Top 4/5 cutoff board, and 1st & 2nd Place Winners Podium.
  3. **Admin Control Console (`/admin`)** — PIN-protected host dashboard (`ADMIN_PIN`, default `admin123`) with dynamic live leaderboard after every question, question/image uploader, anti-pattern shuffling, and game settings.

- **4-Round Format**:
  - **Round 1**: 4 visual challenges — choose whether each displayed picture is **AI Imposter** or **Human Art**.
  - **Round 2**: 2-Pic Showdown — choose the AI image from 2 visuals (1 real art, 1 AI).
  - **Round 3**: 4-Pic Challenge — spot the 1 AI image among 4 visuals.
  - **Qualification Cut**: Dynamic leaderboard highlights the **Top 4 or Top 5** eligible agents to advance.
  - **Round 4 (Grand Finale)**: Only the qualified finalists compete under **30 seconds** per picture to determine **1st Place** and **2nd Place**.

- **Zero-Pattern Anti-Cheat**:
  - Uploaded images are saved with anonymized UUID filenames (no clues in URLs).
  - Round 2 & Round 3 image slots (`A/B` and `A/B/C/D`) are cryptographically shuffled (`crypto.randomInt`) every time a question starts.
  - Correct answers are never sent to participant devices or the Big Screen until the host clicks **Reveal**.

## Running Locally for an Event

1. Build the frontend:
   ```bash
   npm run build
   ```
2. Start the arena server:
   ```bash
   npm start
   ```
   *(Optional custom PIN/Port in PowerShell: `$env:ADMIN_PIN="yourpin"; $env:PORT=3000; npm start`)*
3. Open:
   - **Admin Console**: `http://localhost:3000/admin`
   - **Big Screen (Projector)**: `http://localhost:3000/screen`
   - **Participants**: Scan the QR code shown on `/screen` (or open the LAN URL displayed on the Big Screen).
