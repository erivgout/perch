// Starfield - deep-space stars and soft nebula clouds with gentle cursor parallax.
// Perch built-in wallpaper.

uniform float u_speed;
uniform float u_parallax;
uniform float u_density;
uniform float u_nebula;
uniform vec3 u_colorA;
uniform vec3 u_colorB;

uint sHash(uint v) {
  v ^= v >> 16u; v *= 0x7feb352du;
  v ^= v >> 15u; v *= 0x846ca68bu;
  v ^= v >> 16u;
  return v;
}
uint sHash2(ivec2 c) { return sHash(uint(c.x + 1073741824) ^ sHash(uint(c.y + 1073741824))); }
float h01(uint h) { return float(h >> 8) * (1.0 / 16777216.0); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  float a = h01(sHash2(c)), b = h01(sHash2(c + ivec2(1, 0)));
  float d = h01(sHash2(c + ivec2(0, 1))), e = h01(sHash2(c + ivec2(1, 1)));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}

float fbm(vec2 p, int oct) {
  float v = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    v += a * noise(p);
    n += a;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 7.7);
    a *= 0.5;
  }
  return v / n;
}

// One layer of stars on a jittered grid. cells = stars grid per screen height.
vec3 starLayer(vec2 p, float px, float cells, float chance, float bright, float size, int seed) {
  vec2 g = p * cells;
  ivec2 id = ivec2(floor(g));
  uint h = sHash2(id + ivec2(seed * 7919, seed * 104729));
  if (h01(h) > chance) return vec3(0.0);
  uint h2 = sHash(h);
  vec2 pos = vec2(float(h2 & 255u), float((h2 >> 8) & 255u)) / 255.0 * 0.6 + 0.2;
  vec2 d = (fract(g) - pos) * (px / cells);          // offset in pixels
  float b = h01(sHash(h2));
  b = b * b * b;
  float tw = 0.75 + 0.25 * sin(iTime * (0.4 + 1.2 * h01(h2 ^ 77u)) + 6.283 * b);
  float r2 = dot(d, d);
  float core = exp(-r2 / (size * size));
  float halo = b > 0.6 ? 0.08 * exp(-sqrt(r2) / (size * 3.0)) : 0.0;
  // Star colour from a rough temperature: mostly white, some blue, some amber.
  float temp = h01(sHash(h2 + 13u));
  vec3 tint = temp < 0.3 ? vec3(0.70, 0.80, 1.00) : (temp > 0.85 ? vec3(1.00, 0.82, 0.62) : vec3(1.0, 0.96, 0.92));
  return tint * (core + halo) * (0.25 + bright * b) * tw;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 res = iResolution.xy;
  vec2 uv = (fragCoord - 0.5 * res) / res.y;
  float t = iTime * u_speed;

  // Cursor parallax: offset from screen centre, in height units. (0,0) means "no cursor yet".
  vec2 m = iMouse.xy;
  vec2 off = (m.x == 0.0 && m.y == 0.0) ? vec2(0.0) : (m - 0.5 * res) / res.y;
  off = clamp(off, vec2(-1.0), vec2(1.0)) * u_parallax;

  vec2 drift = vec2(t * 0.0030, t * 0.0011);

  // Nebula: two fbm fields, one for density and one for hue, plus darker dust lanes.
  vec2 np = uv * 1.35 + drift * 0.6 - off * 0.012;
  float warp = fbm(np * 0.9 + vec2(4.0, 1.0), 2);
  float n = fbm(np + warp * 0.9, 4);
  float hue = fbm(np * 0.7 + vec2(9.0, 3.0) + t * 0.002, 2);
  float fil = fbm(np * 3.1 + warp * 1.7 + vec2(1.0, 8.0), 3);
  float ridge = 1.0 - abs(2.0 * fil - 1.0);                         // thin bright filaments
  float band = exp(-pow((uv.y + 0.28 * uv.x - 0.04) * 2.0, 2.0));    // a loose diagonal band
  float dens = smoothstep(0.38, 0.80, n) * (0.3 + 0.9 * band);
  dens *= 0.45 + 0.75 * ridge * ridge;
  dens *= 1.0 - 0.8 * smoothstep(0.55, 0.78, fil) * smoothstep(0.2, 0.6, n); // dark dust lanes
  vec3 cA = pow(u_colorA, vec3(2.2));
  vec3 cB = pow(u_colorB, vec3(2.2));
  vec3 tint = mix(cA, cB, smoothstep(0.32, 0.68, hue));
  vec3 neb = tint * dens * dens * 0.75 * u_nebula;
  neb += mix(tint, vec3(1.0, 0.95, 0.9), 0.5) * pow(dens, 4.0) * 0.5 * u_nebula;   // hot cores
  neb += mix(cA, cB, 0.5) * 0.012 * band * u_nebula;                                 // faint glow
  dens = clamp(dens, 0.0, 1.0);

  vec3 col = vec3(0.0012, 0.0015, 0.0035) + neb;

  // Stars: far layers move least with the cursor and drift slowest.
  float dn = u_density;
  col += starLayer(uv + drift * 0.3 - off * 0.004, res.y, 150.0, 0.22 * dn, 0.4, 0.55, 1) * (0.6 + 2.0 * dens);
  col += starLayer(uv + drift * 0.6 - off * 0.010, res.y, 70.0, 0.20 * dn, 0.9, 0.7, 2);
  col += starLayer(uv + drift * 1.0 - off * 0.020, res.y, 32.0, 0.16 * dn, 1.8, 0.9, 3);
  col += starLayer(uv + drift * 1.6 - off * 0.034, res.y, 14.0, 0.10 * dn, 3.0, 1.1, 4);

  // Calm the icon side a little.
  col *= mix(0.7, 1.0, smoothstep(0.0, 0.3, fragCoord.x / res.x));

  col = col / (1.0 + col);
  col = pow(col, vec3(1.0 / 2.2));
  col += (h01(sHash2(ivec2(fragCoord))) - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}
