import { type ButtonHTMLAttributes, type ReactNode, useId } from 'react'

const VARIANT = {
  primary: 'bg-primary text-on-primary hover:opacity-90',
  quiet: 'border border-line bg-surface hover:border-primary',
  bare: 'hover:bg-sunken',
}

export const Button = ({ variant = 'quiet', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANT }) => (
  <button type="button" {...props} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold transition disabled:opacity-45 ${VARIANT[variant]} ${className}`} />
)

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
  </label>
)

export const Slider = ({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) => (
  <label className="block">
    <span className="flex justify-between text-sm"><b className="font-semibold">{label}</b><span className="tabular-nums text-muted">{value}{unit}</span></span>
    <input type="range" value={value} min={min} max={max} step={step} onChange={(e) => onChange(+e.target.value)} />
  </label>
)

type Choice<T> = { value: T; label: string; hint?: string }

export function Choices<T extends string | number>({ label, value, options, onChange, columns = options.length }: { label: string; value: T | null; options: Choice<T>[]; onChange: (v: T) => void; columns?: number }) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <label key={o.value} className="flex min-h-11 flex-col justify-center rounded-lg border border-line bg-surface px-2.5 py-2 text-center text-sm font-semibold transition has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
            <input type="radio" name={name} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
            {o.hint && <span className="text-xs font-normal opacity-80">{o.hint}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-primary" />
    {label}
  </label>
)

export const Alert = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div role="alert" className="rounded-lg border border-danger bg-surface p-3 text-sm">
    <b className="text-danger">{title}</b>
    {children && <p className="mt-0.5">{children}</p>}
  </div>
)
