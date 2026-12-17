// src/modules/assets.ts
async function e(e) {
	let t = await fetch(e);
	if (!t.ok) throw Error(`Could not load "${e}" (${t.status}).`);
	return t.text();
}
async function t(t) {
	return JSON.parse(await e(t));
}
async function n(e) {
	let t = await fetch(e);
	if (!t.ok) throw Error(`Could not load image "${e}" (${t.status}).`);
	return createImageBitmap(await t.blob());
}
export { n as loadImageBitmap, t as loadJSON, e as loadText };

//# sourceMappingURL=assets.js.map