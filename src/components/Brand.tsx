/** The app's logo and name, with an optional line under it. The name is the same in every language. */
export function Brand({ note }: { note?: string }) {
  return (
    <div className="brand">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={32} height={32} />
      <div>
        <strong>The Weather, Probably</strong>
        {note && <small>{note}</small>}
      </div>
    </div>
  );
}
