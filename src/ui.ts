// Tailwind class sets shared by several components.
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Button looks on top of the default secondary <button> (see tailwind.css). */
export const btn = {
  hot: 'border-acc bg-acc text-white hover:bg-acchov hover:border-acchov',
  quiet: 'border-transparent bg-transparent text-accink hover:bg-soft',
  warn: 'border-bad/50 bg-transparent text-bad hover:bg-badbg',
  link: 'min-h-0 rounded-sm border-0 bg-transparent p-0 text-accink underline hover:bg-transparent',
  icon: 'size-9 border-transparent bg-transparent p-0 text-mute hover:bg-soft hover:text-ink',
};
/** <label> with a hidden file input, shaped like a button. */
export const fileBtn = 'inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-field bg-card px-3.5 font-medium hover:bg-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-acc pointer-coarse:min-h-11';

export const note = 'text-xs text-mute';
export const panel = 'rounded-xl border border-rule bg-card p-5 max-sm:p-4';
/** Page heading: title on the left, actions on the right. */
export const head = 'mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3';
export const actions = 'flex flex-wrap items-center gap-2';
export const empty = 'mx-auto flex max-w-[52ch] flex-col items-center gap-4 px-4 py-14 text-center text-mute';

/** Search and filter row above a table. */
export const tools = 'mb-3 flex flex-wrap items-center gap-2';
export const toolField = 'w-[280px] max-sm:w-full';

export const formGrid = 'grid grid-cols-2 gap-x-4 gap-y-3.5 max-sm:grid-cols-1';
export const lbl = 'mb-1 block text-xs font-medium text-mute';
export const acts = 'col-span-full mt-1 flex flex-wrap gap-2 border-t border-t-rule pt-4';

/** Frame of a table that fills its panel. */
export const tblBox = 'overflow-x-auto rounded-xl border border-rule bg-card';
export const tbl = 'w-full border-collapse text-sm '
  + '[&_th]:border-b [&_th]:border-b-rule [&_th]:bg-soft [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:align-bottom [&_th]:text-xs [&_th]:leading-tight [&_th]:font-medium [&_th]:text-mute '
  + '[&_td]:border-b [&_td]:border-b-rule [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top [&_tbody_tr:last-child_td]:border-b-0';
/** Row that opens something on click. */
export const rowLink = 'cursor-pointer transition-colors duration-100 hover:bg-soft';
/** With tbl: on a phone every row becomes a card, cells are labelled from data-l. */
export const stack = 'max-sm:[&_thead]:hidden max-sm:[&_tr]:grid max-sm:[&_tr]:gap-1 max-sm:[&_tr]:border-b max-sm:[&_tr]:border-b-rule max-sm:[&_tr]:px-4 max-sm:[&_tr]:py-3 max-sm:[&_tr:last-child]:border-b-0 '
  + 'max-sm:[&_td]:flex max-sm:[&_td]:justify-between max-sm:[&_td]:gap-4 max-sm:[&_td]:border-b-0 max-sm:[&_td]:p-0 max-sm:[&_td]:text-right max-sm:[&_td:empty]:hidden '
  + 'max-sm:[&_td]:before:shrink-0 max-sm:[&_td]:before:text-left max-sm:[&_td]:before:text-mute max-sm:[&_td]:before:content-[attr(data-l)]';
