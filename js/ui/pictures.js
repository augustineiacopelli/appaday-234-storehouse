// Gets a picture ready to be read: redrawn, which leaves out its hidden location data, and sized to what Claude can see.
const EDGE = 2576, AREA = 3.7e6; // a longer side or a bigger area is shrunk on arrival, which blurs small print

async function decode(file) {
  try { return await createImageBitmap(file); }
  catch (e) { throw new Error(/hei[cf]$/i.test(file.name) ? 'This browser cannot open HEIC pictures. Save it as a JPEG, or do this on your iPhone.' : 'That picture could not be opened.'); }
}
function draw(img, y, height, width, tall) {
  const c = document.createElement('canvas'), g = (c.width = width, c.height = tall, c.getContext('2d'));
  g.fillStyle = '#fff'; g.fillRect(0, 0, width, tall); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, y, img.width, height, 0, 0, width, tall);
  return c.toDataURL('image/jpeg', 0.92);
}
// A long scrolling capture is cut into pieces that share an edge, so no row is lost where they meet.
export async function prepare(file) {
  const img = await decode(file), long = img.height > img.width * 2.6, tile = long ? Math.round(img.width * 2.1) : img.height, step = Math.round(tile * 0.85), parts = [];
  if (img.height > img.width * 40) throw new Error('That picture is too long. Take it in a few pieces.');
  for (let y = 0; ; y += step) {
    const from = Math.max(0, Math.min(y, img.height - tile)), scale = Math.min(1, EDGE / Math.max(img.width, tile), Math.sqrt(AREA / (img.width * tile)));
    parts.push({ type: 'image/jpeg', data: draw(img, from, tile, Math.round(img.width * scale), Math.round(tile * scale)).split(',')[1] });
    if (from + tile >= img.height) break;
  }
  const w = Math.min(img.width, 700), thumb = draw(img, 0, img.height, w, Math.round(img.height * w / img.width));
  if (img.close) img.close();
  return { name: file.name, parts, thumb };
}
