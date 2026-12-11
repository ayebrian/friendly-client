import { useContext, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { RuntimeContext } from './runtime';
import {
  FEED_IMAGE_WIDTH,
  proxyImageUrl,
  THUMBNAIL_WIDTH,
  type VariantWidth,
} from './image-variant';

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

/**
 * External HTTPS images load only through the proxy. Friendly downloads use it just for a
 * resized `width`; their original still loads directly, and so do same-origin and blob files.
 */
function imageRequest(
  source: NonNullable<ReturnType<typeof mediaSource>>,
  proxyUrl?: string,
  width?: VariantWidth,
) {
  if (source.url.protocol !== 'https:' || !proxyUrl) return null;
  if (source.trusted && (!width || source.url.origin === window.location.origin)) return null;
  return proxyImageUrl(source.url, proxyUrl, width);
}

function PreviewImage({
  url,
  fallback,
  fallbackProxied = false,
  alt,
  proxied,
}: {
  url?: string;
  fallback?: string;
  fallbackProxied?: boolean;
  alt: string;
  proxied: boolean;
}) {
  // Retry a failed resize with the original while preserving proxy routing for external images.
  const [attempt, setAttempt] = useState<'primary' | 'fallback' | 'failed'>('primary');
  const src = attempt === 'primary' ? url : attempt === 'fallback' ? fallback : undefined;
  return (
    <span className="reply-thumbnail">
      {src ? (
        <img
          key={src}
          src={src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          crossOrigin={
            (attempt === 'primary' ? proxied : fallbackProxied) ? 'anonymous' : undefined
          }
          onError={() => setAttempt(attempt === 'primary' && fallback ? 'fallback' : 'failed')}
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
  const proxy = source && imageRequest(source, runtime?.imageProxyUrl, THUMBNAIL_WIDTH);
  const originalProxy = source && proxy && imageRequest(source, runtime?.imageProxyUrl);
  const direct = source?.trusted ? source.url.href : undefined;
  const url = proxy?.href ?? direct;
  return (
    <PreviewImage
      key={url}
      url={url}
      fallback={proxy ? (originalProxy?.href ?? direct) : undefined}
      fallbackProxied={!!originalProxy}
      alt={alt || 'Photo'}
      proxied={!!proxy}
    />
  );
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
  const [showOriginal, setShowOriginal] = useState(false);
  const source = src && mediaSource(src, runtime?.mediaBaseUrl);
  if (!source) return null;
  // The feed shows a copy sized for the column; the dialog shows the original.
  const resized =
    kind === 'image' && !showOriginal
      ? imageRequest(source, runtime?.imageProxyUrl, FEED_IMAGE_WIDTH)
      : null;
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
            setShowOriginal(false);
            setAttempt((value) => value + 1);
          }}
        >
          {failed ? `Retry ${kind}` : `Load ${kind}`}
        </Button>
      </span>
    );
  const original = proxied?.href ?? source.url.href;
  const url = resized?.href ?? original;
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
            key={`${attempt}:${url}`}
            src={url}
            alt={alt ?? ''}
            loading="lazy"
            referrerPolicy="no-referrer"
            crossOrigin={resized || proxied ? 'anonymous' : undefined}
            onLoad={() => setLoaded(true)}
            onError={resized ? () => setShowOriginal(true) : onError}
          />
        </Button>
      </DialogTrigger>
      <DialogContent className="image-dialog">
        <DialogTitle>{alt || 'Image'}</DialogTitle>
        <DialogDescription className="sr-only">View the image at full size</DialogDescription>
        <img
          src={original}
          alt={alt ?? ''}
          referrerPolicy="no-referrer"
          crossOrigin={proxied ? 'anonymous' : undefined}
          onError={onError}
        />
      </DialogContent>
    </Dialog>
  );
}
