export default function Footer() {
  return (
    <footer
      className="border-t mt-12 py-8 px-4 text-center text-sm"
      style={{ borderColor: 'var(--radar-border)', color: 'var(--radar-muted)' }}
    >
      <p>DrawRadar · For information only, not financial advice · Please gamble responsibly</p>
      {/* KickoffAPI's free plan asks for this link on every page that shows its scores. */}
      {process.env.KICKOFF_API_KEY && (
        <p className="mt-2">
          <a href="https://kickoffapi.com" target="_blank" rel="noopener" className="underline" style={{ color: 'inherit' }}>
            Powered by KickoffAPI
          </a>
        </p>
      )}
    </footer>
  )
}
