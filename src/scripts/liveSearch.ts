const form = document.querySelector<HTMLFormElement>('form[data-live-search]');
const input = form?.querySelector<HTMLInputElement>('input[type="search"]');

if (form && input) {
    let timer: number | undefined;
    let request: AbortController | undefined;
    const feedback = document.createElement('p');
    feedback.className = 'mb-4 text-sm text-red-700';
    feedback.setAttribute('role', 'status');
    feedback.hidden = true;
    form.after(feedback);

    const regions = (root: Document) =>
        new Map(
            [...root.querySelectorAll<HTMLElement>('[data-search-region]')].map(
                (element) => [element.dataset.searchRegion, element],
            ),
        );

    const update = async (signal: AbortSignal) => {
        const url = new URL(form.action);
        const params = new URLSearchParams();
        for (const [key, value] of new FormData(form))
            if (typeof value === 'string' && value.trim())
                params.set(key, key === input.name ? value.trim() : value);
        url.search = params.toString();
        url.hash = '';

        try {
            const response = await fetch(url, { signal });
            if (
                response.redirected &&
                new URL(response.url).origin === location.origin
            ) {
                if (!signal.aborted) location.assign(response.url);
                return;
            }
            if (!response.ok) throw new Error('Search failed');
            const html = await response.text();
            if (signal.aborted) return;

            const next = regions(
                new DOMParser().parseFromString(html, 'text/html'),
            );
            const current = regions(document);
            if (![...current.keys()].every((key) => next.has(key)))
                throw new Error('Search results are missing');
            for (const [key, element] of current) {
                const replacement = next.get(key)!;
                if (element.getAttribute('role') === 'status') {
                    element.hidden = replacement.hidden;
                    element.replaceChildren(...replacement.childNodes);
                } else {
                    element.replaceWith(replacement);
                }
            }
            history.replaceState(history.state, '', url);
        } catch {
            if (signal.aborted) return;
            feedback.hidden = false;
            feedback.textContent =
                'Ezin izan dira bilaketaren emaitzak kargatu.';
        }
    };

    const schedule = (delay: number) => {
        window.clearTimeout(timer);
        request?.abort();
        feedback.hidden = true;
        const { signal } = (request = new AbortController());
        timer = window.setTimeout(() => void update(signal), delay);
    };

    input.addEventListener('input', (event) => {
        if (!(event instanceof InputEvent && event.isComposing)) schedule(150);
    });
    input.addEventListener('compositionend', () => schedule(150));
    form.addEventListener('change', (event) => {
        if (event.target instanceof HTMLSelectElement) schedule(0);
    });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        schedule(0);
    });
    if (input.value !== input.defaultValue) schedule(0);
}
