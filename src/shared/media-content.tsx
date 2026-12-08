import { useContext, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { RuntimeContext } from './runtime';

/** Only our origin, local previews and gateway downloads load without consent. */
function mediaSource(source: string, baseUrl?: string) {
  try {
    const url = new URL(source, window.location.href);
    if (url.username || url.password) return null;
    if (url.protocol === 'blob:')
      return url.origin === window.location.origin ? { url, trusted: true } : null;
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    let trusted = url.origin === window.location.origin;
    if (baseUrl) {
      const base = new URL(baseUrl);
      trusted ||=
        url.origin === base.origin &&
        url.pathname.startsWith(`${base.pathname.replace(/\/$/, '')}/files/download/`);
    }
    return { url, trusted };
  } catch {
    return null;
  }
}

function imageRequest(source: NonNullable<ReturnType<typeof mediaSource>>, proxyUrl?: string) {
  if (source.trusted || source.url.protocol !== 'https:' || !proxyUrl) return null;
  const proxy = new URL(proxyUrl, window.location.href);
  proxy.searchParams.set('url', source.url.href);
  return proxy;
}

function PreviewImage({ url, alt, proxied }: { url?: string; alt: string; proxied: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="reply-thumbnail">
      {url && !failed ? (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          crossOrigin={proxied ? 'anonymous' : undefined}
          onError={() => setFailed(true)}
        />
      ) : (
        <span role="img" aria-label={`${alt} (preview unavailable)`}>
          <ImageIcon aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/** A quote is already a link, so its preview must not add another control. */
export function ImageThumbnail({ src, alt }: { src?: string; alt?: string }) {
  const runtime = useContext(RuntimeContext);
  const source = src ? mediaSource(src, runtime?.mediaBaseUrl) : null;
  const proxy = source && imageRequest(source, runtime?.imageProxyUrl);
  const url = proxy?.href ?? (source?.trusted ? source.url.href : undefined);
  return <PreviewImage key={url} url={url} alt={alt || 'Photo'} proxied={!!proxy} />;
}

export function MediaContent({
  src,
  alt,
  kind,
}: {
  src?: string;
  alt?: string;
  kind: 'image' | 'audio' | 'video';
}) {
  const runtime = useContext(RuntimeContext);
  const [approved, setApproved] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const source = src && mediaSource(src, runtime?.mediaBaseUrl);
  if (!source) return null;
  const proxied = kind === 'image' ? imageRequest(source, runtime?.imageProxyUrl) : null;
  if (failed || (!source.trusted && !proxied && !approved))
    return (
      <span className="external-media">
        <span className="external-media-description">
          <strong>{failed ? `Could not load ${kind}` : `External ${kind}`}</strong>
          <span>{source.url.hostname}</span>
          {!source.trusted && !proxied && <span>Loading this media connects to that site.</span>}
        </span>
        <Button
          variant="outline"
          onClick={() => {
            setApproved(true);
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          {failed ? `Retry ${kind}` : `Load ${kind}`}
        </Button>
      </span>
    );
  const url = proxied?.href ?? source.url.href;
  const onError = () => setFailed(true);
  if (kind === 'audio')
    return <audio key={attempt} src={url} controls preload="none" onError={onError} />;
  if (kind === 'video')
    return (
      <video key={attempt} src={url} controls playsInline preload="metadata" onError={onError} />
    );
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          className="image-trigger"
          // The API gives no image size: a placeholder keeps the trigger tappable and the
          // layout steadier until the lazy image arrives.
          data-loaded={loaded || undefined}
          aria-label={`Open image: ${alt || 'photo'}`}
        >
          <img
            key={attempt}
            src={url}
            alt={alt ?? ''}
            loading="lazy"
            referrerPolicy="no-referrer"
            crossOrigin={proxied ? 'anonymous' : undefined}
            onLoad={() => setLoaded(true)}
            onError={onError}
          />
        </Button>
      </DialogTrigger>
      <DialogContent className="image-dialog">
        <DialogTitle>{alt || 'Image'}</DialogTitle>
        <DialogDescription className="sr-only">View the image at full size</DialogDescription>
        <img
          src={url}
          alt={alt ?? ''}
          referrerPolicy="no-referrer"
          crossOrigin={proxied ? 'anonymous' : undefined}
          onError={onError}
        />
      </DialogContent>
    </Dialog>
  );
}
