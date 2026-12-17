// Optional module: simple asset loaders.

export async function loadText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load "${url}" (${res.status}).`);
  return res.text();
}

export async function loadJSON<T = unknown>(url: string): Promise<T> {
  return JSON.parse(await loadText(url)) as T;
}

export async function loadImageBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load image "${url}" (${res.status}).`);
  return createImageBitmap(await res.blob());
}
