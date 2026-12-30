// A train pureOS's proposer proposed, as the service sent it: what is missing
// at the top, then each unit in order with its reason alongside it: the
// property its rule read and the artifact that holds that property (a link to
// BioRepo → Computed results), in the service's words.
//
// Nothing here decides or computes. The units, their order, every reason and
// every missing property are the service's (`core/openferment_core/pureos/
// proposer.py`), and no number on it comes from the browser: a reason's words
// carry none, and a property's value is read on its artifact's page. A
// proposal types no parameter value; every one stays at its library default
// or waits for a person in the Builder.
//
// pureOS's page shows a proposal here once it comes back; the Builder
// (/pureos/build/:trainId) opens the same proposal from the store
// (`proposedTrains`) and mounts `ProposalFor` and `ProposalMissingList` above its
// steps and `ProposalReasonLine` alongside each unit's card.
import { href } from '@/router';
import { useStore } from '@/store';
import { strainWords } from '@/lib/catalogues';
import { sentence } from '@/lib/fermos';
import { productWords } from '@/lib/geneos';
import { builderPath, unitWords, type ProposalMissing, type ProposalReason, type TrainProposal } from '@/lib/pureos';
import { Callout, Card } from '@/components/ui';

const LINK = 'text-accent hover:underline inline-flex items-center';

/** The property a rule read (`ProposalReason.property`), as a sentence says it. */
const PROPERTY_WORDS: Record<string, string> = {
  boilingPoint: 'boiling point',
  class: 'product class',
  location: 'location in the cell or broth',
  molecularWeight: 'molecular weight',
  sequence: 'amino acid sequence',
};
const propertyWords = (property: string) => PROPERTY_WORDS[property] ?? property;

/** What a proposal is for: its product, the strain it is made in and the product's class. */
export function ProposalFor({ proposal }: { proposal: TrainProposal }) {
  const strain = useStore((s) => s.strains.find((x) => x.id === proposal.host));
  return (
    <>
      For {productWords(proposal.product).short}, {proposal.productClass ? `a ${proposal.productClass}` : 'product class not recorded'}, made in{' '}
      {strain ? strainWords(strain) : proposal.host}
    </>
  );
}

/** The properties the rules needed and nothing holds, each with why: shown first. */
export function ProposalMissingList({ missing }: { missing: ProposalMissing[] }) {
  if (!missing.length) return null;
  return (
    <div data-testid="proposal-missing-list">
      <Callout kind="warn" title="Missing properties required by the rules">
        <ul className="space-y-1">
          {missing.map((m) => (
            <li key={`${m.property}-${m.why}`} data-testid="proposal-missing" data-property={m.property}>
              {propertyWords(m.property)}: {m.why}
            </li>
          ))}
        </ul>
      </Callout>
    </div>
  );
}

/** One unit's reason: the property its rule read, the artifact that holds it, and why. */
export function ProposalReasonLine({ reason }: { reason: ProposalReason }) {
  return (
    <div
      className="text-caption text-ink-soft"
      data-testid="proposal-reason"
      data-unit={reason.unitId}
      data-rule={reason.rule}
      data-property={reason.property}
      data-artifact={reason.artifactId ?? ''}
    >
      <div>
        Based on the product&rsquo;s {propertyWords(reason.property)}
        {reason.artifactId ? (
          <>
            {' '}in a{' '}
            <a className={LINK} href={href(`/biorepo/artifacts/${reason.artifactId}`)} data-testid="proposal-artifact">
              saved result
            </a>
          </>
        ) : (
          ' from the products catalogue'
        )}
      </div>
      <div className="text-body text-ink-soft" data-testid="proposal-words">
        {reason.words}
      </div>
    </div>
  );
}

/**
 * A proposal whole: what it is for, what is missing, the units in order each
 * with its reason, the notes, and where it opens in the Builder (`trainId` is
 * the id this browser kept it under, or null when nothing was proposed).
 */
export function ProposedTrainView({ proposal, trainId }: { proposal: TrainProposal; trainId: string | null }) {
  const strain = useStore((s) => s.strains.find((x) => x.id === proposal.host));
  const reasons = new Map(proposal.reasons.map((r) => [r.unitId, r]));
  const units = proposal.train?.units ?? [];
  return (
    <div className="space-y-3" data-testid="pureos-proposal" data-product={proposal.product} data-train={trainId ?? ''}>
      <p className="text-body text-ink">
        <ProposalFor proposal={proposal} />.
      </p>
      <ProposalMissingList missing={proposal.missing} />
      {units.length === 0 ? (
        <p className="text-body text-ink-soft" data-testid="proposal-none">
          No train proposed. The rules need the properties listed above.
        </p>
      ) : (
        <Card className="px-4 py-1">
          <ol>
            {units.map((u) => {
              const reason = reasons.get(u.id);
              const outlets = Object.entries(u.outlets ?? {});
              return (
                <li key={u.id} className="py-2.5 border-b border-line/70 last:border-0" data-testid="proposal-unit" data-unit={u.id} data-type={u.type}>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-num text-body text-ink">{u.id}</span>
                    <span className="text-body text-ink">{unitWords(u.type)}</span>
                    {outlets.length > 0 && (
                      <span className="text-caption text-ink-soft">
                        {outlets.map(([port, route]) => `${port} ${route}`).join(' · ')}
                      </span>
                    )}
                  </div>
                  {reason && <ProposalReasonLine reason={reason} />}
                </li>
              );
            })}
          </ol>
        </Card>
      )}
      {proposal.notes.length > 0 && (
        <ul className="text-caption text-ink-soft list-disc pl-5 space-y-0.5" data-testid="proposal-notes">
          {proposal.notes.map((note) => (
            <li key={note}>{sentence(strain ? note.replace(proposal.host, strainWords(strain)) : note)}</li>
          ))}
        </ul>
      )}
      {trainId && (
        <p className="text-body">
          <a className={LINK} href={href(builderPath(trainId))} data-testid="proposal-open-builder">
            Open in the Builder
          </a>{' '}
          <span className="text-caption text-ink-soft">
            to enter the missing values and run it. All other parameters use library defaults.
          </span>
        </p>
      )}
    </div>
  );
}
