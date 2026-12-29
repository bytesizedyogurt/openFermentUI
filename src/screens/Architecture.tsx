// The component architecture, made visible (§2.2 reversed).
//
// This screen renders the architecture as the thing it actually is: a
// pipeline with a direction, the components named but not built, the code
// with no name of its own, and one layer where the arrow reverses.
//
// It is also the glossary, and the map of the destinations: every component
// below is owned by one destination on the rail. A reader who has met a few
// names in the rail sees the whole architecture here, including which parts
// have nothing there yet.
import { ArrowDown, CircleDashed, FileCode2, Tag } from 'lucide-react';
import {
  COMPONENTS,
  LAYERS,
  UNNAMED,
  componentsInLayer,
  isBuilt,
  type ComponentDef,
} from '@/data/components';
import { DESCRIPTOR } from '@/data/nav';
import { COMPONENT_ROLE } from '@/components/ComponentTag';
import { Callout, Card, Explain, PageHeader, SectionTitle, cx } from '@/components/ui';

function ComponentRow({ c }: { c: ComponentDef }) {
  const built = isBuilt(c);
  return (
    <li
      className={cx(
        'py-2.5 border-b border-line/70 last:border-0',
        !built && 'opacity-70',
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span
          className={cx('font-num text-body', built ? 'text-ink' : 'text-ink-soft')}
          title={COMPONENT_ROLE[c.name]}
        >
          {c.name}
        </span>
        {DESCRIPTOR[c.name] && (
          <span className="text-caption text-ink-soft">{DESCRIPTOR[c.name]}</span>
        )}
        {/* Which destination owns this. Shown on machinery rather than on
            destinations, where it would just repeat the name. */}
        {c.owner !== c.name && (
          <span className="text-caption text-ink-soft">
            inside <span className="text-ink">{c.owner}</span>
          </span>
        )}
        {c.surfacedAs ? (
          <span className="text-caption text-ink-soft">
            · shown as <span className="text-ink">{c.surfacedAs}</span>
          </span>
        ) : (
          <span className="chip text-ink-soft text-[11px] py-0 inline-flex items-center gap-1">
            <CircleDashed size={11} aria-hidden />
            not built
          </span>
        )}
      </div>
      <div className="text-body text-ink-soft mt-0.5">{c.role}</div>
      {built && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
          {c.livesIn.map((path) => (
            <span
              key={path}
              className="font-num text-caption text-ink-soft inline-flex items-center gap-1"
            >
              <FileCode2 size={11} aria-hidden />
              {path}
            </span>
          ))}
        </div>
      )}
    </li>
  );
}

export default function Architecture() {
  const built = COMPONENTS.filter(isBuilt).length;

  return (
    <>
      <PageHeader
        eyebrow="Settings · Architecture"
        title="Components"
        subtitle="The tools in the navigation rail and the components in each one."
      />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mb-4 text-caption text-ink-soft">
        <span>
          <span className="font-num text-ink">{COMPONENTS.length}</span> components
        </span>
        <span>
          <span className="font-num text-accent">{built}</span> built ·{' '}
          <span className="font-num text-ink">{COMPONENTS.length - built}</span> named but not built
        </span>
        <span>
          <span className="font-num text-ink">{LAYERS.length}</span> layers
        </span>
        <span className="inline-flex items-center gap-1">
          Finding a tool
          <Explain label="How to find a tool by another name">
            Each tool has a short description in the navigation menu. You can also search the command palette by function.
            For example, type &ldquo;library&rdquo; to find BioRepo.
          </Explain>
        </span>
      </div>

      {COMPONENTS.length > built && (
        <Callout kind="info" title="Planned components">
          These components are planned and have no code yet.
        </Callout>
      )}

      <div className="mt-5 space-y-5">
        {LAYERS.map((layer, i) => {
          const items = componentsInLayer(layer.id);
          const layerBuilt = items.filter(isBuilt).length;
          return (
            <section key={layer.id} aria-labelledby={`layer-${i}`}>
              <SectionTitle
                right={
                  <span className="font-num text-caption text-ink-soft">
                    {layerBuilt}/{items.length} built
                  </span>
                }
              >
                <span id={`layer-${i}`}>{layer.id}</span>
              </SectionTitle>
              <p className="text-body text-ink-soft mb-2 max-w-3xl">{layer.blurb}</p>
              <Card className="px-4 py-1">
                <ul>
                  {items.map((c) => (
                    <ComponentRow key={c.name} c={c} />
                  ))}
                  {/* Code in this layer that has no name. Primer used to name
                      the unit engine and now names the Learn screens; the
                      engine was not handed a replacement on the spot. It is on
                      the map as unnamed rather than quietly dropped. */}
                  {UNNAMED.filter((u) => u.layer === layer.id).map((u) => (
                    <li key={u.what} className="py-2.5 border-b border-line/70 last:border-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="font-serif italic text-body text-ink-soft">{u.what}</span>
                        <span className="chip text-ink-soft text-[11px] py-0 inline-flex items-center gap-1">
                          <Tag size={11} aria-hidden />
                          no name yet
                        </span>
                      </div>
                      <div className="text-body text-ink-soft mt-0.5">{u.role}</div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                        {u.livesIn.map((path) => (
                          <span
                            key={path}
                            className="font-num text-caption text-ink-soft inline-flex items-center gap-1"
                          >
                            <FileCode2 size={11} aria-hidden />
                            {path}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
              {i < LAYERS.length - 1 && (
                <div className="flex justify-center mt-3 text-ink-soft/40" aria-hidden>
                  <ArrowDown size={16} />
                </div>
              )}
            </section>
          );
        })}
      </div>

      <div className="mt-6">
        <Callout kind="warn" title="Bench tests check the predictions">
          The other groups work with literature, models and calculations. A runbook states predictions that can be tested.
          A deposition records what was measured at the bench, so the two can be compared.
        </Callout>
      </div>
    </>
  );
}
