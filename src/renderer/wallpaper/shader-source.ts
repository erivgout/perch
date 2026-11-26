import type { PropertyDef, PropertyValues } from '@shared/types'

/** Full-screen triangle from gl_VertexID alone, so no vertex buffers are needed. */
export const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) << 2), float((gl_VertexID & 2) << 1));
  gl_Position = vec4(p - 1.0, 0.0, 1.0);
}
`

export const AUDIO_BINS = 64

const PRELUDE = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform int iFrame;
uniform vec4 iMouse;
uniform vec4 iDate;
uniform float iAudio[${AUDIO_BINS}];
uniform float iAudioLevel;
out vec4 perchFragColor;
`

/** Wraps an author's `mainImage` body; `#line 1` keeps error line numbers matching their file. */
export function wrapShader(body: string): string {
  return `${PRELUDE}#line 1\n${body}\nvoid main() {\n  mainImage(perchFragColor, gl_FragCoord.xy);\n}\n`
}

export type Vec3 = [number, number, number]

/** "#rrggbb" or "#rgb" to 0..1 RGB as typed (no gamma conversion); black if unparseable. */
export function parseColor(value: string): Vec3 {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (!m) return [0, 0, 0]
  const hex = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1]
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3
}

export interface PropertyUniform {
  name: string
  value: number | Vec3
}

/** Uniform values for every property that maps to one (text properties do not). */
export function propertyUniforms(
  defs: Record<string, PropertyDef> | undefined,
  values: PropertyValues
): PropertyUniform[] {
  const out: PropertyUniform[] = []
  for (const [key, def] of Object.entries(defs ?? {})) {
    const v = key in values ? values[key] : def.default
    const name = `u_${key}`
    switch (def.type) {
      case 'slider': {
        const n = Number(v)
        out.push({ name, value: Number.isFinite(n) ? n : def.default })
        break
      }
      case 'bool':
        out.push({ name, value: v === true || v === 'true' ? 1 : 0 })
        break
      case 'color':
        out.push({ name, value: parseColor(String(v)) })
        break
      case 'select': {
        const i = def.options.findIndex((o) => o.value === v)
        out.push({ name, value: i >= 0 ? i : Math.max(0, def.options.findIndex((o) => o.value === def.default)) })
        break
      }
    }
  }
  return out
}
