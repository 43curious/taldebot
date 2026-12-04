import type { Language } from './i18n';

export const surveyCopy = (lang: Language) =>
    lang === 'en'
        ? {
              title: 'Survey',
              privacy:
                  'Your currently responsible teachers and master administrators can see these answers.',
              consent:
                  'I agree to use these answers for student follow-up and team formation.',
              send: 'Submit answers',
              sending: 'Submitting…',
              error: 'Unable to save. Check your answers and try again.',
              done: 'Answers submitted',
              doneNote:
                  'Thank you. Your answers were saved with the questionnaire version you answered.',
              unknown: 'I cannot assess this yet',
              max: 'Maximum',
              unasked: 'Unanswered',
              worked: 'We have worked together',
              never: 'We have never worked together',
              scale: 'Self-assessment · 1–10 · Not an academic grade.',
          }
        : {
              title: 'Inkesta',
              privacy:
                  'Zure egungo irakasle arduradunek eta master administratzaileek ikus ditzakete erantzun hauek.',
              consent:
                  'Erantzunak jarraipenerako eta taldeak osatzeko erabiltzea onartzen dut.',
              send: 'Erantzunak bidali',
              sending: 'Bidaltzen…',
              error: 'Ezin izan da gorde. Egiaztatu erantzunak eta saiatu berriro.',
              done: 'Erantzunak bidali dira',
              doneNote:
                  'Eskerrik asko. Erantzunak bete duzun galdera-sortaren bertsioarekin gorde dira.',
              unknown: 'Oraindik ezin dut baloratu',
              max: 'Gehienez',
              unasked: 'Erantzunik gabe',
              worked: 'Elkarrekin lan egin dugu',
              never: 'Inoiz ez dugu elkarrekin lan egin',
              scale: 'Autoebaluazioa · 1–10 · Ez da nota akademikoa.',
          };

export const reflectionCopy = (lang: Language) =>
    lang === 'en'
        ? {
              anchors: [
                  'Strongly disagree',
                  'Disagree',
                  'Neither agree nor disagree',
                  'Agree',
                  'Strongly agree',
              ],
              unknown: 'Unanswered / unknown',
              cannot: 'Cannot assess',
              absent: 'Did not participate',
              yes: 'Yes',
              no: 'No',
              unsure: 'Unsure',
              privacy:
                  'These are named accounts, visible to your currently responsible teachers and master administrators. Peers cannot read your answers. They are not academic grades.',
              context:
                  'Reviewed assignment; this does not prove actual collaboration.',
          }
        : {
              anchors: [
                  'Erabat desados',
                  'Desados',
                  'Ez ados ez desados',
                  'Ados',
                  'Erabat ados',
              ],
              unknown: 'Erantzunik gabe / ezezaguna',
              cannot: 'Ezin dut baloratu',
              absent: 'Ez dut parte hartu',
              yes: 'Bai',
              no: 'Ez',
              unsure: 'Ez nago ziur',
              privacy:
                  'Izen-abizenekin jasotako kontuak dira: zure egungo irakasle arduradunek eta master administratzaileek ikus ditzakete. Kideek ezin dituzte zure erantzunak irakurri. Ez dira nota akademikoak.',
              context:
                  'Berrikusitako esleipena; honek ez du benetako elkarlana frogatzen.',
          };
