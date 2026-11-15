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

Adibidez, `0009_project_survey_phases.sql` migrazioa urruneko datu-basean falta bada, loginak funtziona dezake baina dashboardak 500 eman. `survey_settings` irakurtzean JSON errore bat ere ager daiteke, zutabea oraindik ez dagoelako. Ez aldatu proiektuen erregistroak edo kredentzialak: eguneratu eskema dagokion datu-basean. Ikusi beheko argitalpenaren mugak urruneko migrazioetarako.

## Fikziozko datuak

```sh
npm run db:seed -- --local
```

Komandoak aukerako demo bat sortzen du, migrazioak aplikatu ondoren. Lehendik dagoen demoa mantentzen du. Erabili **Inkesta probatu** aukera inprimakia daturik gorde gabe arakatzeko.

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
