import airIcon from '../air/public/icon.svg?url';
import climateIcon from '../climate/public/icon.svg?url';
import groundIcon from '../ground/public/icon.svg?url';
import mountainIcon from '../mountain/public/icon.svg?url';
import oceanIcon from '../ocean/public/icon.svg?url';
import weatherIcon from '../public/icon.svg?url';
import seasonIcon from '../season/public/icon.svg?url';
import skyIcon from '../sky/public/icon.svg?url';
import tripIcon from '../trip/public/icon.svg?url';
import { HUB_APP_META, HUB_APP_URL, type HubAppMeta } from '../shared/hubApps';

export interface AppEntry extends HubAppMeta {
  icon: string;
}

const APP_ICONS: Record<string, string> = {
  weather: weatherIcon,
  season: seasonIcon,
  climate: climateIcon,
  sky: skyIcon,
  ocean: oceanIcon,
  air: airIcon,
  ground: groundIcon,
  trip: tripIcon,
  mountain: mountainIcon,
};

export const HUB_APPS: readonly AppEntry[] = HUB_APP_META.map((app) => ({
  ...app,
  icon: APP_ICONS[app.id],
}));

export { HUB_APP_URL };
