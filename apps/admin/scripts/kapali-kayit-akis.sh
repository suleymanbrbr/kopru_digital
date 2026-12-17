#!/usr/bin/env bash
# Kapali kayit (ADR 0012) gercek denemesi: admin Playwright akisi (kurum olustur, uye yonetimi, taklit), ardindan
# web akisi (davetli giris, kabul, kurum acma kapali). Stack onceden ayaktadir (api KURUM_ACMA=platform,
# GIRIS_IZIN_LISTESI=zorunlu, SMS_SAGLAYICI=demo; admin E2E_ADMIN_PORT, web E2E_WEB_PORT). Ortam degiskenleri
# icin bkz. e2e-gercek/kapali-kayit.spec.ts ve apps/web/e2e-gercek/kapali-kayit-akisi.spec.ts.
set -euo pipefail
KOK="$(cd "$(dirname "$0")/../../.." && pwd)"
(cd "$KOK/apps/admin" && pnpm exec playwright test --config playwright.gercek.config.ts e2e-gercek/kapali-kayit.spec.ts)
(cd "$KOK/apps/web" && E2E_WEB_PORT="${E2E_WEB_PORT:?}" pnpm exec playwright test --config playwright.gercek.config.ts e2e-gercek/kapali-kayit-akisi.spec.ts)
