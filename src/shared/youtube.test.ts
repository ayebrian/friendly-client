import { describe, expect, it } from 'vitest';
import { parseYouTube } from './youtube';

describe('parseYouTube', () => {
  it('accepts supported YouTube URL formats', () => {
    const urls = [
      'https://youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=abc123',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube-nocookie.com/embed/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ?si=share',
      'https://www.youtube.com/live/dQw4w9WgXcQ/',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=share',
    ];
    for (const url of urls) expect(parseYouTube(url)).toEqual({ videoId: 'dQw4w9WgXcQ' });
  });

  it('rejects non-YouTube, insecure, credentialed and malformed URLs', () => {
    const urls = [
      'http://youtu.be/dQw4w9WgXcQ',
      'https://user:pass@youtu.be/dQw4w9WgXcQ',
      'https://evil.example/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch',
      'https://www.youtube.com/watch?v=bad id!',
      'https://youtu.be/',
      'https://youtu.be/a/b',
      'https://www.youtube.com/channel/UC123',
      'not-a-url',
    ];
    for (const url of urls) expect(parseYouTube(url)).toBeUndefined();
  });
});
