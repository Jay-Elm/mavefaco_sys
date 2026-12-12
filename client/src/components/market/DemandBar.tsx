/**
 * One bar of a demand ranking, drawn against `scale` (barScale). A value
 * above the scale fills the width and carries a break mark (two slashes):
 * the bar is cut, and the tonnes beside it give its size.
 */
export default function DemandBar({ value, scale, dark, thin }: { value: number; scale: number; dark: boolean; thin?: boolean }) {
  const cut = value > scale
  return (
    <span className="relative block" title={cut ? 'Bar cut to keep the others readable; see the tonnes' : undefined}>
      <span
        className={`block ${thin ? 'h-2.5' : 'h-3.5'} rounded-r ${dark ? 'bg-paddy' : 'bg-paddy/40'}`}
        style={{ width: cut ? '100%' : `${Math.max(0.5, (value / scale) * 100)}%` }}
      />
      {cut && (
        <>
          <span className="absolute -top-0.5 -bottom-0.5 right-[12%] w-[3px] -skew-x-[25deg] bg-white" />
          <span className="absolute -top-0.5 -bottom-0.5 right-[calc(12%+6px)] w-[3px] -skew-x-[25deg] bg-white" />
        </>
      )}
    </span>
  )
}
