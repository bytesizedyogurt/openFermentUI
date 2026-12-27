// A person's notes as they wrote them, with each address of the map in them a way there.
const PAGE = /(#\/(?:country|good|site|case|compare)\/[\w%/.?=&-]*[\w%=])/;
export function Noted({ text }: { text: string }) {
  return (
    <>
      {text.split(PAGE).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} className="underline underline-offset-2" title={part} data-testid="noted-page">
            this page of the map
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}
