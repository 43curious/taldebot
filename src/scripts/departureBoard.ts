// A minimal departure board: the gate and status columns cycle through sample
// flights until the entered code names one, then hold on that flight.

export type GateTone = 'orange' | 'sky' | 'green' | 'teal' | 'slate';
export type StatusTone = 'neutral' | 'green' | 'orange' | 'red';

interface BoardItem<Tone extends string> {
    text: string;
    tone: Tone;
}

export interface StatusLabels {
    onTime: string;
    boarding: string;
    delayed: string;
    cancelled: string;
    landed: string;
}

const sampleGates: BoardItem<GateTone>[] = [
    { text: 'A32', tone: 'orange' },
    { text: 'B59', tone: 'sky' },
    { text: 'C27', tone: 'green' },
    { text: 'A14', tone: 'sky' },
    { text: 'D08', tone: 'orange' },
    { text: 'B23', tone: 'green' },
];

const reducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// One board cell. Its strip holds two rows: the incoming row above the window
// and the shown row inside it. A change fills the incoming row and slides the
// strip down by one row.
function boardColumn<Tone extends string>(
    cell: HTMLElement,
    items: readonly BoardItem<Tone>[],
    period: number,
    delay: number,
) {
    const strip = document.createElement('span');
    strip.className = 'landing-board-strip';
    const rows = [0, 1].map(() => {
        const row = document.createElement('span');
        row.className = 'landing-board-row';
        strip.append(row);
        return row;
    });
    cell.replaceChildren(strip);

    const fill = (row: Element, item: BoardItem<Tone>) => {
        row.textContent = item.text;
        (row as HTMLElement).dataset.tone = item.tone;
    };
    let shown = items[0];
    fill(rows[1], shown);

    let moving: Animation | undefined;
    const settle = () => {
        strip.prepend(strip.lastElementChild!);
        moving?.cancel();
        moving = undefined;
    };
    const show = (item: BoardItem<Tone>) => {
        if (item.text === shown.text && item.tone === shown.tone) return;
        if (moving) settle();
        shown = item;
        fill(strip.firstElementChild!, item);
        if (reducedMotion()) {
            settle();
            return;
        }
        moving = strip.animate(
            [{ transform: 'translateY(0)' }, { transform: 'translateY(50%)' }],
            {
                duration: 720,
                easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
                fill: 'forwards',
            },
        );
        moving.onfinish = settle;
    };

    let held = false;
    let next = 1;
    const tick = () => {
        if (held || document.hidden) return;
        show(items[next]);
        next = (next + 1) % items.length;
    };
    if (!reducedMotion())
        window.setTimeout(() => window.setInterval(tick, period), delay);

    return {
        hold(item: BoardItem<Tone>) {
            held = true;
            show(item);
        },
        resume() {
            held = false;
        },
    };
}

export function departureBoard(
    gateCell: HTMLElement,
    statusCell: HTMLElement,
    labels: StatusLabels,
) {
    const statuses: BoardItem<StatusTone>[] = [
        { text: labels.onTime, tone: 'neutral' },
        { text: labels.boarding, tone: 'green' },
        { text: labels.delayed, tone: 'orange' },
        { text: labels.cancelled, tone: 'red' },
    ];
    const gate = boardColumn(gateCell, sampleGates, 4200, 0);
    const status = boardColumn(statusCell, statuses, 4200, 2100);
    // “1234A” departs from gate A34.
    const gateFor = (code: string) => `${code[4]}${code.slice(2, 4)}`;

    return {
        resume() {
            gate.resume();
            status.resume();
        },
        boarding(code: string) {
            gate.hold({ text: gateFor(code), tone: 'teal' });
            status.hold({ text: labels.boarding, tone: 'green' });
        },
        // An evaluation code: the flight is over and the team has arrived.
        landed(code: string) {
            gate.hold({ text: gateFor(code), tone: 'teal' });
            status.hold({ text: labels.landed, tone: 'neutral' });
        },
        cancelled(code: string) {
            gate.hold({ text: gateFor(code), tone: 'slate' });
            status.hold({ text: labels.cancelled, tone: 'red' });
        },
    };
}
