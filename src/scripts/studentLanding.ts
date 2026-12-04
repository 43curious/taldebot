import { language, studentPath } from '../lib/i18n';

const codePattern = /^\d{4}[A-Z]$/;

function showSurveyTitle(preview: HTMLElement, title: string, brand: string) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        preview.textContent = title;
        return;
    }

    const segmenter =
        typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : undefined;
    const reels = document.createDocumentFragment();
    let position = 0;
    for (const word of title.split(/\s+/)) {
        if (position) reels.append(' ');
        const group = document.createElement('span');
        group.className = 'landing-title-word';
        const letters = segmenter
            ? Array.from(segmenter.segment(word), ({ segment }) => segment)
            : Array.from(word);
        for (const letter of letters) {
            const reel = document.createElement('span');
            reel.className = 'landing-title-reel';
            const face = document.createElement('span');
            face.className = 'landing-title-letter';
            face.textContent = letter;
            face.dataset.from = brand[position % brand.length];
            face.style.setProperty(
                '--reel-delay',
                `${Math.min(position, 14) * 18}ms`,
            );
            position++;
            reel.append(face);
            group.append(reel);
        }
        reels.append(group);
    }
    preview.replaceChildren(reels);
}

const form = document.querySelector<HTMLFormElement>('#project-code-form');
if (form) {
    const inputs = [...form.querySelectorAll<HTMLInputElement>('.otp-input')];
    const button = form.querySelector<HTMLButtonElement>('#hasi-button')!;
    const error = form.querySelector<HTMLElement>('#error-message')!;
    const lang = language(form.dataset.lang);
    const titleText = document.querySelector<HTMLElement>('[data-title-text]')!;
    const titleBrand =
        document.querySelector<HTMLElement>('[data-title-brand]')!;
    const titlePreview = document.querySelector<HTMLElement>(
        '[data-title-preview]',
    )!;
    const brand = titleText.textContent;
    const enteredCode = () => inputs.map((input) => input.value).join('');
    let lastCode = '';
    let titleRequest: AbortController | undefined;

    const previewTitle = async (code: string, signal: AbortSignal) => {
        try {
            const response = await fetch(
                `/api/student/survey-title?code=${code}`,
                {
                    signal,
                },
            );
            if (!response.ok) return;
            const { title } = await response.json();
            if (signal.aborted || typeof title !== 'string' || !title.trim())
                return;
            showSurveyTitle(titlePreview, title.trim(), brand);
            titleBrand.hidden = true;
            titlePreview.hidden = false;
            titleText.textContent = title;
        } catch {
            // A failed preview leaves the normal survey entry available.
        }
    };

    const refresh = () => {
        inputs.forEach((input) =>
            input.classList.toggle('filled', Boolean(input.value)),
        );
        const code = enteredCode();
        button.disabled = !codePattern.test(code);
        if (code === lastCode) return;

        lastCode = code;
        titleRequest?.abort();
        if (!titlePreview.hidden) {
            titlePreview.hidden = true;
            titlePreview.replaceChildren();
            titleBrand.hidden = false;
            titleText.textContent = brand;
        }
        if (!button.disabled) {
            titleRequest = new AbortController();
            void previewTitle(code, titleRequest.signal);
        }
    };
    const location = new URL(window.location.href);
    if (location.searchParams.get('error') === 'not_found') {
        error.hidden = false;
        location.searchParams.delete('error');
        window.history.replaceState(
            {},
            '',
            location.pathname + location.search,
        );
    }
    inputs.forEach((input, index) => {
        input.addEventListener('focus', () => input.select());
        input.addEventListener('input', () => {
            error.hidden = true;
            const value = input.value.toUpperCase();
            input.value = (index < 4 ? /^[0-9]$/ : /^[A-Z]$/).test(value)
                ? value
                : '';
            refresh();
            if (input.value && index < 4) inputs[index + 1].focus();
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Backspace' && !input.value && index > 0) {
                event.preventDefault();
                inputs[index - 1].value = '';
                inputs[index - 1].focus();
                refresh();
            } else if (event.key === 'ArrowLeft' && index > 0) {
                event.preventDefault();
                inputs[index - 1].focus();
            } else if (event.key === 'ArrowRight' && index < 4) {
                event.preventDefault();
                inputs[index + 1].focus();
            }
        });
        input.addEventListener('paste', (event) => {
            const value =
                event.clipboardData
                    ?.getData('text')
                    .replace(/[\s–—-]/g, '')
                    .toUpperCase() ?? '';
            event.preventDefault();
            if (codePattern.test(value)) {
                inputs.forEach((field, i) => {
                    field.value = value[i];
                });
                inputs[4].focus();
            } else {
                const allowed = index < 4 ? /^\d+$/ : /^[A-Z]$/;
                if (!allowed.test(value)) return;
                const limit = index < 4 ? 4 : 5;
                for (
                    let i = index;
                    i < Math.min(limit, index + value.length);
                    i++
                )
                    inputs[i].value = value[i - index];
                inputs[Math.min(4, index + value.length)].focus();
            }
            error.hidden = true;
            refresh();
        });
    });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        refresh();
        if (!button.disabled)
            window.location.assign(
                studentPath(lang, `/student/form/${enteredCode()}`),
            );
    });
    refresh();
}
document
    .querySelector<HTMLSelectElement>('#lang-selector')
    ?.addEventListener('change', (event) => {
        const target = event.currentTarget as HTMLSelectElement;
        window.location.assign(studentPath(language(target.value)));
    });
