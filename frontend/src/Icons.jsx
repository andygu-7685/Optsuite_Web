function Icon({ className = 'icon', children, ...rest }) {
  return <svg className={className} viewBox="0 0 16 16" aria-hidden="true" {...rest}>{children}</svg>
}

export function ChevronRightIcon({ open }) {
  return <Icon className={open ? 'icon chevron open' : 'icon chevron'}><path d="M6 3.5 10.5 8 6 12.5" /></Icon>
}

export function CloseIcon() {
  return <Icon><path d="M4 4l8 8M12 4l-8 8" /></Icon>
}

export function SunIcon() {
  return <Icon><circle cx="8" cy="8" r="3.1" /><path d="M8 1.4v1.5M8 13.1v1.5M1.4 8h1.5M13.1 8h1.5M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" /></Icon>
}

export function MoonIcon() {
  return <Icon><path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8z" /></Icon>
}

export function ArrowLeftIcon() {
  return <Icon><path d="M12.5 8H3.5M7 4.5 3.5 8 7 11.5" /></Icon>
}
