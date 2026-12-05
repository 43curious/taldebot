# Tokiko garapena

Gida hau ordenagailuko garapen-ingurune baterako da, datu sintetikoekin. Node **22.12 edo berriagoa** eta npm behar dira, `package.json`-en arabera.

## Ingurunea prestatu

```sh
npm ci
cp .env.example .env
npm run db:migrate -- --local
```

`.env` fitxategian aukeratu tokiko erabiltzaile-izen bat `INITIAL_ADMIN_USERNAME` aldagaian eta jarri tokirako bakarrik erabiliko duzun pasahitz sendo bat `INITIAL_ADMIN_PASSWORD` aldagaian. Utzi urruneko datu-basearen eta posta-zerbitzuaren eremuak hutsik tokiko garapenean.

```sh
npm run db:admin -- --local
npm run dev
```

Ireki garapen-zerbitzariak adierazitako tokiko helbidea eta erabili **Admin Sarbidea**. Kontua jada badago, sortzeko komandoak ez ditu haren datuak aldatzen.

`--local` helburuak tokiko datu-basea aukeratzen du esplizituki. Aplikazioaren garapen-zerbitzarirako ere mantendu urruneko konexio-eremuak hutsik. Posta-zerbitzurik konfiguratu gabe, jakinarazpenak simulatu egiten dira.

`TURSO_CONNECTION_URL` konfiguratuta badago, aplikazioak urruneko datu-basea erabiltzen du, garapen moduan ere. `db:migrate -- --local` komandoak ez du datu-base hori eguneratzen. Eskema berria erabiltzen duen kodea abiarazi aurretik, egiaztatu aplikazioak erabiltzen duen helburua eta aplikatu falta diren migrazioak helburu horretan, babeskopia egin ondoren.

`0012_account_requests_and_degree_profiles.sql` migrazioak kontu-eskaeren taula eta graduen espezialitate eta gaitasun zerrendak gehitzen ditu; aplikatu kode hau zabaldu aurretik. Lehendik dauden graduek espezialitate-zerrenda hutsa dute: ikasleek dagoeneko dituzten espezialitateak ikusten jarraitzen dute, baina berriak esleitzeko administratzaileak zerrenda bete behar du (adibidez `Sormena: 3, 4`). `0013_team_changes.sql` migrazioak taldeen arteko eskuzko trukeen historia gehitzen du, eta `0014_team_change_undo.sql`-k trukeak desegiteko eremuak.

Adibidez, `0009_project_survey_phases.sql` migrazioa urruneko datu-basean falta bada, loginak funtziona dezake baina dashboardak 500 eman. `survey_settings` irakurtzean JSON errore bat ere ager daiteke, zutabea oraindik ez dagoelako. Ez aldatu proiektuen erregistroak edo kredentzialak: eguneratu eskema dagokion datu-basean. Ikusi beheko argitalpenaren mugak urruneko migrazioetarako.

## Fikziozko datuak

```sh
npm run db:seed -- --local
```

Komandoak aukerako demo bat sortzen du, migrazioak aplikatu ondoren. Lehendik dagoen demoa mantentzen du. Erabili **Inkesta probatu** aukera inprimakia daturik gorde gabe arakatzeko.

## Proba modua

Garapen-zerbitzarian (`npm run dev`), alboko menuko **Proba modua** botoiak irakaslearen saioa proba-datu-base batera eramaten du: `sqlite.sandbox.db` (aldatzeko, `SANDBOX_DATABASE_URL`, beti `file:`). Datu-base nagusia ez da ukitzen. Lehen aldian, fikziozko gradu, klase eta 12 ikasle sortzen dira, eta saioko irakasleak master baimena du bertan. Arbeleko egoera bakoitzeko proiektu bat ere sortzen da: **Film laburra** (taldekatzen, 12tik 8k erantzunda), **Podcasta** (taldekatzen, inkesta osatuta, taldeak sortzeko prest), **Bideoklipa** (taldekatuta), **Iragarkia** (baloratzen, 12tik 7k erantzunda), **Dokumental laburra** (baloratuta, dena erantzunda) eta **Irrati-saioa** (artxibatuta). Goiko eskuineko etiketak modua erakusten du; **Berrezarri** aukerak proba-datu guztiak ezabatzen ditu, eta **Irten** aukerak datu-base nagusira itzultzen zaitu.

Prozesu osoa proba daiteke: proiektua sortu, galderak gorde, taldeak osatu eta berretsi, balorazioa hasi, emaitzak irakurri eta esportatu. Inkesta ireki baten orrian, **Proba-ikasleak** atalak bi aukera ditu:

- **Ireki ikasle gisa**: ikaslearen inprimakia irekitzen du proiektuaren kodearekin, ikasleek ikusten duten moduan.
- **Bete ikasleen erantzunak**: falta diren erantzun guztiak betetzen ditu, ikasleen bide bera erabilita eta datu sinesgarriekin.

Proba-kodeak irakaslearen nabigatzailean bakarrik dabiltza; saiorik gabe, kode hori ez da existitzen. Produkzioko eraikuntzak ez du modu hau gaitzen.

## Aldaketak egiaztatu

```sh
npm run check
npm test
npm run build
```

Probak aldi baterako datu-baseekin eta datu sintetikoekin egiten dira. Dokumentazio hutseko aldaketetarako, egiaztatu aldatutako Markdown fitxategien formatua eta esteka erlatiboak.

| Komandoa                         | Helburua                                                                 |
| -------------------------------- | ------------------------------------------------------------------------ |
| `npm run db:generate`            | Eskemaren aldaketetatik migrazioa sortu, aplikatu aurretik berrikusteko. |
| `npm run benchmark:data`         | Datu sintetikoen tokiko karga-neurketak egin.                            |
| `npm run benchmark:startup`      | Eraikitako aplikazioaren tokiko abiaraztea neurtu, build-a egin ondoren. |
| `npm run format -- path/to/file` | Aukeratutako fitxategia formateatu.                                      |

## Argitalpenaren mugak

Versionatu iturri-kodea, mendekotasunen blokeo-fitxategia, konfigurazio-txantiloi hutsa eta migrazioen historia. Ez versionatu `.env`, datu-baseak, esportazioak, saio-datuak edo sortutako build-fitxategiak. Ez aldatu jada aplikatutako migrazioak.

Konexio pribatuak, kredentzialak, kontuen berreskuratzea eta benetako instalazioaren eragiketa-prozedurak instalazioaren arduradunak kudeatu behar ditu, biltegi publikotik kanpo. Eskema-aldaketek babeskopia eta berrikusitako migrazioa behar dituzte aplikazioaren bertsio berria argitaratu aurretik; probatu lehenik datu sintetikoekin edo baimendutako kopia pribatu batean.

Ikusi [arkitektura](architecture.md) moduluen arduretarako eta [dokumentazioaren berrikuspena](security-review.md) argitalpen-irizpideetarako.
