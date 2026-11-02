# TaldeBot-en arkitektura · Eskuliburu-orria

[PDF inprimagarria](taldebot-architecture.pdf) · [PNG aurrebista](taldebot-architecture.png) · [HTML iturria](taldebot-architecture.html)

A4 orri bakarreko azalpena, euskaraz, Apollo garaiko eragiketa-eskuliburuen estiloan. `nasa-handbook` skill-aren txantiloia eta tipografia erabiltzen ditu.

Ideia nagusia: ikaslearen identitateak proiektuetatik independente irauten du; proiektu bakoitzak bere testuingurua gordetzen du. Lehen irudiak nabigatzailea, Astro aplikazioa eta datuen geruza lotzen ditu. Bigarrenak identitatea, parte-hartzea, zirriborroa, berretsitako esleipena eta amaierako balorazioa bereizten ditu.

## Egiaztatutako iturriak

| Iturria                                                                                                                               | Orrian egiaztatutako edukia                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [Astro konfigurazioa](../../astro.config.mjs), [mendekotasunak](../../package.json) eta [datu-basearen sarbidea](../../src/lib/db.ts) | Astro, React, Drizzle eta LibSQL.                                                                               |
| [Datu-eskema](../../db/schema.ts)                                                                                                     | Ikaslearen identitatea eta proiektuko parte-hartzea bereiztea; zirriborroak eta esleipenak gordetzea.           |
| [Sarbidea](../../src/lib/access.ts)                                                                                                   | Egungo irakasle-arduraren araberako ikusgarritasuna.                                                            |
| [Inkesten modulua](../../src/lib/surveyCollections.ts)                                                                                | Galdera-bertsioa, audientzia eta erantzunak; 1–5 adostasun-eskalaren baliozkotzea.                              |
| [Gaitasunen definizioa](../../src/lib/skills.ts)                                                                                      | 1–10 autoebaluazio-eskala.                                                                                      |
| [Taldeak osatzeko motak](../../src/lib/trackingTypes.ts) eta [esleipenen modulua](../../src/lib/formation.ts)                         | Lau metodo: inkestaren arabera, ausaz, eskuz eta herriaren arabera; berrespenak sortzen duen esleipen-historia. |
| [Balorazioak](../../src/lib/reflections.ts) eta [galdera-sorta](../../src/lib/reflectionQuestionnaire.ts)                             | Berretsitako esleipenetik abiatutako balorazioa, irakasleak esplizituki irekita.                                |
| [Arkitekturaren dokumentazioa](../architecture.md)                                                                                    | Moduluen ardurak eta azalpenaren testuingurua.                                                                  |

## Sinplifikazioak

Marra etenek geruza logikoak adierazten dituzte, ez zerbitzu edo sare bereiziak. Drizzle zerbitzariak erabiltzen duen liburutegia da. Geziek eskaerak, datuen sarbidea edo erregistroen loturak erakusten dituzte; itzulerak ez dira marrazten.

Orriak taldeak prestatzeko ibilbidea laburbiltzen du. Klaseko inkestek ez dute proiekturik behar, eta taldeak ausaz edo eskuz osa daitezke prestaketa-inkestarik gabe. Esleipena berresteak ez du balorazioa automatikoki irekitzen.

Ez da taula, modulu, esportazio edo jakinarazpen bakoitza marrazten. Ez dago instalazioaren helbiderik, benetako daturik, sarbide-koderik, kredentzialik edo berreskuratze-prozedurarik.

## Editatu eta inprimatu

Editatu HTML fitxategiko testua eta SVG irudiak; `fonts/` karpetak ondoan egon behar du. Letra-tipoen lizentziak karpeta horretan daude.

PDFa berriro sortzeko, ireki HTMLa Chromium bidez eta inprimatu A4 tamainan, %100 eskalan, marjinarik eta nabigatzailearen goiburu/oinik gabe. Erabili skill-aren render eta check tresnak eskuragarri badaude. Aldaketa bakoitzaren ondoren egiaztatu orri bakarra dela, edukia ez dela mozten eta PDFak zuri-beltza soilik erabiltzen duela.

Jatorrizko egiaztapena: A4 orri bakarra, zuri-beltza, espero diren letra-tipoak eta edukia oinaren gainetik sartuta. Bi irudiak eta gainerako orria 300 dpi-ko zatietan ikuskatuta daude.
