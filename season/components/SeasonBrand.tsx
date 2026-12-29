import { st } from '../i18n';

export function SeasonBrand() {
  return (
    <div className="brand">
      <img src="/icon.svg" alt="" width={32} height={32} />
      <div>
        <strong>The Season, Probably</strong>
        <small>{st('subtitle')}</small>
      </div>
    </div>
  );
}
