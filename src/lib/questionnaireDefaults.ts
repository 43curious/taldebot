import { t } from './i18n';
import type { Question } from './questionnaires';
import { localizedSkillGroups } from './skills';
import type { PreferenceKind } from './trackingTypes';

export function standardQuestions(): Question[] {
    const eu = localizedSkillGroups('eu'),
        en = localizedSkillGroups('en');
    return [
        ...eu.flatMap((group, index) =>
            group.skills.map((skill, skillIndex): Question => ({
                type: 'skill',
                key: skill.name,
                label: {
                    eu: skill.label,
                    en: en[index].skills[skillIndex].label,
                },
                explanation: {
                    eu: skill.description,
                    en: en[index].skills[skillIndex].description,
                },
            })),
        ),
        ...(['comfort', 'preferWith', 'preferAvoid'] as PreferenceKind[]).map(
            (key): Question => ({
                type: 'preference',
                key,
                label: {
                    eu: t('eu').groupDynamics[key].label,
                    en: t('en').groupDynamics[key].label,
                },
                explanation: {
                    eu: t('eu').groupDynamics[key].placeholder,
                    en: t('en').groupDynamics[key].placeholder,
                },
            }),
        ),
        {
            type: 'collaboration',
            key: 'collaboration',
            label: { eu: 'Benetako elkarlana', en: 'Actual collaboration' },
            explanation: {
                eu: 'Adierazi kide bakoitzarekin benetan lan egin duzun edo inoiz ez duzun lan egin. Utzi erantzun gabe ziur ez bazaude. Talde berean esleituta egotea ez da berez elkarlana.',
                en: 'For each peer, report whether you have actually worked together or have never worked together. Leave unanswered if unsure. Being assigned to the same team is separate evidence.',
            },
        },
    ];
}
