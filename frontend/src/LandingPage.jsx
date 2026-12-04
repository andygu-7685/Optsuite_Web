import ThemeToggle from './ThemeToggle.jsx'
import './LandingPage.css'

const capabilities = [
  'lp/mm, resolved group and element from a USAF 1951 target',
  'Annotated scanline overlay, exported as PNG',
  'Per-element contrast scores, vertical and horizontal',
  'Reusable microscope and objective profiles',
  'Saved projects with resolution history per instrument',
  'JSON export of every measurement',
]

export default function LandingPage() {
  return <div className="landing-page">
    <header className="landing-header">
      <a className="landing-brand" href="#/">OptiSuite Web</a>
      <div className="landing-header-actions">
        <ThemeToggle />
        <a className="landing-cta" href="#/analysis">Start an analysis</a>
      </div>
    </header>

    <main className="landing-main">
      <section className="landing-intro">
        <div className="landing-intro-copy">
          <h1>Microscope resolution measurement in the browser</h1>
          <p>Open an image of a USAF 1951 target and read off lp/mm, the resolved group and element, and the contrast behind each measurement.</p>
        </div>
        <ul className="landing-capabilities">
          {capabilities.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>

      <div className="landing-shot">
        <img src="/sample-overlay.png" alt="A USAF 1951 target with scanline overlays marking the resolved element" />
      </div>
    </main>

    <footer className="landing-footer">OptiSuite Web</footer>
  </div>
}

