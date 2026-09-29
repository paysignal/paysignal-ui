import { html } from 'lit';

// PaySignal's mark, the same drawing as codesense/logos/dist/paysignal-mark.svg, in its fixed gold
// whatever the theme: the mark is the one thing that says whose it is. Inlined rather than loaded by
// URL, so it renders under a strict `default-src 'self'` policy with no img-src exception. Sized by
// its width and height here; CSS on the svg overrides them where it sits smaller.
export const PAYSIGNAL_MARK = html`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 70" width="24" height="24" aria-hidden="true" focusable="false">
    <path fill="#9e8b00" d="M0 3A3 3 0 0 1 3 0L67 0A3 3 0 0 1 70 3L70 67A3 3 0 0 1 67 70L43 70A3 3 0 0 1 40 67L40 63A3 3 0 0 1 43 60L57 60A3 3 0 0 0 60 57L60 13A3 3 0 0 0 57 10L13 10A3 3 0 0 0 10 13L10 67A3 3 0 0 1 7 70L3 70A3 3 0 0 1 0 67ZM20 23A3 3 0 0 1 23 20L47 20A3 3 0 0 1 50 23L50 47A3 3 0 0 1 47 50L33 50A3 3 0 0 0 30 53L30 67A3 3 0 0 1 27 70L23 70A3 3 0 0 1 20 67ZM40 33A3 3 0 0 0 37 30L33 30A3 3 0 0 0 30 33L30 37A3 3 0 0 0 33 40L37 40A3 3 0 0 0 40 37Z"/>
</svg>`;
