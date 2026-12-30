import { ct } from '../i18n';

export function ClimateBrand({ note }: { note?: string }) {
  return (
    <div className="brand">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={32} height={32} />
      <div>
        <strong>The Climate, Probably</strong>
        <small>{note ?? ct('subtitle')}</small>
      </div>
    </div>
  );
}
