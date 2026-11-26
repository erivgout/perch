import type { ReactElement, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

function Svg({ children, ...props }: IconProps): ReactElement {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  )
}

export const IconMinimize = (): ReactElement => (
  <Svg width="10" height="10" viewBox="0 0 10 10" strokeWidth="1">
    <path d="M0 5h10" />
  </Svg>
)
export const IconClose = (): ReactElement => (
  <Svg width="10" height="10" viewBox="0 0 10 10" strokeWidth="1">
    <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" />
  </Svg>
)
export const IconSearch = (): ReactElement => (
  <Svg>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14" />
  </Svg>
)
export const IconPlus = (): ReactElement => (
  <Svg>
    <path d="M8 3v10M3 8h10" />
  </Svg>
)
export const IconPause = (): ReactElement => (
  <Svg>
    <path d="M5.5 3.5v9M10.5 3.5v9" />
  </Svg>
)
export const IconPlay = (): ReactElement => (
  <Svg>
    <path d="M5 3.2v9.6L12.5 8z" fill="currentColor" stroke="none" />
  </Svg>
)
export const IconNext = (): ReactElement => (
  <Svg>
    <path d="M3.5 3.5L9 8l-5.5 4.5zM12 3.5v9" />
  </Svg>
)
export const IconFolder = (): ReactElement => (
  <Svg>
    <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.6l1.4 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z" />
  </Svg>
)
export const IconReset = (): ReactElement => (
  <Svg>
    <path d="M3 8a5 5 0 1 0 1.5-3.5M3 2.5V5h2.5" />
  </Svg>
)
export const IconTrash = (): ReactElement => (
  <Svg>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
  </Svg>
)
export const IconFile = (): ReactElement => (
  <Svg>
    <path d="M4 2h5l3 3v9H4zM9 2v3h3" />
  </Svg>
)
export const IconChevron = (): ReactElement => (
  <Svg width="12" height="12" viewBox="0 0 12 12">
    <path d="M3 4.5L6 7.5L9 4.5" />
  </Svg>
)
export const IconMoon = (): ReactElement => (
  <Svg>
    <path d="M12.5 9.5A5 5 0 0 1 6.5 3.5a5 5 0 1 0 6 6z" />
  </Svg>
)
export const IconSun = (): ReactElement => (
  <Svg>
    <circle cx="8" cy="8" r="2.75" />
    <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" />
  </Svg>
)
export const IconCursor = (): ReactElement => (
  <Svg>
    <path d="M3.5 2.5l9 4-4 1.2-1.2 4z" />
  </Svg>
)
export const IconDrop = (): ReactElement => (
  <Svg>
    <path d="M8 2v9M4.5 7.5L8 11l3.5-3.5M3 14h10" />
  </Svg>
)
export const IconSend = (): ReactElement => (
  <Svg>
    <path d="M2.5 8h9M8 4l4 4-4 4" />
  </Svg>
)
export const IconAlert = (): ReactElement => (
  <Svg>
    <path d="M8 2l6.5 11.5h-13z" />
    <path d="M8 6.5v3M8 11.5v.01" />
  </Svg>
)

/** Pip, sitting. Used for the brand mark and the "perched here" marker on applied wallpapers. */
export const Bird = (props: IconProps): ReactElement => (
  <svg viewBox="0 0 24 20" aria-hidden="true" focusable="false" {...props}>
    <path
      d="M1.5 9.2L6.6 10.6C7.1 14.2 9.6 16.4 13 16.4C16.8 16.4 19.5 13.7 19.5 10.1C19.5 9.3 19.3 8.5 19.1 7.8L22.6 6.7L19 5.5C18 3.5 16.1 2.4 13.9 2.5C11.5 2.7 9.7 4.5 9.4 6.8C8 6.7 6.6 7.4 5.6 8.4Z"
      fill="currentColor"
    />
    <path d="M9.6 10.2C10.6 12.6 12.6 13.6 15.2 13.2" fill="none" stroke="var(--bird-eye, #0d1013)" strokeOpacity="0.35" strokeWidth="1.1" strokeLinecap="round" />
    <path d="M12 16.2V19.4M14.6 16V19.4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx="16.4" cy="5.7" r="1" fill="var(--bird-eye, #0d1013)" />
  </svg>
)
