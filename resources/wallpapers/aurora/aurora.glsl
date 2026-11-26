// Aurora - northern lights over a still mountain lake. Perch built-in wallpaper.
//
// Each curtain is a vertical sheet standing on a wavy line above the ground plane. A pixel
// walks a small, fixed number of segments along its view ray through the slab the sheet can
// occupy; the sheet's coverage of each segment is integrated analytically, so thin sheets stay
// crisp with few steps. Everything expensive is skipped for segments the sheet does not touch.

uniform float u_speed;
uniform float u_brightness;
uniform vec3 u_lowColor;
uniform vec3 u_highColor;
uniform float u_stars;
uniform float u_lake;

uint wpHash(uint v) {
  v ^= v >> 16u; v *= 0x7feb352du;
  v ^= v >> 15u; v *= 0x846ca68bu;
  v ^= v >> 16u;
  return v;
}
float hash1(int i) { return float(wpHash(uint(i + 1073741824))) * (1.0 / 4294967296.0); }
uint hash2u(ivec2 c) { return wpHash(uint(c.x + 1073741824) ^ wpHash(uint(c.y + 1073741824))); }

float vnoise(float x) {
  float i = floor(x);
  float f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  int n = int(i);
  return mix(hash1(n), hash1(n + 1), f);
}

// Depth offset of a curtain as a function of position along it (roughly -1..1), and its slope.
float curtainShape(float x, float t, float seed, out float slope) {
  float a = x * 0.37 + t * 0.045 + seed;
  float b = x * 0.83 - t * 0.032 + seed * 2.3;
  float c = x * 1.70 + t * 0.071 + seed * 4.1;
  slope = cos(a) * 0.222 + cos(b) * 0.249 + cos(c) * 0.170;
  return sin(a) * 0.60 + sin(b) * 0.30 + sin(c) * 0.10;
}

vec3 curtain(float k, float ux, float t, float z0, float amp, float seed, float jit,
             vec3 lowC, vec3 highC, float a0, float a1, int N, inout float glow) {
  amp /= 1.0 + 0.9 * abs(ux);
  float za = max(z0 - amp - 0.6, a0 * 0.6 / k);
  float zb = min(z0 + amp + 0.6, a1 / k);
  vec3 acc = vec3(0.0);
  if (zb <= za) return acc;
  float dz = (zb - za) / float(N);
  float hz = 0.5 * dz;
  const float W = 0.2;  // sheet thickness
  for (int i = 0; i < 10; i++) {
    if (i >= N) break;
    float z = za + (float(i) + jit) * dz;
    float sl;
    float c = z0 + amp * curtainShape(ux * z, t, seed, sl);
    float d = z - c;
    // d changes at rate s along the ray; integrate the sheet's profile over the segment in d.
    float s = clamp(abs(1.0 - ux * amp * sl), 0.3, 1.0);
    float altz = k * z;
    glow += exp(-d * d * 0.5) * dz * smoothstep(a0 - 0.1, a0 + 0.4, altz) * exp(-max(altz - a0, 0.0) * 1.2);
    float cover = 0.5 * (tanh(1.2 * (d + hz * s) / W) - tanh(1.2 * (d - hz * s) / W)) / s;
    if (cover < 0.003) continue;
    // Where the ray meets the sheet.
    float xs = ux * c;
    float alt = k * c;
    float slow = 0.5 + 0.30 * sin(xs * 0.29 - t * 0.021 + seed * 1.3) + 0.20 * sin(xs * 0.71 + t * 0.034 + seed * 0.7);
    float base = a0 + 0.42 * (1.0 - slow) + 0.06 * sin(xs * 2.7 + t * 0.05);
    float h = alt - base;
    float edge = 0.03 + 0.25 * (1.0 - s);
    float prof = smoothstep(-0.5 * edge, edge, h) * exp(-max(h, 0.0) * 1.7) * smoothstep(a1, a1 - 0.6, alt);
    float r = vnoise(xs * 3.9 - t * 0.05 + seed * 3.0);
    float rays = mix(0.55, 0.25 + 0.95 * r * r, s * s);
    float env = smoothstep(0.18, 0.75, slow);
    vec3 col = mix(lowC, highC, smoothstep(0.05, 1.1, h));
    col += vec3(0.85, 0.12, 0.30) * 0.5 * exp(-max(h, 0.0) * 40.0) * step(0.0, h);
    acc += col * (prof * rays * env * cover);
  }
  return acc;
}

float ridge(float ux) {
  float n1 = vnoise(ux * 2.4 + 3.7);
  float n2 = vnoise(ux * 6.1 + 1.1);
  float h = 0.012 + 0.055 * n1 * n1 + 0.035 * n2 * n2 + 0.010 * vnoise(ux * 17.0) + 0.004 * vnoise(ux * 47.0);
  return h * (1.1 + 1.4 * smoothstep(0.0, 1.2, ux));
}

vec3 stars(vec2 p, float px, float elev) {
  vec3 s = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float cells = layer == 0 ? 55.0 : 120.0;
    vec2 g = p / px * cells;
    ivec2 id = ivec2(floor(g));
    uint hh = hash2u(id + ivec2(layer * 9173, 0));
    float pres = float(hh & 1023u) / 1023.0;
    if (pres < (layer == 0 ? 0.62 : 0.80)) continue;
    vec2 pos = vec2(float((hh >> 10) & 255u), float((hh >> 18) & 255u)) / 255.0 * 0.7 + 0.15;
    vec2 d = (fract(g) - pos) * (px / cells);
    float b = float(wpHash(hh) & 1023u) / 1023.0;
    b = layer == 0 ? 0.12 + 1.5 * b * b * b * b : 0.05 + 0.22 * b * b;
    float tw = 0.8 + 0.2 * sin(iTime * (0.5 + 1.1 * pres) + 40.0 * b);
    vec3 tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.88, 0.74), fract(b * 7.3));
    s += tint * b * tw * exp(-dot(d, d) / (layer == 0 ? 0.8 : 0.5));
  }
  return s * smoothstep(0.0, 0.15, elev);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 res = iResolution.xy;
  float aspect = res.x / res.y;
  float horizon = mix(0.38, 0.30, smoothstep(0.75, 1.5, aspect));
  // Normalise by height, but keep enough horizontal field of view in portrait.
  float scale = res.y * mix(0.72, 1.0, smoothstep(0.5, 1.2, aspect));
  vec2 uv = (fragCoord - vec2(0.5 * res.x, horizon * res.y)) / scale;
  uv.x += 0.15;
  float t = iTime * u_speed;
  // Small per-pixel jitter of the segment positions: breaks up step structure without visible grain.
  float jit = float(hash2u(ivec2(fragCoord)) & 65535u) / 65536.0;
  float sjit = 0.5 + 0.12 * (jit - 0.5);

  vec3 lowC = pow(u_lowColor, vec3(2.2));
  vec3 highC = pow(u_highColor, vec3(2.2));
  float bright = u_brightness * mix(0.5, 1.0, smoothstep(0.02, 0.38, fragCoord.x / res.x));

  bool below = uv.y < 0.0;
  float ky = abs(uv.y);
  float ux = uv.x;
  if (below) {
    // Gentle ripples on the lake: perturb the reflected direction, more strongly up close.
    float zl = 1.0 / max(ky, 1e-3);
    float rip = (vnoise(zl * 2.2 - t * 0.30) + vnoise(zl * 5.3 + ux * zl * 0.6 + t * 0.17) - 1.0);
    rip *= 0.005 * smoothstep(0.0, 0.2, ky);
    ky = max(ky + rip, 0.0005);
    ux += rip * 1.5;
  }

  float rr = ridge(ux);
  bool mountain = ky < rr;

  float e = ky;
  vec3 col = mix(vec3(0.0042, 0.0075, 0.0140), vec3(0.0007, 0.0012, 0.0032), smoothstep(0.0, 0.45, e));
  float glow = 0.0;
  vec3 aur = vec3(0.0);
  if (!mountain) {
    float k = max(ky, 0.003);
    aur += curtain(k, ux, t, 5.6, 2.2, 0.0, sjit, lowC, highC, 0.5, 2.5, 10, glow);
    aur += 0.55 * curtain(k, ux, t * 0.8, 10.5, 2.8, 17.0, sjit, mix(lowC, highC, 0.3), highC, 0.45, 2.3, 6, glow);
  }
  aur *= 3.2 * bright;
  col += lowC * glow * 0.010 * bright;

  if (!mountain) {
    col += aur;
    if (u_stars > 0.5) {
      vec2 sp = below ? vec2(fragCoord.x, 2.0 * horizon * res.y - fragCoord.y) : fragCoord;
      col += stars(sp, res.y, e) * (below ? 0.25 : 0.7) / (1.0 + 5.0 * dot(aur, vec3(0.33)));
    }
  } else {
    // Mountain silhouette, faintly lit by the aurora above it.
    float rim = smoothstep(rr - 0.003, rr, ky);
    col = vec3(0.0012, 0.0022, 0.0040) + lowC * (0.0008 + 0.0035 * rim) * bright;
  }

  if (below) {
    float fres = 0.35 + 0.5 * pow(1.0 - smoothstep(0.0, 0.45, abs(uv.y)), 2.0);
    if (u_lake > 0.5) {
      col = vec3(0.0015, 0.003, 0.005) + col * fres * 0.7;
    } else {
      // Snowy tundra instead of water: soft diffuse light from the sky, no mirror image.
      float zz = 1.0 / max(abs(uv.y), 0.01);
      float snow = 0.55 + 0.45 * vnoise(uv.x * zz * 1.4) * vnoise(zz * 1.7 + 0.5);
      float near = 1.0 - smoothstep(0.0, 0.6, abs(uv.y));
      col = (vec3(0.008, 0.011, 0.018) + (lowC * 0.035 + highC * 0.012) * bright * near) * snow;
    }
  }

  col = col / (1.0 + col * 0.6);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (jit - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}
