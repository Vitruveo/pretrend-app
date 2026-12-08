'use client';

import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';

// RainbowKit connect button, client-only (wallet state has no server render).
const ConnectWallet = dynamic(() => import('../web3/ConnectWallet'), { ssr: false });

import ByomBanner from './ByomBanner';

// BYOM promo banner, shown above the nav on every page. Set to false to remove it.
const SHOW_BANNER = true;

export default function Header() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const pathname = usePathname();
  const cleanPath = pathname?.replace(/\/+$/, '') ?? '';
  const isAbout = ['/whitepaper', '/ols', '/examples'].includes(cleanPath);

  // With the banner on, the nav sits absolutely just under it (correct before hydration, no
  // measuring), and switches to fixed-top once the banner has scrolled out of view.
  const bannerRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(!SHOW_BANNER);

  useEffect(() => {
    const update = () => {
      const h = bannerRef.current?.offsetHeight ?? 0;
      setStuck(window.scrollY >= h);
      setScrolled(window.scrollY > h + 50);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div className="site-top">
    {SHOW_BANNER && (
      <div ref={bannerRef}>
        <ByomBanner />
      </div>
    )}
    <nav
      className={`navbar navbar-expand-md navbar-dark ${stuck ? 'fixed-top' : 'nav-under-banner'} ${
        scrolled || menuOpen ? 'bg-black' : 'bg-transparent'
      }`}
      style={{ transition: 'background 0.3s' }}
    >
      <div className="container">
        <a className="navbar-brand fw-bold d-flex align-items-center gap-2" href="/" style={{ fontSize: '2.1rem', letterSpacing: '-0.02em' }}>
          <img
            src="/assets/pretrend-logomark.png"
            alt="Pretrend"
            width={48}
            height={48}
            style={{ height: '48px', width: 'auto' }}
          />
          <span className="text-gradient">Pretrend</span>
        </a>
        <button
          className={`navbar-toggler ${menuOpen ? '' : 'collapsed'}`}
          type="button"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          aria-label="Toggle navigation"
        >
          <span className="navbar-toggler-icon"></span>
        </button>
        <div className={`navbar-collapse justify-content-end ${menuOpen ? 'show' : 'collapse'}`} id="navbarNav">
          <ul className="navbar-nav gap-md-4 align-items-md-center">
            <li className="nav-item" onClick={() => setMenuOpen(false)}>
              <a className={`nav-link ${cleanPath.startsWith('/markets') ? 'active' : ''}`} href="/markets">Markets</a>
            </li>
            <li className="nav-item" onClick={() => setMenuOpen(false)}>
              <a className={`nav-link ${cleanPath === '/leaderboard' ? 'active' : ''}`} href="/leaderboard">Leaderboard</a>
            </li>
            <li className="nav-item" onClick={() => setMenuOpen(false)}>
              <a className={`nav-link ${cleanPath === '/trendpulse' ? 'active' : ''}`} href="/trendpulse">TrendPulse</a>
            </li>
            <li
              className={`nav-item dropdown ${aboutOpen ? 'show' : ''}`}
              onMouseEnter={() => setAboutOpen(true)}
              onMouseLeave={() => setAboutOpen(false)}
            >
              {/* About is a menu only: it has no page of its own. */}
              <button
                type="button"
                className={`nav-link dropdown-toggle bg-transparent border-0 ${isAbout ? 'active' : ''}`}
                aria-expanded={aboutOpen}
                onClick={() => setAboutOpen((v) => !v)}
              >
                About
              </button>
              <ul className={`dropdown-menu dropdown-menu-dark ${aboutOpen ? 'show' : ''}`} onClick={() => { setAboutOpen(false); setMenuOpen(false); }}>
                <li><a className="dropdown-item" href="/whitepaper">Whitepaper</a></li>
                <li><a className="dropdown-item" href="/ols">OLS</a></li>
                <li><a className="dropdown-item" href="/examples">Examples</a></li>
              </ul>
            </li>
          </ul>
          <div className="ms-md-4 mt-3 mt-md-0">
            <ConnectWallet />
          </div>
        </div>
      </div>
    </nav>
    </div>
  );
}
