import { describe, expect, it } from 'vitest';
import { chartAt, parseFronts } from './fronts';

const analysis = `ASUS02 KWBC 010000
CODSUS

CODED SURFACE FRONTAL POSITIONS
NWS WEATHER PREDICTION CENTER COLLEGE PARK MD

VALID 010100Z
HIGHS 1033 4361108 1033
4071141 xxx 3091231
LOWS 1008 5781183
TROF 4781179 4601188
COLD 4480990 4300993
4171003
STNRY 5110027 5110027
WARM 0401329 5101812

$$`;

const forecast = `CODSRP
24HR PROG VALID 311800Z
HIGHS 1034 5271 NaNNaN
COLD 4169 39105
36HR PROG VALID 010600Z
OCFNT 3875 4074 4172
$$`;

describe('front bulletins', () => {
  it('reads an analysis, across wrapped lines and the turn of the year', () => {
    const [chart, ...rest] = parseFronts(analysis, Date.UTC(2026, 11, 31, 23));
    expect(rest).toHaveLength(0);
    expect(chart.timeMs).toBe(Date.UTC(2027, 0, 1, 0));
    // No troughs, highs or lows, and no front made of one repeated point
    expect(chart.fronts.features.map((f) => f.properties.kind)).toEqual(['cold', 'warm']);
    const [cold, warm] = chart.fronts.features.map((f) => f.geometry.coordinates);
    expect(cold[0]).toEqual([-99, 44.8]);
    expect(cold[cold.length - 1]).toEqual([-100.3, 41.7]);
    expect(warm).toEqual([[-132.9, 4], [-181.2, 51]]);
  });

  it('reads both charts of a forecast', () => {
    const charts = parseFronts(forecast, Date.UTC(2026, 11, 30, 19));
    expect(charts.map((c) => c.timeMs)).toEqual([Date.UTC(2026, 11, 31, 18), Date.UTC(2027, 0, 1, 6)]);
    expect(charts[0].fronts.features[0].geometry.coordinates).toEqual([[-69, 41], [-105, 39]]);
    expect(charts[1].fronts.features[0].properties.kind).toBe('occluded');
  });

  it('shows no chart far from the selected time', () => {
    const charts = parseFronts(forecast, Date.UTC(2026, 11, 30, 19));
    expect(chartAt(charts, Date.UTC(2026, 11, 31, 20))).toBe(charts[0]);
    expect(chartAt(charts, Date.UTC(2027, 0, 1, 4))).toBe(charts[1]);
    expect(chartAt(charts, Date.UTC(2027, 0, 1, 10))).toBeNull();
    expect(chartAt([], 0)).toBeNull();
  });
});
