// Drift - slow, silky flowing colour fields. Perch built-in wallpaper.
//
// A smooth value-noise field is warped by two other noise fields (three octaves each), then
// mapped through a four-colour palette. A soft sheen is derived from the field's screen-space
// derivatives, which makes the colour read like folds of fabric.

uniform float u_palette;    // select index
uniform float u_speed;
uniform float u_scale;
uniform float u_sheen;
uniform float u_grain;      // bool

uint dHash(uint v) {
  v ^= v >> 16u; v *= 0x7feb352du;
  v ^= v >> 15u; v *= 0x846ca68bu;
  v ^= v >> 16u;
  return v;
}
float h2(ivec2 c) { return float(dHash(uint(c.x + 1073741824) ^ dHash(uint(c.y + 1073741824))) >> 8) * (1.0 / 16777216.0); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  ivec2 c = ivec2(i);
  float a = h2(c), b = h2(c + ivec2(1, 0)), d = h2(c + ivec2(0, 1)), e = h2(c + ivec2(1, 1));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = ROT * p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v / 0.875;
}

void palette(float idx, out vec3 c0, out vec3 c1, out vec3 c2, out vec3 c3) {
  if (idx < 0.5) {        // Dusk
    c0 = vec3(0.035, 0.035, 0.100); c1 = vec3(0.200, 0.100, 0.330); c2 = vec3(0.720, 0.270, 0.420); c3 = vec3(0.980, 0.640, 0.430);
  } else if (idx < 1.5) { // Lagoon
    c0 = vec3(0.010, 0.070, 0.095); c1 = vec3(0.030, 0.270, 0.360); c2 = vec3(0.110, 0.600, 0.600); c3 = vec3(0.700, 0.920, 0.820);
  } else if (idx < 2.5) { // Ember
    c0 = vec3(0.060, 0.025, 0.020); c1 = vec3(0.300, 0.070, 0.040); c2 = vec3(0.760, 0.290, 0.100); c3 = vec3(0.970, 0.720, 0.380);
  } else if (idx < 3.5) { // Moss
    c0 = vec3(0.035, 0.060, 0.045); c1 = vec3(0.120, 0.240, 0.160); c2 = vec3(0.400, 0.540, 0.300); c3 = vec3(0.860, 0.880, 0.620);
  } else {                // Graphite
    c0 = vec3(0.040, 0.045, 0.055); c1 = vec3(0.130, 0.140, 0.170); c2 = vec3(0.310, 0.330, 0.390); c3 = vec3(0.680, 0.700, 0.760);
  }
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 res = iResolution.xy;
  // Normalise by the shorter side so the pattern keeps its size on any aspect ratio.
  float s = min(res.x, res.y);
  vec2 p = (fragCoord - 0.5 * res) / s * (1.8 / max(u_scale, 0.05));
  // Stretch along a shallow diagonal so the folds read as long flowing ribbons.
  p = mat2(0.94, -0.34, 0.34, 0.94) * p * vec2(0.55, 1.0);
  float t = iTime * u_speed * 0.03;

  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3) - vec2(t * 0.7, 0.0)));
  float f = fbm(p + 2.4 * q + vec2(1.7 - t * 0.4, 9.2 + t * 0.3));
  f = smoothstep(0.12, 0.78, f);

  vec3 c0, c1, c2, c3;
  palette(u_palette, c0, c1, c2, c3);
  vec3 col = mix(c0, c1, smoothstep(0.0, 0.35, f));
  col = mix(col, c2, smoothstep(0.30, 0.75, f) * (0.35 + 0.65 * q.x));
  col = mix(col, c3, smoothstep(0.62, 1.0, f) * (0.35 + 0.65 * q.y) * 0.8);

  // Sheen from the field's slope: light from the upper right, glancing highlights on the folds.
  vec2 g = vec2(dFdx(f), dFdy(f)) * s * 0.30;
  vec3 n = normalize(vec3(-g, 1.0));
  vec3 l = normalize(vec3(0.5, 0.6, 0.65));
  float diff = clamp(dot(n, l), 0.0, 1.0);
  float spec = pow(clamp(dot(reflect(-l, n), vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 10.0);
  col *= mix(1.0, 0.65 + 0.5 * diff, u_sheen);
  col += mix(c2, c3, 0.6) * spec * 0.28 * u_sheen;

  // Keep the left side (desktop icons) a little calmer and darker.
  float x = fragCoord.x / res.x;
  col *= mix(0.78, 1.0, smoothstep(0.0, 0.3, x));
  // Soft vignette.
  vec2 v = fragCoord / res - 0.5;
  col *= 1.0 - 0.35 * dot(v, v);

  if (u_grain > 0.5) col += (h2(ivec2(fragCoord) + ivec2(iFrame & 63, 0)) - 0.5) * 0.018;
  col += (h2(ivec2(fragCoord)) - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}
