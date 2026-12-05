export function MovementHeading({
  numeral,
  caption,
  title,
  id,
}: {
  numeral: string;
  caption: string;
  title: string;
  id: string;
}) {
  return (
    <div>
      <span aria-hidden="true">{numeral}</span>
      <div>
        <p>{caption}</p>
        <h2 id={id}>{title}</h2>
      </div>
    </div>
  );
}
