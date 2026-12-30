# Quickpay · Swish Handel

Bank: Handelsbanken eller Swedbank. Samma v10-adapter som Controller AI-principen: serverägd order, Quickpay POST /payments, PUT /payments/{id}/link med SEK och endast Swish, HTTPS-länk, säker GET /payments/{id}, kontroll av order, belopp, handlare, Swish, test_flagga, status och återbetalningar. Ingen kredit läggs till på grund av en webbläsarredirect.

## Miljövariabler (värden visas inte och har inte ändrats)

- `TM_QUICKPAY_API_KEY`: säker API-nyckel; befintlig lokal QUICKPAY_API_KEY används om den finns.
- `TM_QUICKPAY_MERCHANT_ID`: lokalt Merchant-ID; befintlig QUICKPAY_MERCHANT_ID används om den finns.
- `TM_SWISH_BANK`: handelsbanken eller swedbank.
- `TM_SWISH_NUMBER`: verkligt Swish Handel-nummer från banken.
- `TM_BASE_URL`: appens HTTPS-adress, om tillämpligt.

Den gamla betalningsadaptern är ersatt. Befintliga paket, prisögonblicksbild i öre, stall, licensdagar, kvittokö och gratiskonton är oförändrade. TM_TEST_MODE=true behåller testläget. För skarp drift krävs dessutom TM_BASE_URL. Endast verifierad capture aktiverar licens (striktare än Controller AI). Vid osäkert POST-svar reserveras ordern för manuell avstämning.

## Kontroll
Adminpanelen erbjuder simulerat adaptertest och en separat skrivskyddad API-anslutningskontroll. API-kontroll bekräftar inte att Swish Handel är aktiverat. Verklig bankprovisionering, Quickpay-avtal och provtransaktion måste verifieras före skarp drift. Ingen riktig transaktion skapas vid det simulerade testet.

Officiell dokumentation: https://quickpay.net/se/payment-methods/swish/ ; https://learn.quickpay.net/tech-talk/payments/link/ ; https://learn.quickpay.net/tech-talk/guides/payments/
