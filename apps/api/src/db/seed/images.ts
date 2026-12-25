import type { Storage } from '../../lib/storage.ts';

const COUNT = 20;

function placeholder(index: number): string {
  const hue = Math.round((index * 360) / COUNT);
  const shapes = [
    '<circle cx="200" cy="150" r="70"/>',
    '<rect x="130" y="80" width="140" height="140" rx="18"/>',
    '<path d="M200 70 280 220H120Z"/>',
    '<path d="M200 70 280 150 200 230 120 150Z"/>',
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
<rect width="400" height="300" fill="hsl(${hue} 45% 88%)"/>
<g fill="hsl(${hue} 45% 55%)">${shapes[index % shapes.length]}</g></svg>`;
}

/** Uploads the placeholders and returns their keys. Repeating it overwrites the same objects. */
export async function uploadPlaceholders(storage: Storage): Promise<string[]> {
  await storage.ensureBucket();
  return Promise.all(
    Array.from({ length: COUNT }, async (_, i) => {
      const key = `seed/${String(i + 1).padStart(2, '0')}.svg`;
      await storage.put(key, Buffer.from(placeholder(i)), 'image/svg+xml');
      return key;
    }),
  );
}
