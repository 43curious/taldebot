import { language, studentPath } from '../lib/i18n';
import { departureBoard, type StatusLabels } from './departureBoard';

const codePattern = /^\d{4}[A-Z]$/;

const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const segmenter =
    typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : undefined;
const lettersOf = (text: string) =>
    segmenter
        ? Array.from(segmenter.segment(text), ({ segment }) => segment)
        : Array.from(text);

// Renders text as slot-machine reels. Each reel starts on the letter that was
// shown in its place before (or a random letter of the new text), spins
// through letters of the new text and lands on its own letter. Reels start
// together and stop left to right at a similar spin speed. Letters from
// `accentFrom` on are accented, like “BOT” in the brand.
function spinTitle(
    target: HTMLElement,
    text: string,
    previous: string,
    accentFrom: number,
) {
    const animate = !prefersReducedMotion();
    // Words stay whole but may wrap after a hyphen, as in “Ikus-entzunezko”.
    const words = text
        .split(/\s+/)
        .map((word) => (word.match(/[^-]+-*|-+/g) ?? []).map(lettersOf));
    const pool = words.flat(2);
    const from = lettersOf(previous.replace(/\s+/g, ''));
    const randomLetter = () => pool[Math.floor(Math.random() * pool.length)];

    const reels = document.createDocumentFragment();
    let position = 0;
    words.forEach((parts, wordIndex) =>
        parts.forEach((letters, partIndex) => {
            if (partIndex) reels.append(document.createElement('wbr'));
            else if (wordIndex) reels.append(' ');
            const group = document.createElement('span');
            group.className = 'landing-title-word';
            for (const letter of letters) {
                const steps = 3 + Math.min(position, 12);
                const strip = document.createElement('span');
                strip.className = 'landing-title-strip';
                strip.style.setProperty('--steps', String(steps));
                strip.style.setProperty('--spin', `${380 + steps * 30}ms`);
                strip.textContent = letter;
                for (let step = 1; animate && step <= steps; step++) {
                    const filler = document.createElement('span');
                    filler.className = 'landing-title-filler';
                    filler.style.setProperty('--step', String(step));
                    filler.textContent =
                        step === steps && position < from.length
                            ? from[position]
                            : randomLetter();
                    strip.append(filler);
                }
                const reel = document.createElement('span');
                reel.className = 'landing-title-reel';
                reel.classList.toggle('landing-accent', position >= accentFrom);
                reel.append(strip);
                group.append(reel);
                position++;
            }
            reels.append(group);
        }),
    );
    target.replaceChildren(reels);
}

// Shrinks the text only when its longest word is wider than the heading.
function fitWords(target: HTMLElement) {
    target.style.removeProperty('font-size');
    const available = target.clientWidth;
    const widest = Math.max(
        ...Array.from(
            target.querySelectorAll<HTMLElement>('.landing-title-word'),
            (word) => word.scrollWidth,
        ),
    );
    if (available && widest > available)
        target.style.fontSize = `${Math.floor((available / widest) * 100)}%`;
}

// Drops the passed letters once a reel stops so only the final letter remains.
const settleReel = (event: AnimationEvent) => {
    const strip = event.target as HTMLElement;
    if (!strip.classList.contains('landing-title-strip')) return;
    strip
        .querySelectorAll('.landing-title-filler')
        .forEach((filler) => filler.remove());
};

// Applies a title change and eases the heading between its old and new
// heights so the content below glides instead of jumping.
function resizeSmoothly(heading: HTMLElement, update: () => void) {
    const from = heading.getBoundingClientRect().height;
    heading.getAnimations().forEach((animation) => animation.cancel());
    update();
    if (prefersReducedMotion()) return;
    const to = heading.getBoundingClientRect().height;
    if (Math.abs(from - to) < 1) return;
    // Clip while resizing so a taller title is revealed rather than drawn
    // over the tagline.
    heading.style.overflow = 'clip';
    heading
        .animate([{ height: `${from}px` }, { height: `${to}px` }], {
            duration: 360,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        })
        .finished.catch(() => {})
        .finally(() => {
            if (!heading.getAnimations().length)
                heading.style.removeProperty('overflow');
        });
}

const form = document.querySelector<HTMLFormElement>('#project-code-form');
if (form) {
    const inputs = [...form.querySelectorAll<HTMLInputElement>('.otp-input')];
    const button = form.querySelector<HTMLButtonElement>('#hasi-button')!;
    const error = form.querySelector<HTMLElement>('#error-message')!;
    const lang = language(form.dataset.lang);
    const heading = document.querySelector<HTMLElement>('#landing-title')!;
    const titleText = document.querySelector<HTMLElement>('[data-title-text]')!;
    const titleBrand =
        document.querySelector<HTMLElement>('[data-title-brand]')!;
    const titlePreview = document.querySelector<HTMLElement>(
        '[data-title-preview]',
    )!;
    const brand = titleText.textContent.trim();
    const brandAccentFrom =
        lettersOf(brand).length -
        lettersOf(
            titleBrand.querySelector('.landing-accent')?.textContent ?? '',
        ).length;
    const enteredCode = () => inputs.map((input) => input.value).join('');
    let lastCode = '';
    let shownTitle = brand;
    let titleRequest: AbortController | undefined;
    const statusCell = document.querySelector<HTMLElement>(
        '[data-board-status]',
    )!;
    const board = departureBoard(
        document.querySelector<HTMLElement>('[data-board-gate]')!,
        statusCell,
        JSON.parse(statusCell.dataset.boardStatus!) as StatusLabels,
    );
    // Lights one of the planes crossing the page for the entered flight,
    // preferring one that is on screen and not behind the title, form or board.
    const planes = [
        ...document.querySelectorAll<HTMLElement>('[data-sky-plane]'),
    ];
    const obstacles = [
        heading,
        form,
        ...document.querySelectorAll<HTMLElement>('.landing-board'),
    ];
    const lightPlane = () => {
        if (planes.some((plane) => plane.hasAttribute('data-lit'))) return;
        const covers = (box: DOMRect, x: number, y: number) =>
            x > box.left - 16 &&
            x < box.right + 16 &&
            y > box.top - 16 &&
            y < box.bottom + 16;
        const boxes = obstacles.map((element) =>
            element.getBoundingClientRect(),
        );
        const onScreen = (x: number, y: number) =>
            x > innerWidth * 0.05 &&
            x < innerWidth * 0.95 &&
            y > 0 &&
            y < innerHeight;
        const spots = planes.map((plane) => {
            const { left: x, top: y } = plane.getBoundingClientRect();
            return { plane, x, y };
        });
        const clear = spots.filter(
            ({ x, y }) =>
                onScreen(x, y) && !boxes.some((box) => covers(box, x, y)),
        );
        // Otherwise pick one that is off screen and will fly into view.
        const incoming = spots.filter(({ x, y }) => !onScreen(x, y));
        const pool = (
            clear.length ? clear : incoming.length ? incoming : spots
        ).map(({ plane }) => plane);
        pool[Math.floor(Math.random() * pool.length)]?.setAttribute(
            'data-lit',
            '',
        );
    };
    const sky = document.querySelector<HTMLElement>('.landing-sky')!;
    const dimPlanes = () => {
        sky.removeAttribute('data-landing');
        planes.forEach((plane) => plane.removeAttribute('data-lit'));
    };
    // An evaluation code ends the journey: every plane lands, the lit one too.
    const landPlanes = () => {
        lightPlane();
        sky.setAttribute('data-landing', '');
    };
    titleBrand.addEventListener('animationend', settleReel);
    titlePreview.addEventListener('animationend', settleReel);

    const showTitle = (title: string) => {
        if (title === shownTitle) return;
        const isBrand = title === brand;
        resizeSmoothly(heading, () => {
            // Survey titles accent their second half, echoing “TaldeBOT”.
            const letters = lettersOf(title.replace(/\s+/g, '')).length;
            spinTitle(
                isBrand ? titleBrand : titlePreview,
                title,
                shownTitle,
                isBrand ? brandAccentFrom : Math.floor(letters / 2),
            );
            titleBrand.hidden = !isBrand;
            titlePreview.hidden = isBrand;
            if (isBrand) titlePreview.replaceChildren();
            else fitWords(titlePreview);
        });
        shownTitle = title;
        titleText.textContent = title;
    };

    // Keeps the current title until the new code resolves, so moving between
    // two valid codes spins straight from one survey title to the next.
    const previewTitle = async (code: string, signal: AbortSignal) => {
        let title = '';
        let found: boolean | undefined;
        let evaluation = false;
        try {
            const response = await fetch(
                `/api/student/survey-title?code=${code}`,
                { signal },
            );
            if (response.ok) {
                found = true;
                const data = await response.json();
                if (typeof data.title === 'string') title = data.title.trim();
                evaluation = data.evaluation === true;
            } else if (response.status === 404) {
                found = false;
            }
        } catch {
            // A failed preview leaves the normal survey entry available.
        }
        if (signal.aborted) return;
        showTitle(title || brand);
        // The code is the flight code: a known survey is boarding, a team
        // evaluation has landed, an unknown code is cancelled, and an
        // unanswered lookup keeps the board cycling.
        if (found && evaluation) {
            board.landed(code);
            landPlanes();
        } else if (found) {
            sky.removeAttribute('data-landing');
            board.boarding(code);
            lightPlane();
        } else if (found === false) {
            board.cancelled(code);
            dimPlanes();
        } else {
            board.resume();
            dimPlanes();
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
        if (button.disabled) {
            showTitle(brand);
            board.resume();
            dimPlanes();
        } else {
            titleRequest = new AbortController();
            void previewTitle(code, titleRequest.signal);
        }
    };
    const location = new URL(window.location.href);
    const reason = location.searchParams.get('error');
    if (reason === 'not_found' || reason === 'too_many') {
        if (reason === 'too_many') error.textContent = error.dataset.limited!;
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
