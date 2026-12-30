# TravManager: isolerad Cloudflare-testmiljö

Testmiljön använder Cloudflare Access som identitetskälla. Detta är inte ett
godkännande för skarp drift. Ingen betalning, e-post eller produktionsdomän
aktiveras genom byggskriptet.

1. Skapa en separat D1-databas och en privat R2-bucket. Byggvariabeln
   `TM_D1_DATABASE_ID` innehåller D1-databasens UUID. Bucketnamnet är som
   standard `bangz-travmanager-staging`.
2. Skapa en Access-applikation för den avsedda testadressen. Använd en
   uttrycklig tillåtelselista med testpersoner, aldrig en generell bypass.
   Dokumentera teamets HTTPS-adress och applikationens Audience (AUD) Tag.
3. Ange byggvariablerna `TM_ACCESS_TEAM_DOMAIN` (t.ex.
   `https://mitt-team.cloudflareaccess.com`) och `TM_ACCESS_AUD` med
   applikationens AUD. Ange båda eller ingen. ID:n är inte API-nycklar.
4. Bygg med `npm run build && node scripts/generate-staging-config.mjs`.
   Testkonfigurationen har ingen publik workers.dev-adress, inga routes och
   inga skarpa betalningar. Aktivera inte en adress förrän Access är kopplat
   till rätt mål och negativa åtkomstprov har godkänts.
5. Migrera endast den separata testdatabasen efter kontroll av samtliga
   migrationsfiler. Sätt ett unikt APP_PASSWORD_PEPPER som Worker Secret;
   konfigurera TM_ADMIN_EMAIL separat. Lägg aldrig hemligheter i GitHub.
6. Verifiera signerad identitet, avvisade/utgångna tokens, rätt AUD, att
   oinloggade nekas och att två teststall inte kan läsa varandras data.
   Kontrollera även att återställning, utloggning och ägarroller fungerar.

Access-token verifieras i Workern mot det konfigurerade teamets publika
nycklar. Klientens identitetsheaders ersätts med verifierade värden. En
ofullständig Access-konfiguration ger nekad åtkomst. Den äldre betrodda
gatewayn stöds fortfarande om Access inte är konfigurerat.

Referens: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
