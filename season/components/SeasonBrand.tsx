import { st } from '../i18n';

export function SeasonBrand({ note }: { note?: string }) {
  return (
    <div className="brand">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={32} height={32} />
      <div>
        <strong>The Season, Probably</strong>
        <small>{note ?? st('subtitle')}</small>
      </div>
    </div>
  );
}
