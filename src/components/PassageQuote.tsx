// A sentence a claim quotes.
//
// The words are the paper's: the validator dropped any claim whose quote is
// not in its passage word for word, so what shows here was checked before it
// arrived. One click opens the reader on the sentence, where span location
// marks it or says it could not.
import { ExternalLink, Quote } from 'lucide-react';
import type { Passage, PassageRef } from '@/lib/postdoc';
import { useStore } from '@/store';
import { href } from '@/router';

function passageReaderHref(passage: Passage, quote: string): string {
  const q = new URLSearchParams({ section: passage.sectionId, quote });
  return href(`/biorepo/paper/${passage.paperId}?${q.toString()}`);
}

export function PassageQuote({ cite, passage }: { cite: PassageRef; passage: Passage | undefined }) {
  const title = useStore((s) => (passage ? s.papers.find((p) => p.id === passage.paperId)?.title : undefined));
  return (
    <figure className="border-l-2 border-accent/70 pl-2.5 py-0.5" data-testid="passage-quote">
      <blockquote className="text-body text-ink">
        <Quote size={10} className="inline mr-1 -mt-0.5 text-ink-soft" aria-hidden />
        {cite.quote}
      </blockquote>
      <figcaption className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-caption text-ink-soft">
        {passage ? (
          <>
            {title ? (
              <span className="truncate max-w-[56ch]" title={title}>
                {title}
              </span>
            ) : (
              <span title={passage.paperId}>A document that is not in this project</span>
            )}
            <span>· {passage.heading}</span>
            <a
              className="inline-flex items-center gap-1 hover:text-accent"
              href={passageReaderHref(passage, cite.quote)}
              data-testid="quote-in-reader"
            >
              Open passage <ExternalLink size={10} aria-hidden />
            </a>
          </>
        ) : (
          <span title={cite.passageId}>The source passage was not saved with this answer.</span>
        )}
      </figcaption>
    </figure>
  );
}
