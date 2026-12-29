import type { CustomLayerInterface, CustomRenderMethodInput, Map as MaplibreMap } from 'maplibre-gl';
import type { WeatherGrid } from './types';
import type { RampTexels } from './ramps';

const VERT = `#version 300 es
uniform mat4 u_matrix;
in vec2 a_pos;
out vec2 v_merc;
void main() {
  v_merc = a_pos;
  gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D u_field;
uniform sampler2D u_field_b;
uniform sampler2D u_ramp;
uniform int u_type;
uniform int u_wrap;
uniform int u_vector;
uniform float u_mix;
uniform vec4 u_lcc;
uniform vec4 u_cell;
uniform vec2 u_size;
uniform vec2 u_range;
uniform float u_opacity;
uniform int u_categorical;
in vec2 v_merc;
out vec4 frag;
const float PI = 3.141592653589793;
const float RAD = PI / 180.0;

float valueAt(sampler2D tex, ivec2 p) {
  vec4 t = texelFetch(tex, p, 0);
  if (u_vector == 1) return (t.r < -1e29 || t.g < -1e29) ? -1e30 : length(t.rg);
  return t.r;
}

float sampleContinuous(sampler2D tex, int c0, int c1, int r0, int r1, float fx, float fy) {
  float a = valueAt(tex, ivec2(c0, r0));
  float b = valueAt(tex, ivec2(c1, r0));
  float c = valueAt(tex, ivec2(c0, r1));
  float d = valueAt(tex, ivec2(c1, r1));
  if (a < -1e29 || b < -1e29 || c < -1e29 || d < -1e29) return -1e30;
  return mix(mix(a, b, fx), mix(c, d, fx), fy);
}

vec4 sampleCategorical(sampler2D tex, int c0, int c1, int r0, int r1, float fx, float fy) {
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    int ox = k & 1;
    int oy = k >> 1;
    float w = (ox == 1 ? fx : 1.0 - fx) * (oy == 1 ? fy : 1.0 - fy);
    float code = valueAt(tex, ivec2(ox == 1 ? c1 : c0, oy == 1 ? r1 : r0));
    if (code < 0.5) continue;
    vec4 cc = texelFetch(u_ramp, ivec2(int(code + 0.5), 0), 0);
    acc += vec4(cc.rgb * cc.a, cc.a) * w;
  }
  return acc;
}

vec2 gridRC(int type, vec4 lcc, vec4 cell, float lon, float lat) {
  if (type == 0) {
    float rho = lcc.y / pow(tan(PI / 4.0 + lat * RAD / 2.0), lcc.x);
    float dlon = mod(lon - lcc.w + 540.0, 360.0) - 180.0;
    float th = lcc.x * dlon * RAD;
    float x = rho * sin(th);
    float y = lcc.z - rho * cos(th);
    return vec2((cell.y - y) / cell.w, (x - cell.x) / cell.z);
  }
  if (type == 2) {
    // lcc holds the sine and cosine of the tilt
    float phi = lat * RAD;
    float dl = (lon - lcc.w) * RAD;
    float x = cos(phi) * cos(dl);
    float y = cos(phi) * sin(dl);
    float z = sin(phi);
    float rlat = asin(clamp(lcc.y * z - lcc.x * x, -1.0, 1.0)) / RAD;
    float rlon = atan(y, lcc.y * x + lcc.x * z) / RAD;
    return vec2((cell.y - rlat) / cell.z, (rlon - cell.x) / cell.z);
  }
  return vec2((cell.y - lat) / cell.z, mod(lon - cell.x + 720.0, 360.0) / cell.z);
}

bool inside(vec2 rc, vec2 size, int wrap) {
  if (wrap == 1) return rc.x >= 0.0 && rc.x <= size.y - 1.0;
  return rc.x >= 0.0 && rc.y >= 0.0 && rc.x <= size.y - 1.0 && rc.y <= size.x - 1.0;
}

void main() {
  float lon = fract(v_merc.x) * 360.0 - 180.0;
  float lat = atan(sinh(PI * (1.0 - 2.0 * v_merc.y))) / RAD;
  vec2 rc = gridRC(u_type, u_lcc, u_cell, lon, lat);
  if (!inside(rc, u_size, u_wrap)) discard;
  int nx = int(u_size.x);
  int ny = int(u_size.y);
  int r0 = clamp(int(floor(rc.x)), 0, ny - 2);
  int r1 = r0 + 1;
  int c0 = u_wrap == 1 ? ((int(floor(rc.y)) % nx) + nx) % nx : clamp(int(floor(rc.y)), 0, nx - 2);
  int c1 = u_wrap == 1 ? (c0 + 1) % nx : c0 + 1;
  float fx = u_wrap == 1 ? (rc.y - floor(rc.y)) : clamp(rc.y - float(c0), 0.0, 1.0);
  float fy = clamp(rc.x - float(r0), 0.0, 1.0);
  if (u_categorical == 1) {
    vec4 acc = sampleCategorical(u_field, c0, c1, r0, r1, fx, fy);
    if (u_mix > 0.001) {
      vec4 accB = sampleCategorical(u_field_b, c0, c1, r0, r1, fx, fy);
      acc = mix(acc, accB, u_mix);
    }
    if (acc.a < 0.02) discard;
    frag = acc * u_opacity;
    return;
  }
  float v = sampleContinuous(u_field, c0, c1, r0, r1, fx, fy);
  if (v < -1e29) discard;
  if (u_mix > 0.001) {
    float vB = sampleContinuous(u_field_b, c0, c1, r0, r1, fx, fy);
    if (vB > -1e29) v = mix(v, vB, u_mix);
  }
  float k = clamp((v - u_range.x) / (u_range.y - u_range.x), 0.0, 1.0);
  vec4 col = texture(u_ramp, vec2(k, 0.5));
  frag = vec4(col.rgb, 1.0) * col.a * u_opacity;
}`;

const BLANK = -1e30;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('weather layer shader allocation failed');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`weather layer shader: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

export function gridUniforms(g: WeatherGrid): {
  type: number;
  wrap: number;
  lcc: [number, number, number, number];
  cell: [number, number, number, number];
} {
  if (g.type === 'lcc') {
    const rad = Math.PI / 180;
    const p1 = g.lat1 * rad;
    const p2 = g.lat2 * rad;
    const t = (p: number) => Math.tan(Math.PI / 4 + p / 2);
    const n = Math.abs(p1 - p2) < 1e-9
      ? Math.sin(p1)
      : Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(t(p2) / t(p1));
    const FR = (g.R * Math.cos(p1) * t(p1) ** n) / n;
    const rho0 = FR / t(g.lat0 * rad) ** n;
    return {
      type: 0,
      wrap: 0,
      lcc: [n, FR, rho0, g.lon0],
      cell: [g.x0, g.y0, g.dx, g.dy],
    };
  }
  if (g.type === 'rll') {
    const tilt = (g.lat0 * Math.PI) / 180;
    return { type: 2, wrap: 0, lcc: [Math.sin(tilt), Math.cos(tilt), 0, g.lon0], cell: [g.x0, g.y0, g.step, 0] };
  }
  const wrap = Math.abs(g.nx * g.step - 360) < g.step * 0.5 ? 1 : 0;
  return { type: 1, wrap, lcc: [0, 0, 0, 0], cell: [g.lon0, g.lat0, g.step, 0] };
}

interface FieldData {
  grid?: WeatherGrid;
  tex?: Float32Array;
  texB?: Float32Array | null;
  vector?: boolean;
  ramp?: RampTexels;
}

function packFieldTex(grid: WeatherGrid, fields: Float32Array[]): { tex: Float32Array; vector: boolean } {
  const n = grid.nx * grid.ny;
  const vector = fields.length === 2;
  const tex = new Float32Array(vector ? 2 * n : n);
  if (vector) {
    const [u, v] = fields;
    for (let i = 0; i < n; i += 1) {
      const ok = Number.isFinite(u[i]) && Number.isFinite(v[i]);
      tex[2 * i] = ok ? u[i] : BLANK;
      tex[2 * i + 1] = ok ? v[i] : BLANK;
    }
  } else {
    const [f] = fields;
    for (let i = 0; i < n; i += 1) tex[i] = Number.isFinite(f[i]) ? f[i] : BLANK;
  }
  return { tex, vector };
}

export class FieldLayer implements CustomLayerInterface {
  id: string;
  type: 'custom' = 'custom';
  renderingMode: '2d' = '2d';
  private map: MaplibreMap | null = null;
  private data: FieldData | null = null;
  private dirty = { field: false, fieldB: false, ramp: false };
  private opacity = 0.78;
  private mix = 0;
  private hasFieldB = false;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private aPos = -1;
  private buf: WebGLBuffer | null = null;
  private fieldTex: WebGLTexture | null = null;
  private fieldTexB: WebGLTexture | null = null;
  private rampTex: WebGLTexture | null = null;

  constructor(id: string) {
    this.id = id;
  }

  setField(grid: WeatherGrid, fields: Float32Array[]): void {
    const { tex, vector } = packFieldTex(grid, fields);
    this.data = { ...this.data, grid, tex, texB: null, vector };
    this.mix = 0;
    this.hasFieldB = false;
    this.dirty.field = true;
    this.map?.triggerRepaint();
  }

  /** Stop drawing until the next setField(), so a field is never shown under another layer's label. */
  clearField(): void {
    this.data = this.data?.ramp ? { ramp: this.data.ramp } : null;
    this.mix = 0;
    this.hasFieldB = false;
    this.dirty.field = false;
    this.dirty.fieldB = false;
    this.map?.triggerRepaint();
  }

  setNextField(grid: WeatherGrid | null, fields: Float32Array[] | null): void {
    const cur = this.data;
    if (!cur?.grid || !grid || !fields || grid.nx !== cur.grid.nx || grid.ny !== cur.grid.ny) {
      this.hasFieldB = false;
      if (this.data) this.data = { ...this.data, texB: null };
      return;
    }
    const { tex, vector } = packFieldTex(grid, fields);
    if (vector !== cur.vector) {
      this.hasFieldB = false;
      return;
    }
    this.data = { ...cur, texB: tex };
    this.hasFieldB = true;
    this.dirty.fieldB = true;
    this.map?.triggerRepaint();
  }

  setMix(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    if (Math.abs(clamped - this.mix) < 1e-4) return;
    this.mix = clamped;
    this.map?.triggerRepaint();
  }

  setRamp(ramp: RampTexels): void {
    this.data = { ...this.data, ramp };
    this.dirty.ramp = true;
    this.map?.triggerRepaint();
  }

  setOpacity(opacity: number): void {
    this.opacity = opacity;
    this.map?.triggerRepaint();
  }

  onAdd(map: MaplibreMap, glRaw: WebGLRenderingContext | WebGL2RenderingContext): void {
    const gl = glRaw as WebGL2RenderingContext;
    this.map = map;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`weather layer program: ${gl.getProgramInfoLog(prog)}`);
    }
    this.prog = prog;
    this.loc = {};
    for (const u of [
      'u_matrix', 'u_field', 'u_field_b', 'u_ramp', 'u_type', 'u_wrap', 'u_vector', 'u_mix',
      'u_lcc', 'u_cell', 'u_size', 'u_range', 'u_opacity', 'u_categorical',
    ]) {
      this.loc[u] = gl.getUniformLocation(prog, u);
    }
    this.aPos = gl.getAttribLocation(prog, 'a_pos');
    this.buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    // Cover 3 wrapped Mercator world copies so panning across the antimeridian is seamless
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 2, 0, -1, 1, -1, 1, 2, 0, 2, 1]), gl.STATIC_DRAW);
    this.fieldTex = gl.createTexture();
    this.fieldTexB = gl.createTexture();
    this.rampTex = gl.createTexture();
    this.dirty = { field: true, fieldB: Boolean(this.data?.texB), ramp: true };
  }

  onRemove(_map: MaplibreMap, glRaw: WebGLRenderingContext | WebGL2RenderingContext): void {
    const gl = glRaw as WebGL2RenderingContext;
    if (this.prog) gl.deleteProgram(this.prog);
    if (this.buf) gl.deleteBuffer(this.buf);
    if (this.fieldTex) gl.deleteTexture(this.fieldTex);
    if (this.fieldTexB) gl.deleteTexture(this.fieldTexB);
    if (this.rampTex) gl.deleteTexture(this.rampTex);
    this.prog = null;
    this.buf = null;
    this.fieldTex = null;
    this.fieldTexB = null;
    this.rampTex = null;
    this.map = null;
  }

  private upload(gl: WebGL2RenderingContext): void {
    const d = this.data;
    if (this.dirty.field && d?.tex && d.grid && this.fieldTex) {
      gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const fmt = d.vector ? gl.RG : gl.RED;
      const ifmt = d.vector ? gl.RG32F : gl.R32F;
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, d.grid.nx, d.grid.ny, 0, fmt, gl.FLOAT, d.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.dirty.field = false;
    }
    if (this.dirty.fieldB && d?.texB && d.grid && this.fieldTexB) {
      gl.bindTexture(gl.TEXTURE_2D, this.fieldTexB);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const fmt = d.vector ? gl.RG : gl.RED;
      const ifmt = d.vector ? gl.RG32F : gl.R32F;
      gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, d.grid.nx, d.grid.ny, 0, fmt, gl.FLOAT, d.texB);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.dirty.fieldB = false;
    }
    if (this.dirty.ramp && d?.ramp && this.rampTex) {
      gl.bindTexture(gl.TEXTURE_2D, this.rampTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, d.ramp.rgba);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.dirty.ramp = false;
    }
  }

  render(glRaw: WebGLRenderingContext | WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    const gl = glRaw as WebGL2RenderingContext;
    const d = this.data;
    if (!this.prog || !d?.tex || !d.grid || !d.ramp || this.opacity <= 0) return;
    this.upload(gl);
    const g = gridUniforms(d.grid);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.u_matrix, false, options.defaultProjectionData.mainMatrix);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.uniform1i(this.loc.u_field, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rampTex);
    gl.uniform1i(this.loc.u_ramp, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.hasFieldB ? this.fieldTexB : this.fieldTex);
    gl.uniform1i(this.loc.u_field_b, 2);
    gl.uniform1i(this.loc.u_type, g.type);
    gl.uniform1i(this.loc.u_wrap, g.wrap);
    gl.uniform1i(this.loc.u_vector, d.vector ? 1 : 0);
    gl.uniform1f(this.loc.u_mix, this.hasFieldB ? this.mix : 0);
    gl.uniform4fv(this.loc.u_lcc, g.lcc);
    gl.uniform4fv(this.loc.u_cell, g.cell);
    gl.uniform2f(this.loc.u_size, d.grid.nx, d.grid.ny);
    gl.uniform2f(this.loc.u_range, d.ramp.min, d.ramp.max);
    gl.uniform1f(this.loc.u_opacity, this.opacity);
    gl.uniform1i(this.loc.u_categorical, d.ramp.categorical ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
