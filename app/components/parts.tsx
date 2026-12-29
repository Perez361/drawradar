import Link from 'next/link'

export function DayTab({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className="px-4 py-1.5 rounded text-sm font-medium"
      style={{
        background: active ? 'rgba(0,255,135,0.12)' : 'var(--radar-surface)',
        color: active ? 'var(--radar-green)' : 'var(--radar-muted)',
        border: `1px solid ${active ? 'rgba(0,255,135,0.3)' : 'var(--radar-border)'}`,
      }}
    >
      {children}
    </Link>
  )
}

/** A box with a short message instead of picks. */
export function Notice({ title, text }: { title: string; text: string }) {
  return (
    <div
      className="rounded-xl p-10 text-center"
      style={{ background: 'var(--radar-surface)', border: '1px solid var(--radar-border)' }}
    >
      <p className="text-lg mb-2">{title}</p>
      <p className="text-sm" style={{ color: 'var(--radar-muted)' }}>{text}</p>
    </div>
  )
}
