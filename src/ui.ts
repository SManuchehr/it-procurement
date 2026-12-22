// Tailwind class sets shared by several components.
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Button looks on top of the default filled <button> (see tailwind.css). */
export const btn = {
  ghost: 'bg-transparent text-ink',
  hot: 'border-acc bg-acc text-white',
  warn: 'border-accink bg-transparent text-accink',
  link: 'min-h-0 border-0 bg-transparent p-0 text-accink underline',
};
/** <label> with a hidden file input, shaped like a button; add colours. */
export const fileBtn = 'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border-2 border-ink px-4 font-semibold';

export const muted = 'text-sm text-mute';
export const note = 'mt-2 mb-0 text-sm text-mute';

export const panel = 'rounded-[10px] bg-card p-[clamp(16px,2vw,24px)]';
export const head = 'mb-5.5 flex flex-wrap items-end justify-between gap-x-10 gap-y-4';
export const headText = 'max-w-160 flex-[1_1_380px]';
export const titleRow = 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5';
export const empty = 'px-4 py-10 text-center';
export const emptyText = 'mx-auto mt-2 mb-4.5 max-w-[48ch] text-mute';

/** Search and filter row above a table. */
export const tools = 'mb-3 flex flex-wrap items-center gap-2.5';
export const toolField = 'w-auto max-w-80 flex-[1_1_200px] max-sm:max-w-none';

/** Two columns: form on the left, document on the right. */
export const work = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start gap-5 max-xl:grid-cols-1';
export const formGrid = 'grid grid-cols-2 gap-x-3.5 gap-y-3 max-sm:grid-cols-1';
export const lbl = 'mb-1 block text-xs font-semibold';
export const acts = 'col-span-full flex flex-wrap gap-2.5 border-t border-t-rule pt-3.5';

export const tbl = 'w-full border-collapse text-base max-sm:text-sm '
  + '[&_th]:border-b-2 [&_th]:border-b-ink [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-mute '
  + '[&_td]:border-b [&_td]:border-b-rule [&_td]:px-2 [&_td]:py-2.5 [&_td]:align-top';
/** With tbl: on a phone every row becomes a card, cells are labelled from data-l. */
export const stack = 'max-sm:[&_thead]:hidden max-sm:[&_tr]:grid max-sm:[&_tr]:border-b max-sm:[&_tr]:border-b-rule max-sm:[&_tr]:py-2 '
  + 'max-sm:[&_td]:flex max-sm:[&_td]:justify-between max-sm:[&_td]:gap-3 max-sm:[&_td:empty]:hidden '
  + 'max-sm:[&_td]:before:text-xs max-sm:[&_td]:before:text-mute max-sm:[&_td]:before:content-[attr(data-l)]';
