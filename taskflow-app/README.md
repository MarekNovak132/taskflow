# TaskFlow — týmová správa projektů a úkolů

Interní nástroj inspirovaný Asanou: projekty, úkoly (nástěnka / seznam / kalendář),
podúkoly s termíny a přiřazením, komentáře, přílohy, šablony projektů, dokumentace,
AI zápisy ze schůzek a osobní dashboardy pro každého člena týmu.

## Režimy fungování

| Režim | Kdy | Co to znamená |
|---|---|---|
| **Demo** | Bez `DATABASE_URL` | Aplikace funguje hned, data se ukládají jen v prohlížeči každého uživatele. |
| **Týmový** | S `DATABASE_URL` | Sdílená Postgres databáze — všichni členové vidí stejná data, přihlášení přes serverové session. |

Aplikace režim pozná sama (endpoint `/api/health`). Žádná změna kódu není potřeba.

## Zprovoznění týmového režimu (5 minut)

1. **Založte Postgres databázi zdarma na [neon.tech](https://neon.tech)**
   - Sign up → Create project → zkopírujte **Connection string**
     (vypadá jako `postgresql://user:pass@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`)
2. **Ve Vercelu**: projekt → Settings → Environment Variables → přidejte:
   - `DATABASE_URL` = connection string z Neonu
3. **Redeploy** (Deployments → ⋯ → Redeploy)

Tabulky si aplikace vytvoří sama při prvním požadavku. Přihlaste se e-mailem —
účet se založí automaticky.

## AI zápisy ze schůzek (volitelné)

Sekce Schůzky umí z přepisu vytvořit zápis a navrhnout úkoly k importu.
Vyžaduje Anthropic API klíč:

- Environment Variables → `ANTHROPIC_API_KEY` = klíč z [console.anthropic.com](https://console.anthropic.com)
- Redeploy

Bez klíče vše ostatní funguje; tlačítko AI zobrazí návod.

## Lokální vývoj

```bash
npm install
DATABASE_URL="postgresql://..." npm run dev   # nebo bez DATABASE_URL pro demo režim
```

## Poznámky k Fázi 1 (a co je plán dál)

- **Přihlášení** je e-mailem bez hesla (server session). Odděluje pohledy uživatelů,
  ale neslouží jako bezpečnostní ochrana — kdokoli znající e-mail kolegy se za něj může
  přihlásit. Fáze 2 přidá ověření magic linkem (Resend).
- **Souběžné úpravy**: stav workspace se ukládá jako celek (last-write-wins) a obnovuje se
  při návratu do okna + každých 30 s. Pro malý tým OK; Fáze 2 přejde na
  normalizované tabulky per-úkol.
- **Přílohy** se ukládají do databáze s limitem ~3 MB na soubor; větší soubory vkládejte
  jako odkaz. Fáze 2: Vercel Blob bez limitu.
- **Mikrofon** pro diktát schůzek na nasazené doméně funguje (Chrome), na rozdíl od
  sandboxu artefaktu.

## Struktura

```
app/
  page.jsx                  – vstupní stránka (renderuje klientskou aplikaci)
  layout.jsx
  api/
    health/                 – detekce režimu (db ano/ne)
    auth/login|logout|me/   – e-mailové přihlášení, session cookie
    kv/[key]/               – úložiště stavu a příloh (Postgres)
    ai/                     – proxy na Anthropic API (zápisy ze schůzek)
components/TaskFlowApp.jsx  – celá aplikace (UI)
lib/db.js, lib/auth.js      – Neon klient, schéma, session
```
