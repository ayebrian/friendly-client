import { ProjectLinks } from '../../shared/project-links';
import { BrandLogo } from '../../shared/brand-logo';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Button } from '../../shared/ui/button';

function ConnectionGraph() {
  const [extended, setExtended] = useState(false);
  const graphId = useId();
  return (
    <figure className="landing-network" data-extended={extended}>
      <svg
        id={graphId}
        viewBox="0 0 480 390"
        role="img"
        aria-label={
          extended
            ? 'You connect to three friends, whose connections introduce you to friends of friends.'
            : 'Your circle starts with you and the friends you choose to add.'
        }
      >
        <g className="network-guides" aria-hidden="true">
          <circle cx="233" cy="205" r="100" />
          <circle cx="233" cy="205" r="176" />
          <path d="M233 14v12m0 358v-12M41 205h12m360 0h12" />
        </g>
        <g className="network-extended" aria-hidden="true">
          <path
            className="network-edge"
            d="M152 146 97 56M152 146 37 153M322 160 381 62M322 160 436 187M260 299 391 327M260 299 148 354"
          />
          <circle cx="97" cy="56" r="13" />
          <circle cx="37" cy="153" r="9" />
          <circle cx="381" cy="62" r="12" />
          <circle cx="436" cy="187" r="9" />
          <circle cx="391" cy="327" r="15" />
          <circle cx="148" cy="354" r="10" />
        </g>
        <g className="network-close" aria-hidden="true">
          <path className="network-edge" d="M233 205 152 146M233 205 322 160M233 205 260 299" />
          <circle cx="152" cy="146" r="24" />
          <circle cx="322" cy="160" r="24" />
          <circle cx="260" cy="299" r="24" />
          <path
            className="network-person"
            d="M144 152q8-12 16 0m-8-17a4 4 0 1 0 0 8 4 4 0 0 0 0-8M314 166q8-12 16 0m-8-17a4 4 0 1 0 0 8 4 4 0 0 0 0-8M252 305q8-12 16 0m-8-17a4 4 0 1 0 0 8 4 4 0 0 0 0-8"
          />
        </g>
        <circle cx="233" cy="205" r="38" className="network-self" />
        <text x="233" y="210" textAnchor="middle" className="network-self-label">
          You
        </text>
        <text x="137" y="111" textAnchor="middle" className="network-node-label">
          Your friends
        </text>
        <text
          x="372"
          y="33"
          textAnchor="middle"
          className="network-node-label network-extended-label"
        >
          Friends of friends
        </text>
      </svg>
      <div className="network-controls" role="group" aria-label="Explore the social graph">
        <Button
          variant={extended ? 'ghost' : 'secondary'}
          aria-pressed={!extended}
          aria-controls={graphId}
          onClick={() => setExtended(false)}
        >
          Your friends
        </Button>
        <Button
          variant={extended ? 'secondary' : 'ghost'}
          aria-pressed={extended}
          aria-controls={graphId}
          onClick={() => setExtended(true)}
        >
          Friends of friends
        </Button>
      </div>
    </figure>
  );
}

export function LandingPage() {
  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        Skip to content
      </a>
      <header className="landing-header">
        <Link to="/" className="wordmark" aria-label="Friendly home">
          <BrandLogo />
        </Link>
        <nav className="landing-nav" aria-label="Account">
          <Button asChild variant="outline">
            <Link to="/login">Sign in</Link>
          </Button>
        </nav>
      </header>
      <main id="landing-main" tabIndex={-1}>
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-copy">
            <h1 id="landing-title">A social network of people you know.</h1>
            <p className="landing-description">
              Friendly has no recommendation feed. You add friends by invitation, read what they
              post, and meet new people through the friends you share.
            </p>
            <Button asChild className="landing-cta">
              <Link to="/signup">
                Create a profile <ArrowRight />
              </Link>
            </Button>
          </div>
          <ConnectionGraph />
        </section>

        <section className="landing-how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <dl className="how-list">
            <div>
              <dt>Invite by link or QR code</dt>
              <dd>Your friend joins and you add each other. Both sides confirm a friendship.</dd>
            </div>
            <div>
              <dt>Posts and replies</dt>
              <dd>Text, photos, video and audio. Conversations continue in replies.</dd>
            </div>
            <div>
              <dt>Friends of friends</dt>
              <dd>Find new people through mutual friends and shared interests.</dd>
            </div>
          </dl>
        </section>

        <section className="landing-founder" aria-labelledby="founder-title">
          <div className="founder-story">
            <h2 id="founder-title">Why it exists</h2>
            <p>
              Friendly was already in development when its creator briefly lost access to Telegram,
              and with it his friends, family and communities. The project gives existing
              relationships a second place to live.
            </p>
            <a
              href="https://github.com/friendly-social/knowledge/blob/main/IDEA.md"
              target="_blank"
              rel="noreferrer"
            >
              The project idea <ArrowUpRight size={16} />
            </a>
          </div>
          <figure className="founder-quote">
            <blockquote>“Our focus is on enhancement of existing local networks.”</blockquote>
            <figcaption>
              Aλex Meta<span>Creator of Friendly, March 2026</span>
            </figcaption>
          </figure>
        </section>

        <section className="landing-outlook" aria-labelledby="outlook-title">
          <div>
            <h2 id="outlook-title">Open source</h2>
            <p>Friendly is built by volunteers. The code and the discussions are on GitHub.</p>
          </div>
          <div className="outlook-links">
            <a href="https://github.com/friendly-social" target="_blank" rel="noreferrer">
              Source code <ArrowUpRight size={18} />
            </a>
            <a
              href="https://github.com/friendly-social/knowledge/discussions"
              target="_blank"
              rel="noreferrer"
            >
              Discussions <ArrowUpRight size={18} />
            </a>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <span>Friendly Client</span>
        <div className="landing-footer-links">
          <ProjectLinks />
          <a href="https://getfriend.ly" target="_blank" rel="noopener noreferrer">
            getfriend.ly <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
