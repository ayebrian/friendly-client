import { useContext, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Link2, Play } from 'lucide-react';
import { toast } from 'sonner';
import { FEED_IMAGE_WIDTH, proxyImageUrl } from './image-variant';
import { RuntimeContext } from './runtime';
import { Button } from './ui/button';

const VIDEO_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function YouTubeEmbed({ videoId }: { videoId: string }) {
  const runtime = useContext(RuntimeContext);
  const [playing, setPlaying] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!VIDEO_ID.test(videoId)) return null;

  const url = `https://youtu.be/${videoId}`;
  const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`;
  const thumbnailUrl =
    runtime?.imageProxyUrl && !thumbFailed
      ? proxyImageUrl(
          new URL(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
          runtime.imageProxyUrl,
          FEED_IMAGE_WIDTH,
        ).href
      : undefined;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not copy the YouTube link.');
    }
  }

  if (playing) {
    return (
      <div className="youtube-embed" onClick={(event) => event.stopPropagation()}>
        <iframe
          className="youtube-iframe"
          src={embedUrl}
          title="YouTube video"
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  }

  return (
    <div className="youtube-embed" onClick={(event) => event.stopPropagation()}>
      <div className="youtube-preview">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt="YouTube video preview"
            loading="lazy"
            referrerPolicy="no-referrer"
            crossOrigin="anonymous"
            onError={() => setThumbFailed(true)}
          />
        ) : (
          <div className="youtube-placeholder">
            <strong>YouTube video</strong>
            <span>youtu.be/{videoId}</span>
          </div>
        )}
        <div className="youtube-controls">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="youtube-control"
            aria-label="Copy YouTube link"
            title="Copy YouTube link"
            onClick={(event) => {
              event.stopPropagation();
              void copyLink();
            }}
          >
            {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="youtube-control youtube-play"
            aria-label="Play YouTube video"
            title="Play YouTube video"
            onClick={(event) => {
              event.stopPropagation();
              setPlaying(true);
            }}
          >
            <Play aria-hidden="true" />
          </Button>
          <Button
            asChild
            variant="secondary"
            size="icon"
            className="youtube-control"
            title="Open on YouTube"
          >
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open on YouTube"
              onClick={(event) => event.stopPropagation()}
            >
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
