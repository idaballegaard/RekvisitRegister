# RekvisitRegister

## MongoDB Atlas

Backend forbinder til MongoDB via værdier i `backend/.env`.

1. I Atlas skal du oprette en databasebruger under **Database Access** og tillade din udviklingsmaskines IP-adresse under **Network Access**.
2. Vælg **Connect** og derefter **Drivers** for at hente connection string til Node.js.
3. Kopiér `backend/.env.example` til `backend/.env`. Indsæt Atlas-connection string i `MONGODB_URI`, og angiv databasenavnet i `MONGODB_DB_NAME`.
4. Hvis databasebrugerens adgangskode indeholder specialtegn, skal de URL-encodes i connection stringen. Del eller commit ikke `backend/.env`.
5. Start backend med `npm --prefix backend run start-dev`. Når terminalen melder, at den er forbundet, kan du kontrollere forbindelsen på `http://localhost:3000/health`.

Et vellykket health-check svarer med `{"status":"ok","database":"connected"}`.
Reservationer, sletning af rekvisitter, afgørelser og aflevering af lån, brugeroprettelse og oprettelse af den første administrator bruger MongoDB-transaktioner, så databasen skal understøtte transaktioner (for eksempel MongoDB Atlas eller en lokal replica set). Godkendte lån og reservationer for samme rekvisit kan ikke overlappe, heller ikke på start- eller slutdagen. Når lånerforeningens foreningsansvarlige markerer et godkendt lån som afleveret, frigives rekvisitten straks uden bekræftelse fra ejerforeningen.

Lånerforeningens foreningsansvarlige og rekvisitansvarlige kan annullere lån, som afventer svar eller er godkendt. Ved annullering af et godkendt lån frigives rekvisitten straks.

Rekvisitter med lån, der afventer svar eller er godkendt, kan ikke slettes. Ved sletning af en rekvisit med afsluttede lån gemmes dens aktuelle navn på lånene, så historikken fortsat kan vises. Sletning og lagring af navnene sker i en MongoDB-transaktion.

## Projektoversigt

Foreningsansvarlige og rekvisitansvarlige kan se deres egen forenings projekter i adminpanelet. Backend læser `projects` via `GET /associations/current/projects` og filtrerer efter foreningen i brugerens login. Fanerne bruger de gemte statusser `Aktivt` og `Afsluttet`; slutdatoen ændrer ikke status automatisk. Aktive projekter med passeret slutdato markeres i oversigten, så en bruger kan vælge at afslutte dem. Ugyldige projektoplysninger vises som en fejl.

Begge roller kan oprette og redigere projekter med navn, valgfri beskrivelse og start- og slutdato. Backend validerer oplysningerne og gemmer nye projekter i brugerens egen forening med status `Aktivt` og brugerens id som `createdBy`. Fra oversigten kan begge roller åbne projektsiden og her se oplysningerne samt redigere eller afslutte projektet. Redigering er mulig for både aktive og afsluttede projekter og ændrer ikke deres status eller oprettelsesoplysninger. Begge roller kan afslutte aktive projekter og genaktivere afsluttede projekter efter bekræftelse. Genaktivering ændrer ikke projektperioden, rekvisitlisten, reservationer eller lån, men gør det igen muligt at tilføje rekvisitter og reservationer. Hvis en lagring ikke kan bekræftes, bør projektet kontrolleres før et nyt forsøg.

Når et projekt afsluttes, bevares rekvisitlisten, projektreservationer, lån og låneanmodninger uændret. Der kan ikke tilføjes nye rekvisitter eller reservationer til et afsluttet projekt. Efterfølgende redigering af projektperioden eller fjernelse af en rekvisit kan stadig påvirke projektreservationer som beskrevet nedenfor.

Fra en rekvisits detaljeside under Egne rekvisitter kan de to roller tilføje den til et aktivt projekts rekvisitliste. Tilføjelse alene opretter ingen reservation. Fra projektsiden eller rekvisittens detaljeside kan rekvisitten derefter reserveres til projektet i hele projektperioden. Reservationen kontrolleres mod øvrige reservationer og godkendte lån. På projektlisten kan begge roller efter bekræftelse fjerne projektets reservation uden at fjerne rekvisitten fra listen; det gælder også afsluttede projekter. Når projektperioden ændres, opdateres projektets reservationer atomisk; ændringen afvises, hvis en rekvisit ikke er ledig i den nye periode. Begge roller kan fjerne en rekvisit fra et aktivt eller afsluttet projekts liste efter bekræftelse; projektets eventuelle reservation for rekvisitten fjernes samtidig, men rekvisitten, andre reservationer og lån ændres ikke. Hvis rekvisitten slettes fra registret, bevares dens seneste navn på projektlisten og markeres som slettet. Ved backend-opstart oprettes indekser på `projectProps` og et unikt indeks for projektreservationer i den konfigurerede database.

Projektlisten viser rekvisitterne som kort med deres aktuelle beskrivelse og første billede, når et billede findes. Kort for eksisterende rekvisitter åbner deres detaljeside; slettede rekvisitter vises med deres gemte navn og en slettemarkering.

Foreningsansvarlige og rekvisitansvarlige kan valgfrit vælge et aktivt projekt i låneformularen; låneanmodningen kan også sendes uden projekt. Backend understøtter `projectId` ved `POST /props/:propId/loans` for roller med tilladelse til at ændre projekter. Projektet skal være aktivt og tilhøre lånerforeningen. Lånet og projektlisten opdateres i samme transaktion, og låneperioden er uafhængig af projektperioden. Et projekt kan højst have ét ventende eller godkendt lån pr. rekvisit; efter afvisning, annullering eller aflevering kan en ny anmodning oprettes. Projektlisten viser låneperioden og status for det aktive eller seneste tilknyttede lån. Ældre data med flere aktive lån markeres særskilt og kan ses under Lån. Fjernelse fra projektlisten fjerner projektkoblingen fra lånene, men ændrer ikke lånene eller deres status.

Efter afsendelse bekræfter detaljesiden, at anmodningen er sendt og afventer ejerforeningens behandling. Brugeren kan valgfrit sende en ny, separat låneanmodning uden at ændre den første.

Under Lån ser lånerforeningen projektnavnet på projektkoblede lån i både oversigten og lånedetaljerne. Oversigten kan filtreres efter aktive og afsluttede projekter eller lån uden projekt; som standard vises alle lån. Filteret ændrer ikke lånene og gælder ikke udlån. Navnet følger projektets aktuelle navn og vises ikke for ejerforeningen. Fjernes projektkoblingen, vises navnet ikke længere på lånet.

## Første bruger og forening

Tilføj disse værdier til din lokale `backend/.env` med foreningens navn og den første foreningsansvarliges oplysninger:

```env
INITIAL_ASSOCIATION_NAME=Esbjerg Amatørteater Råd
INITIAL_ADMIN_FIRST_NAME=Fornavn
INITIAL_ADMIN_LAST_NAME=Efternavn
INITIAL_ADMIN_USERNAME=admin
INITIAL_ADMIN_EMAIL=admin@example.dk
INITIAL_ADMIN_PASSWORD=brug-en-unik-adgangssætning-på-mindst-12-tegn
```

Kør derefter `npm --prefix backend run bootstrap:admin` én gang. Scriptet opretter foreningen og den første bruger i en transaktion. Det stopper, hvis databasen allerede indeholder en forening eller en bruger. E-mail er påkrævet, trimmes og gemmes med små bogstaver. E-mailadresser skal være unikke inden for kontotypen (almindelig bruger eller superadmin), men samme adresse må bruges på en almindelig konto og en separat superadmin-konto. Backend opretter de tilsvarende unikke indeks ved opstart, migrerer det tidligere globale e-mailindeks og stopper med en fejl, hvis der findes dubletter inden for samme kontotype. Adgangskoden gemmes som bcrypt-hash; brugernavne normaliseres til små bogstaver og skal være globalt unikke. Ved glemt adgangskode skal brugernavn og e-mailadresse begge indtastes; nulstillingslinket udstedes kun til den konto, hvor begge oplysninger matcher. Fjern `INITIAL_ADMIN_PASSWORD` og de øvrige `INITIAL_ADMIN_*`-værdier fra `.env`, når oprettelsen er gennemført.

Brugerens dokument indeholder `firstName`, `lastName`, `userName`, `email`, `passwordHash`, `role` og `associationId`. Superadmins har `associationId: null`; øvrige brugere skal have en gyldig foreningstilknytning. En konto er aktiv, når `disabledAt` mangler. Foreninger er aktive, når deres `disabledAt` mangler. Deaktivering og spærring bevarer data og historik. Status kontrolleres ved login og på hver autentificeret API-forespørgsel, så aktive sessioner straks mister adgang. E-mail kan ses og opdateres på profilsiden. Adgangskoden skal være gemt som bcrypt-hash; en adgangskode indsat som almindelig tekst kan ikke bruges til login. De interne roller er `associationAdmin`, `propManager`, `searchUser` og `superAdmin`. Superadmin får en særskilt `managePlatform`-rettighed samt adgang til den almindelige, skrivebeskyttede rekvisit- og foreningssøgning, men ikke til foreningsadministration eller private beskeder. Rolle-rettighederne er defineret i `backend/src/models/user.model.ts`.

Opret den første superadmin i en interaktiv terminal med `npm --prefix backend run bootstrap:superadmin`. Kontrollér først, at `MONGODB_URI` og `MONGODB_DB_NAME` i `backend/.env` peger på den rigtige database. Scriptet viser databaseværten, skjuler adgangskoden under indtastning og kræver en bekræftelse før oprettelse. Det afviser yderligere bootstrap, hvis en superadmin allerede findes. Oprettelsen opretter ikke en forening; yderligere superadmins skal senere oprettes via platformadministration.

Platformadministrationens API er kun tilgængelig med superadminens `managePlatform`-rettighed: `GET/POST /platform/associations` viser og opretter foreninger, `PATCH /platform/associations/:associationId/status` deaktiverer eller genaktiverer dem, `POST /platform/associations/:associationId/admins` opretter en foreningsansvarlig og sender en invitation, `GET /platform/users` viser brugere på tværs af foreninger, og `PATCH /platform/users/:userId/status` spærrer eller genaktiverer brugere. Status sendes som `{ "status": "active" }` eller `{ "status": "disabled" }`. Foreninger og brugere slettes ikke permanent via platform-API'et; statusændringer bevarer historik og tilknyttede data. Deaktiverede foreningers rekvisitter skjules fra den offentlige søgning, og de kan ikke modtage nye låneanmodninger. API'et kan ses i Swagger under `/api-docs`.

Søgebrugere kan søge i registret og se rekvisitdetaljer og foreningsoversigten, men kan ikke oprette låneanmodninger eller tilgå adminpanelet. Nye låneanmodninger gemmer brugerens id i `requestedByUserId`. Lånedetaljerne viser anmoderens aktuelle navn, hvis kontoen stadig findes i lånerforeningen. For ældre lån eller utilgængelige konti vises navnet som ikke tilgængeligt; eksisterende lån ændres ikke.

### Foreningsansvarlig til en eksisterende forening

Kontrollér først, at `MONGODB_URI` og `MONGODB_DB_NAME` i `backend/.env` peger på den ønskede Atlas-database. Kør i en interaktiv terminal:

```sh
npm --prefix backend run create:association-admin
```

Scriptet viser server og databasenavn og beder om bekræftelse før forbindelsen. Forbindelsen kan oprette manglende databaseindekser. Vælg derefter foreningen ved hjælp af dens id, indtast brugerens oplysninger og bekræft oprettelsen. Adgangskoden indtastes to gange uden at blive vist og gemmes kun som bcrypt-hash; den skal være 12–72 UTF-8 bytes. Brugernavn skal være globalt unikt, og e-mail skal være unik blandt almindelige konti; en superadmin kan bruge samme e-mailadresse. Gentag kommandoen for hver bruger. E-mailen er ikke bekræftet automatisk; brugeren kan bekræfte den på profilsiden. Del ikke adgangskoder eller databaseforbindelsen.

## Foreningsoversigt

Indloggede brugere kan åbne **Teaterforeninger** i navigationen eller **Find din forening** i footeren. Oversigten henter foreningernes kontaktoplysninger og tilknyttede lageradresser fra den konfigurerede database. Manglende kontaktoplysninger og foreninger uden lageradresser vises særskilt. Lageradresser kan foldes ud for hver forening. Foreningslisten til søgefilteret returnerer fortsat kun id og navn.

På forsiden opdateres rekvisitsøgningen automatisk, når brugeren har angivet et søgeord eller valgt en forening. Søgeord kan højst være 100 tegn. Søgningen afventer en kort skrivepause og, hvis der angives datoer, en gyldig fra- og til-dato. En besked forklarer, hvis søgningen afventer en gyldig datoperiode. Knappen **Søg** kan fortsat bruges til at søge med det samme, og **Nulstil** vender tilbage til de seneste rekvisitter.

Søgningen bevares, når brugeren åbner en rekvisits detaljeside og vender tilbage til forsiden. Ved navigation til andre sider eller logout nulstilles søgningen.

Søgeordet matches uden forskel på store og små bogstaver. Det kan matche en del af rekvisittens navn eller beskrivelse, men skal svare til et helt tag for at give et tagmatch. For eksempel matcher “bord” ikke tagget “borddækning”.

Hvis login er udløbet under en søgning, sendes brugeren til login. Et forsinket svar fra en tidligere session logger ikke en ny session ud.

Hvis en lagerreference er ugyldig eller peger på en manglende eller ugyldig adresse, vises de øvrige oplysninger fortsat, og oversigten advarer ved den berørte forening. Backend logger forenings-id og lageradresse-id, når det findes, så dataene kan rettes.

Ugyldige kontaktoplysninger skjules, mens eventuelle gyldige kontaktfelter og den øvrige oversigt fortsat vises. Den berørte forening markeres med en advarsel, og backend logger foreningens id. En forening uden kontaktperson vises fortsat med “Ikke oplyst”.

Hvis et foreningsnavn mangler eller er ugyldigt, vises foreningen stadig med teksten “Foreningens navn er ikke tilgængeligt”. Backend logger foreningens id, så navnet kan rettes i databasen.

## Login

Sæt `AUTH_TOKEN_SECRET` i `backend/.env` til en tilfældig hemmelighed på mindst 32 bytes. Du kan generere en med `openssl rand -base64 32`. Hold værdien hemmelig, og skift den ikke, mens aktive tokens stadig skal virke. Login-endpointet accepterer JSON med `userName` og `password`:

Glemt adgangskode bruger SMTP. Sæt `FRONTEND_BASE_URL` til webappens offentlige URL, og udfyld `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` og `SMTP_FROM` i `backend/.env`. Brug SMTP-udbyderens app-adgangskode/API-adgangskode, ikke en personlig konto-adgangskode. Værdierne fra `.env.example` er kun eksempler; funktionen kan ikke sende mails, før SMTP er konfigureret. Lokalt skal `FRONTEND_BASE_URL` pege på Vite-adressen (typisk `http://localhost:5173`, eller `http://localhost:5174` hvis Vite vælger den port).

Start backend lokalt med `npm --prefix backend run start-dev`, og åbn `http://localhost:3000/api-docs` for Swagger UI. Brug `POST /auth/login` med brugerens almindelige adgangskode (ikke bcrypt-hashen) for at prøve login mod den konfigurerede database. Klik **Authorize** og indsæt `accessToken`-værdien fra svaret for derefter at prøve `GET /auth/me`. Swagger UI er kun aktiveret uden for `NODE_ENV=production`. Brug kun testkonti til manuel afprøvning, og del ikke tokens.

```http
POST /auth/login
Content-Type: application/json

{"userName":"admin","password":"din-adgangskode"}
```

Et vellykket svar indeholder et bearer-token, der udløber efter 15 minutter, og brugerens ikke-følsomme profil. Login er begrænset til 10 forsøg pr. IP-adresse pr. 15 minutter. Send tokenet i `Authorization: Bearer <token>`-headeren til `GET /auth/me` for at hente den autentificerede profil.

Beskyttede API-ruter skal bruge `requireAuthentication`. Ruter, der kræver en bestemt rettighed, skal også bruge `requirePermission` fra `backend/src/middleware/auth.middleware.ts`, for eksempel:

```ts
router.post(
  '/props',
  requireAuthentication,
  requirePermission(PERMISSIONS.MANAGE_PROPS),
  createProp,
)
```

Middleware svarer med `401` uden gyldigt login og `403`, hvis brugerens rolle mangler rettigheden. Hvert autentificeret request kontrollerer også brugerens aktuelle rolle og status samt foreningens status i databasen. Projektet har endnu ingen rekvisit- eller andre forretningsruter; de skal tilføjes og beskyttes, når funktionerne implementeres.

En indlogget bruger kan skifte adgangskode med `PATCH /auth/password`. Kaldet kræver den nuværende adgangskode og en ny adgangskode på 12-72 UTF-8 bytes. Adgangskodeskift tilbagekalder ikke allerede udstedte JWT-token; de udløber fortsat efter deres normale 15 minutter. Konto- og foreningsspærring kontrolleres derimod straks på alle autentificerede requests.

På profilsiden kan brugeren sende et e-mailbekræftelseslink til sin adresse. Først når linket er bekræftet, kan adressen bruges til nulstilling af adgangskode. Eksisterende adresser regnes som ubekræftede, indtil brugeren følger bekræftelseslinket. Bekræftelseslinks udløber efter 24 timer og kan kun bruges én gang. På login-siden kan brugeren derefter anmode om nulstillingslink via sin bekræftede e-mailadresse. Nulstillingslinket udløber efter 30 minutter og kan kun bruges én gang. Der sættes en ny adgangskode på 12-72 UTF-8 bytes; allerede udstedte JWT-token udløber fortsat efter deres normale 15 minutter.

## Backend med TypeScript

Backendens TypeScript-kildekode ligger i `backend/src/` og er opdelt i `config`, `controllers`, `models`, `repositories`, `routes`, `services` og `scripts`. Start udviklingsserveren med `npm --prefix backend run start-dev`, byg med `npm --prefix backend run build`, og kør tests med `npm --prefix backend test`. Auth-integrationstestene bruger en isoleret MongoDB Memory replica set og forbinder ikke til din konfigurerede database; første testkørsel kan hente en MongoDB-binary.

## Rekvisitbilleder lokalt

Billeder gemmes som filer i `~/.rekvisit-register/images`. Stien kan ændres med
`PROP_IMAGE_DIR` i `backend/.env`; den skal være absolut og pege på en privat mappe
uden for projektet. Backend opretter mappen ved første upload. Sørg for, at den kun
er tilgængelig for backendens bruger og ikke udstilles som en offentlig webmappe.
MongoDB gemmer billed-id'er og rækkefølge på rekvisitten. Sikkerhedskopiér både
databasen og billedmappen; en databasebackup indeholder ikke billedfilerne.

Foreningsansvarlige og rekvisitansvarlige kan oprette en rekvisit via **Egne
rekvisitter → Tilføj rekvisit**. Foreningen skal først have mindst én lageradresse. Billeder kan vælges
under oprettelsen, enten flere på én gang eller i flere omgange, og uploades, når
rekvisitten er oprettet. På computer kan flere filer vælges med Ctrl (Windows)
eller Kommando (Mac). Hvis en upload fejler,
er rekvisitten stadig gemt; kontrollér billederne på detaljesiden og tilføj eventuelt
manglende billeder via **Redigér**. Billeder kan også tilføjes senere.

Feltet **Tilgængelig** bestemmer, om rekvisitten vises for andre foreninger, som kan anmode om lån. Reservationer og godkendte lån afgør særskilt, om den er ledig i en bestemt periode.

Under **Brugere** kan foreningsansvarlige invitere rekvisitansvarlige og søgebrugere.
Den inviterede får et engangslink, der udløber efter 24 timer, og vælger selv sin
adgangskode. Uafsluttede invitationer kan sendes igen fra brugerlisten.

Foreningsansvarlige og rekvisitansvarlige kan tilføje op til 10 billeder pr. rekvisit
og fjerne dem igen.
JPEG, PNG og WebP på op til 5 MiB pr. fil accepteres. Serveren kontrollerer filens
indhold, afviser animerede billeder og billeder over 40 millioner pixels og gemmer en
genkodet WebP uden billedmetadata. Upload og sletning kræver en foreningsansvarlig
eller rekvisitansvarlig;
hentning kræver login og adgang til rekvisitter i samme forening. Det første billede
vises på rekvisitkortet.

## Personlige beskeder

Foreningsansvarlige og rekvisitansvarlige kan sende personlige beskeder til andre
brugere med en af de to roller på tværs af foreninger, også hvis e-mailadressen
ikke er bekræftet. Beskeder gemmes i MongoDB-collectionen
`messages` og kan kun hentes af afsenderen og modtageren. En besked markeres som
læst, når modtageren åbner den. Emner må højst være 120 tegn og beskedtekster
højst 5000 tegn. Fanen Beskeder viser antallet af ulæste indgående beskeder;
antallet opdateres ved læsning, når siden bliver aktiv og hvert 30. sekund,
mens adminpanelet er åbent. Ingen markering vises, når antallet er nul.
Svar samles med den oprindelige besked i en samtale i både Indbakke og Sendte.
Separate beskeder med samme emne samles ikke. Når en samtale åbnes, markeres
brugerens ulæste indgående beskeder i samtalen som læst.
I oversigten viser Indbakke den senest modtagne besked i hver samtale, mens
Sendte viser den senest sendte. Den åbne samtale vises fortsat kronologisk.
Søgning omfatter både Indbakke og Sendte og finder samtaler ud fra emne,
beskedtekst eller deltagernes aktuelle navne i alle samtalens beskeder.
Søgningen markerer ikke beskeder som læst; det sker først, når samtalen åbnes.
Ved afvisning af en låneanmodning kan ejerforeningen skrive en
valgfri forklaring på højst 2000 tegn. Forklaringen vises på lånet for brugere
med adgang til det. Anmoderen får en personlig besked med et link til lånet,
hvis kontoen stadig har adgang til beskeder og tilhører
lånerforeningen. For ældre lån uden registreret anmoder og utilgængelige konti
gemmes afvisningen stadig, og den ansvarlige informeres om, at beskeden ikke blev sendt.

API'ets beskedruter er beskrevet i udviklingsmiljøets `/api-docs`. De relevante
integrations- og frontendtests kan køres med:

```sh
cd backend && node --test src/services/message.integration.test.ts
cd ../frontend && npm run test:unit -- --run src/__tests__/MessagesView.spec.ts
npx playwright test --config=playwright.integration.config.ts integration/messages.spec.ts
```

Den sidste test bruger en isoleret MongoDB Memory-server og ændrer ikke Atlas-databasen.
