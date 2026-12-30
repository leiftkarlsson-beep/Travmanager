# TravManager – extern produktionskandidat, 2026-12-30

**INTE GODKÄNT FÖR SKARP KUNDDRIFT.** Källan är den privata Sites-versionen 27 (commit 13d8ab9bb3076c7c10a00a97c21254e956b20482). Privat Sites-kod och data har inte ändrats. Kandidaten inkluderar korrigering av typkontroll för e-postsvaret och D1-bindningen vid Quickpay-callback. GitHub Actions-filen verifierar enbart bygg/test, utan deploykommando.

## Genomfört lokalt
- Installerat låsta beroenden med befintligt npm-arbetsflöde.
- 18 befintliga funktionstester och tre integrationsprov med syntetiska/mockade anrop passerade. Ingen skarp betalning eller e-post skickades.
- TypeScript-kontroll passerade efter två kodkorrigeringar (tre diagnostikfel).
- Bygg passerade.
- Wrangler 4.92.0 `deploy --dry-run` passerade med tillfällig konfiguration och syntaktiskt giltiga låtsas-ID:n (ingen uppladdning eller resursändring). Första försöket underkändes på exempelkonfigurationens R2-platshållare. Wrangler varnade även för `run_worker_first` utan explicit asset binding; verifiera att alla statiska resurser fungerar genom den externa gatewayn innan någon kundtrafik.

## Nästa steg, i denna ordning
1. Anslut ditt GitHub-konto. Skapa eller välj en **privat** repository och lägg in den korrigerade koden. Ingen incheckning av .env, .dev.vars, lösenord, hemligheter eller produktionsdata. Kontrollera att GitHub Actions är grön. Workflow-filen har inte körts i GitHub här.
2. Logga in i eget Cloudflare-konto i kompatibel Linuxmiljö/WSL 2 eller Windows 11. Skapa separata D1- och R2-resurser för staging och produktion. Besluta om data ska startas tom eller migreras med rätt backup, behörighet och identitetsmappning. Ingen testdata raderas automatiskt.
3. Välj och implementera extern identitetsgateway (nuvarande kod använder ChatGPT-verifierad identitet som förutsättning för registrering, login och lösenordsåterställning; porteringen är inte färdig). Den externa spärren ska bevaras, med BANGZ_EXTERNAL_DEPLOYMENT=true och unik BANGZ_GATEWAY_SECRET som aldrig lämnas ut till klienten. Gatewayn måste sanera klientgenererade identitetsheaders och hantera de faktiska in-/utloggningsvägarna. Skapa inte en publik origin som går att nå förbi gatewayn.
4. Fyll i egna D1-/R2-resurser i en kopia av wrangler.production.example.jsonc, separat konfiguration för staging och produktion. Befintliga exempelvärden är inte verkliga ID:n. Bevara TM_TEST_MODE=true i staging och under verifiering. Bekräfta Worker-namn och domän. Schemafilerna finns i drizzle och ska provmigreras i ordning. Anpassa konfigurationen för migrationsmappen (migrations_dir: drizzle) vid behov. Säkerhetskopiera före fjärrmigrering.
5. Konfigurera e-post och hemligheter i Cloudflare Secrets, inte i GitHub-filer eller denna guide: APP_PASSWORD_PEPPER, TM_ADMIN_EMAIL (ej hemlig), Resend-nycklar, RESEND_WEBHOOK_SECRET m.fl. Verifiera domän, SPF/DKIM och Strato-brevlåda. Vid migrering av befintligt konto måste autentisering och krypterad data hanteras korrekt; rotera inte pepper utan migrationsplan.
6. Verifiera Quickpay/Swish Handel-avtal, konto-ID, merchant-ID, Swish-nummer och produktionsdomän. Registrera callback på rätt HTTPS-domän, testa signaturer, dubbletter, fel belopp, avbrott och återbetalning. Varken testtransaktioner eller browserredirect får ge skarp licens. Använd först kontrollerad staging och godkänd provtransaktion efter avtal. Inget realt betalningsflöde aktiverat här.
7. Slutgodkänn policys med faktisk data- och betalningshantering. Sök och rensa kundvända utkast/testreferenser först efter faktiska godkännanden; behåll provsviter. Nuvarande app har synliga test- och utkasttexter, vilket är en lanseringsblockerare.
8. Besluta go/no-go först efter komplett extern acceptans. Testa inloggning, återställning, stallisolering, licenspaket, ägarportal, R2-media, hästregister, domän/TLS, backup/återställning samt leverans av e-post. Svensk Travsport Race Data API måste ha godkänt avtal eller förbli manuellt/testläge.

Officiella guider:
- https://developers.cloudflare.com/workers/ci-cd/builds/
- https://developers.cloudflare.com/workers/wrangler/install-and-update/
- https://developers.cloudflare.com/workers/wrangler/commands/d1/
- https://developers.cloudflare.com/workers/configuration/secrets/

**Arbetsyta:** i Bangz driftsättningsportal, registrera externa kontoåtkomster, policygodkännanden och avtal som kvarvarande. Gör ingen produktionsdeploy med den här kandidaten förrän identitetsgateway, resurskonfiguration och säkerhetsprov är godkända.
