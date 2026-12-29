import type { Map as MaplibreMap } from 'maplibre-gl';
import type { WeatherGrid } from './types';
import { sampleField } from './fieldData';

const COUNT_PER_MPX = 2200;
const MAX_PARTICLES = 2800;
const MAX_AGE = 85;
const FADE = 0.91;
const SPEED = 0.006;

export interface WindFrame {
  grid: WeatherGrid;
  fields: Float32Array[];
}

interface Particle {
  lon: number;
  lat: number;
  age: number;
}

export class WindParticles {
  private map: MaplibreMap;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private field: WindFrame[] | null = null;
  private particles: Particle[] = [];
  private running = false;
  private color = 'rgba(255, 255, 255, 0.82)';

  constructor(map: MaplibreMap, canvas: HTMLCanvasElement) {
    this.map = map;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.frame = this.frame.bind(this);
    this.clear = this.clear.bind(this);
    map.on('movestart', this.clear);
    map.on('move', this.clear);
    map.on('resize', this.clear);
  }

  setField(frames: Array<WindFrame | null | undefined> | null): void {
    const winds = (frames || []).filter((f): f is WindFrame => Boolean(f && f.fields.length === 2));
    this.field = winds.length ? winds : null;
    if (this.field && !this.running) {
      this.running = true;
      requestAnimationFrame(this.frame);
    }
    if (!this.field) this.clear();
  }

  clear(): void {
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  destroy(): void {
    this.running = false;
    this.field = null;
    this.map.off('movestart', this.clear);
    this.map.off('move', this.clear);
    this.map.off('resize', this.clear);
    this.clear();
  }

  private wind(lon: number, lat: number): [number, number] {
    if (!this.field) return [NaN, NaN];
    for (const f of this.field) {
      const u = sampleField(f.fields[0], f.grid, lon, lat);
      if (Number.isFinite(u)) return [u, sampleField(f.fields[1], f.grid, lon, lat)];
    }
    return [NaN, NaN];
  }

  private spawn(p: Particle): Particle {
    const b = this.map.getBounds();
    for (let k = 0; k < 8; k += 1) {
      p.lon = b.getWest() + Math.random() * (b.getEast() - b.getWest());
      p.lat = b.getSouth() + Math.random() * (b.getNorth() - b.getSouth());
      if (Number.isFinite(this.wind(p.lon, p.lat)[0])) break;
    }
    p.age = Math.floor(Math.random() * MAX_AGE);
    return p;
  }

  private frame(): void {
    if (!this.running) return;
    if (!this.field || !this.ctx) {
      this.running = false;
      return;
    }
    const { ctx, canvas, map } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const want = Math.min(
      MAX_PARTICLES,
      Math.round(((canvas.width * canvas.height) / (dpr * dpr) / 1e6) * COUNT_PER_MPX),
    );
    while (this.particles.length < want) this.particles.push(this.spawn({ lon: 0, lat: 0, age: 0 }));
    this.particles.length = Math.min(this.particles.length, want);

    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = `rgba(0, 0, 0, ${FADE})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.15 * dpr;
    ctx.beginPath();
    const scale = SPEED * 2 ** (4 - map.getZoom());
    for (const p of this.particles) {
      p.age += 1;
      const [u, v] = this.wind(p.lon, p.lat);
      if (p.age > MAX_AGE || !Number.isFinite(u) || !Number.isFinite(v)) {
        this.spawn(p);
        p.age = 0;
        continue;
      }
      const a = map.project([p.lon, p.lat]);
      p.lon = ((((p.lon + (u * scale) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)) + 180) % 360) + 360) % 360) - 180;
      p.lat += v * scale;
      if (Math.abs(p.lat) > 84) {
        this.spawn(p);
        p.age = 0;
        continue;
      }
      const b = map.project([p.lon, p.lat]);
      if (Math.hypot(b.x - a.x, b.y - a.y) < 80) {
        ctx.moveTo(a.x * dpr, a.y * dpr);
        ctx.lineTo(b.x * dpr, b.y * dpr);
      }
    }
    ctx.stroke();
    requestAnimationFrame(this.frame);
  }
}
