import type { Guide } from '../guide'

export const Help = ({ guide }: { guide: Guide }) => (
  <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
    <section>
      <h2 className="mb-3 font-semibold">Cara pakai</h2>
      <ol className="space-y-3">
        {guide.steps.map((step, i) => (
          <li key={step} className="flex gap-3">
            <i className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-on-primary not-italic" aria-hidden="true">{i + 1}</i>
            <p className="pt-0.5">{step}</p>
          </li>
        ))}
      </ol>
    </section>
    <section>
      <h2 className="mb-3 font-semibold">Berguna untuk</h2>
      <ul className="list-disc space-y-1.5 pl-5 marker:text-petal">{guide.uses.map((use) => <li key={use}>{use}</li>)}</ul>
    </section>
    <p className="border-t border-line pt-4 text-sm text-muted sm:col-span-2">{guide.note}</p>
  </div>
)
