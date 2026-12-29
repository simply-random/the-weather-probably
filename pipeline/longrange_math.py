"""Shared grid, period, and tercile-probability math for long-range pipelines."""

from __future__ import annotations

from typing import Dict, Tuple

import numpy as np

LONGRANGE_GRID: Dict[str, object] = {
    'type': 'll',
    'nx': 360,
    'ny': 181,
    'lon0': 0.0,
    'lat0': 90.0,
    'step': 1.0,
}

POINT_BLOCK = 8
PROB_THRESHOLD = 40.0

# Subseasonal forecast windows (hours from 00Z init, inclusive end).
SUBSEASONAL_PERIODS: Dict[str, Tuple[int, int]] = {
    'w2': (168, 336),   # Days 8–14
    'w3': (336, 504),   # Days 15–21
    'w4': (504, 672),   # Days 22–28
    'w34': (336, 672),  # Days 15–28 (CPC Weeks 3–4)
    'w5': (672, 840),   # Days 29–35
}

# Initial lead-dependent shrinkage toward 33.3% (refined from reforecast skill in Phase 4).
DEFAULT_SHRINK: Dict[str, float] = {
    'w2': 0.10,
    'w3': 0.20,
    'w4': 0.28,
    'w34': 0.22,
    'w5': 0.35,
}

# Map-grid quantization scale: signed probability in [-100, 100] stored in 0.1% steps.
PROB_SCALE = 0.1
TEMP_ANOM_SCALE = 0.1    # 0.1 °C
PRECIP_ANOM_SCALE = 1.0  # 1% of usual


def regrid_0p5_to_1p0(arr: np.ndarray) -> np.ndarray:
    """Downsample a 0.5° global grid (361, 720) to 1.0° (181, 360), row 0 north."""
    if arr.shape == (181, 360):
        return arr.astype(np.float32, copy=False)
    if arr.shape != (361, 720):
        raise ValueError(f'Expected (361, 720) or (181, 360), got {arr.shape}')
    # Subsample exact 1° coordinates (0, 2, 4, ...) with 3x3 box smoothing on interior points
    a = arr.astype(np.float32, copy=False)
    out = a[::2, ::2].copy()
    # Light 2-point longitude wrap smoothing on interior rows to reduce aliasing
    interior = a[1:-1, :]
    west = np.roll(interior, 1, axis=1)
    east = np.roll(interior, -1, axis=1)
    smooth = 0.25 * (west + 2.0 * interior + east)
    out[1:-1, :] = 0.5 * out[1:-1, :] + 0.25 * smooth[0::2, ::2] + 0.25 * smooth[1::2, ::2]
    return out


def tercile_probs(
    members: np.ndarray,
    t33: np.ndarray,
    t67: np.ndarray,
    shrink: float = 0.0,
) -> Tuple[np.ndarray, np.ndarray]:
    """Return integer (p_below, p_above) in [0, 100] with p_below + p_above <= 100.

    `members` has shape (M, ny, nx); `t33` and `t67` have shape (ny, nx).
    """
    finite = np.isfinite(members)
    count = np.maximum(finite.sum(axis=0), 1)
    raw_below = (finite & (members < t33[None, :, :])).sum(axis=0) * (100.0 / count)
    raw_above = (finite & (members > t67[None, :, :])).sum(axis=0) * (100.0 / count)

    s = max(0.0, min(1.0, float(shrink)))
    pb = (1.0 - s) * raw_below + s * (100.0 / 3.0)
    pa = (1.0 - s) * raw_above + s * (100.0 / 3.0)

    pb_i = np.rint(np.clip(pb, 0.0, 100.0)).astype(np.int16)
    pa_i = np.rint(np.clip(pa, 0.0, 100.0)).astype(np.int16)
    overflow = (pb_i + pa_i) - 100
    over = overflow > 0
    if np.any(over):
        # Trim the larger side by overflow so p_below + p_above <= 100
        trim_a = over & (pa_i >= pb_i)
        trim_b = over & ~trim_a
        pa_i[trim_a] -= overflow[trim_a]
        pb_i[trim_b] -= overflow[trim_b]
    return pb_i, pa_i


def signed_map_prob(
    p_below: np.ndarray,
    p_above: np.ndarray,
    threshold: float = PROB_THRESHOLD,
) -> np.ndarray:
    """Encode the most likely tercile category into a single signed probability in [-100, 100].

    +p_above when above-usual leads and >= threshold;
    -p_below when below-usual leads and >= threshold;
    0.0 when equal chances or near-usual leads.
    """
    pb = p_below.astype(np.float32)
    pa = p_above.astype(np.float32)
    pn = 100.0 - pb - pa
    out = np.zeros_like(pa, dtype=np.float32)
    above_wins = (pa >= threshold) & (pa >= pb) & (pa >= pn)
    below_wins = (pb >= threshold) & (pb > pa) & (pb >= pn)
    out[above_wins] = pa[above_wins]
    out[below_wins] = -pb[below_wins]
    return out


def compute_anomaly(var: str, members: np.ndarray, clim_mean: np.ndarray) -> np.ndarray:
    """Ensemble-mean anomaly: °C for temp, % of usual for precip."""
    mean = np.nanmean(members, axis=0).astype(np.float32)
    if var == 'temp':
        return mean - clim_mean.astype(np.float32)
    denom = np.maximum(clim_mean.astype(np.float32), 1.0)
    pct = ((mean - clim_mean.astype(np.float32)) / denom) * 100.0
    return np.clip(pct, -100.0, 400.0).astype(np.float32)


def rpss_tercile(
    p_below: np.ndarray,
    p_above: np.ndarray,
    obs_cat: np.ndarray,
) -> np.ndarray:
    """Compute Ranked Probability Skill Score (RPSS) for 3-category tercile forecasts.

    `p_below`, `p_above`: arrays of shape (N, ny, nx) in [0, 100].
    `obs_cat`: integer array (N, ny, nx) with 0=below, 1=near, 2=above.
    Returns RPSS array (ny, nx) in (-inf, 1]; >0 beats climatology (33/33/33).
    """
    fb = np.clip(p_below.astype(np.float64) / 100.0, 0.0, 1.0)
    fa = np.clip(p_above.astype(np.float64) / 100.0, 0.0, 1.0)
    fn = np.clip(1.0 - fb - fa, 0.0, 1.0)

    # Cumulative forecast probabilities: F1 = fb, F2 = fb + fn
    f1 = fb
    f2 = fb + fn
    # Cumulative observed indicators: O1 = (obs == 0), O2 = (obs <= 1)
    o1 = (obs_cat == 0).astype(np.float64)
    o2 = (obs_cat <= 1).astype(np.float64)

    rps = (f1 - o1) ** 2 + (f2 - o2) ** 2
    # Climatology (1/3, 1/3, 1/3) has F1 = 1/3, F2 = 2/3
    rps_clim = (1.0 / 3.0 - o1) ** 2 + (2.0 / 3.0 - o2) ** 2

    mean_rps = np.nanmean(rps, axis=0)
    mean_clim = np.maximum(np.nanmean(rps_clim, axis=0), 1e-9)
    return (1.0 - mean_rps / mean_clim).astype(np.float32)


def skill_based_shrink(skill: np.ndarray) -> np.ndarray:
    """Map local RPSS to a probability shrinkage factor in [0.10, 0.85]."""
    return np.clip(1.0 - 2.0 * skill.astype(np.float32), 0.10, 0.85).astype(np.float32)


def apply_skill_mask(s_prob: np.ndarray, skill: np.ndarray, min_skill: float = 0.0) -> np.ndarray:
    """Mask out cells whose reforecast skill is <= min_skill (NaN -> unshaded on map)."""
    out = s_prob.astype(np.float32).copy()
    out[skill <= min_skill] = np.nan
    return out
